import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCheck, CreditCard, Lock, LockOpen, Pencil, Search, Trash2, X } from 'lucide-react';
import type { GastoInput, TarjetaInput } from '../../domain/presupuesto';
import type { ToastOptions } from '../App';
import { client, readJsonOrThrow } from '../api';
import {
  centavosAInput,
  formatArs,
  formatFechaCorta,
  formatMontoInput,
  formatPeriodoLabel,
  formatTipoGasto,
  formatUsd,
  parseMontoACentavos,
} from '../format';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface PendientesProps {
  periodo: string;
  cerrado?: boolean;
  onReabrirMes?: () => void;
  pendientes: GastoInput[];
  tarjetas: TarjetaInput[];
  formasPago: Array<{ id: number; nombre: string }>;
  onEditGasto: (gasto: GastoInput) => void;
  onRefresh: () => void;
  onShowToast?: (opts: ToastOptions) => void;
}

export function Pendientes({
  periodo,
  cerrado = false,
  onReabrirMes,
  pendientes,
  tarjetas,
  formasPago,
  onEditGasto,
  onRefresh,
  onShowToast,
}: PendientesProps) {
  const [payingId, setPayingId] = useState<number | null>(null);
  const [payMonto, setPayMonto] = useState('');
  const [payFormaPago, setPayFormaPago] = useState('MP');
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  // Pago en lote de tarjetas pendientes (con confirmación + preview explícito, F1)
  const [batchTarjetaId, setBatchTarjetaId] = useState<string>('all');
  const [batchFormaPago, setBatchFormaPago] = useState(
    () =>
      formasPago.find((fp) => fp.nombre === 'Santander')?.nombre ??
      formasPago[0]?.nombre ??
      'Santander',
  );
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const [filtro, setFiltro] = useState('');

  // Borrado con confirmación explícita
  const [toDelete, setToDelete] = useState<GastoInput | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBatchTarjetaId('all');
    setBatchConfirmOpen(false);
    setDeleteAllOpen(false);
    setPayingId(null);
    setFiltro('');
    setError(null);
  }, [periodo]);

  const tarjetasMap = useMemo(() => new Map(tarjetas.map((t) => [t.id, t])), [tarjetas]);

  const filtroLower = filtro.trim().toLowerCase();
  const pendientesFiltrados = useMemo(() => {
    if (!filtroLower) return pendientes;
    return pendientes.filter(
      (g) =>
        g.descripcion.toLowerCase().includes(filtroLower) ||
        g.categoria.toLowerCase().includes(filtroLower) ||
        g.formaPago.toLowerCase().includes(filtroLower),
    );
  }, [pendientes, filtroLower]);

  const tarjetasPendientes = useMemo(
    () => pendientes.filter((g) => g.tipo === 'tarjeta' || g.tipo === 'tarjeta_usd'),
    [pendientes],
  );

  const batchPreview = useMemo(() => {
    const items =
      batchTarjetaId === 'all'
        ? tarjetasPendientes
        : tarjetasPendientes.filter((g) => String(g.tarjetaId) === batchTarjetaId);
    const totalArsCentavos = items
      .filter((g) => g.tipo === 'tarjeta')
      .reduce((acc, g) => acc + g.precioCentavos, 0);
    const totalUsdCentavos = items
      .filter((g) => g.tipo === 'tarjeta_usd')
      .reduce((acc, g) => acc + g.precioCentavos, 0);
    const tarjetaLabel =
      batchTarjetaId === 'all'
        ? 'Todas las tarjetas'
        : (tarjetasMap.get(Number(batchTarjetaId))?.nombre ?? 'Tarjeta seleccionada');
    return { items, totalArsCentavos, totalUsdCentavos, tarjetaLabel };
  }, [tarjetasPendientes, batchTarjetaId, tarjetasMap]);

  const totalPendienteArs = useMemo(
    () =>
      pendientes
        .filter((g) => g.tipo !== 'tarjeta_usd')
        .reduce((acc, g) => acc + g.precioCentavos, 0),
    [pendientes],
  );

  const deleteAllStats = useMemo(() => {
    const arsItems = pendientes.filter((g) => g.tipo !== 'tarjeta_usd');
    const usdItems = pendientes.filter((g) => g.tipo === 'tarjeta_usd');
    const totalUsdCentavos = usdItems.reduce((acc, g) => acc + g.precioCentavos, 0);
    const frase =
      pendientes.length === 1
        ? 'borro 1 pendiente'
        : `borro ${pendientes.length} pendientes`;
    return {
      total: pendientes.length,
      arsCount: arsItems.length,
      usdCount: usdItems.length,
      totalUsdCentavos,
      frase,
    };
  }, [pendientes]);

  async function confirmPay(gasto: GastoInput) {
    setError(null);
    const montoCentavos = parseMontoACentavos(payMonto);
    if (montoCentavos === null) {
      setError('Ingresá un monto válido para confirmar el pago');
      return;
    }
    setSubmittingId(gasto.id);
    try {
      const res = await client.api.gastos[':id'].pagar.$post({
        param: { id: String(gasto.id) },
        json: {
          precioCentavos: montoCentavos,
          formaPago: payFormaPago.trim() || gasto.formaPago,
        },
      });
      await readJsonOrThrow(res);
      setPayingId(null);
      onRefresh();
      onShowToast?.({
        message: `"${gasto.descripcion}" marcado como pagado`,
        onUndo: async () => {
          const revert = await client.api.gastos[':id'].$patch({
            param: { id: String(gasto.id) },
            json: { estado: 'pendiente' },
          });
          await readJsonOrThrow(revert);
          onRefresh();
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo marcar como pagado');
    } finally {
      setSubmittingId(null);
    }
  }

  async function quickOneTapPay(gasto: GastoInput) {
    setError(null);
    setSubmittingId(gasto.id);
    try {
      const res = await client.api.gastos[':id'].pagar.$post({
        param: { id: String(gasto.id) },
        json: {},
      });
      await readJsonOrThrow(res);
      onRefresh();
      onShowToast?.({
        message: `"${gasto.descripcion}" marcado como pagado`,
        onUndo: async () => {
          const revert = await client.api.gastos[':id'].$patch({
            param: { id: String(gasto.id) },
            json: { estado: 'pendiente' },
          });
          await readJsonOrThrow(revert);
          onRefresh();
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo marcar como pagado');
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleBatchPayTarjetas() {
    setError(null);
    setBatchLoading(true);
    try {
      const count = batchPreview.items.length;
      const label = batchPreview.tarjetaLabel;
      const res = await client.api.gastos['pagar-tarjetas-lote'].$post({
        json: {
          periodo,
          tarjetaId: batchTarjetaId === 'all' ? undefined : Number(batchTarjetaId),
          formaPago: batchFormaPago.trim() || undefined,
        },
      });
      await readJsonOrThrow(res);
      setBatchConfirmOpen(false);
      setBatchTarjetaId('all');
      onRefresh();
      onShowToast?.({
        message: `${count} consumo(s) de ${label} marcados como pagados`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron pagar las tarjetas');
      setBatchConfirmOpen(false);
    } finally {
      setBatchLoading(false);
    }
  }

  async function handleDeleteAllPendientes() {
    setError(null);
    setDeletingAll(true);
    try {
      const res = await client.api.gastos.pendientes.$delete({
        query: { periodo },
      });
      const data = await readJsonOrThrow<{ deletedCount: number }>(res);
      setDeleteAllOpen(false);
      onRefresh();
      onShowToast?.({
        message: `${data.deletedCount} pendiente(s) eliminados de ${periodo}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron eliminar los pendientes');
      setDeleteAllOpen(false);
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <div className="space-y-5">
      {cerrado && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-300">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-zinc-400" />
            <span>
              <strong className="text-zinc-100">Período cerrado</strong> — modo solo lectura. Reabrí
              el mes para pagar, editar o eliminar pendientes.
            </span>
          </div>
          {onReabrirMes && (
            <button
              type="button"
              onClick={onReabrirMes}
              className="btn-secondary-cta inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition"
            >
              <LockOpen className="h-3.5 w-3.5" />
              Reabrir mes
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-lg font-bold text-zinc-100">
              Pendientes (<span className="tabular-nums">{pendientes.length}</span>)
            </h1>
            <span className="text-xs font-medium text-zinc-400">
              {formatPeriodoLabel(periodo)}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Total reservado en ARS:{' '}
            <strong className="text-accent tabular-nums">{formatArs(totalPendienteArs)}</strong>
          </p>
        </div>

        {/* Acción de lote para tarjetas pendientes */}
        {!cerrado && tarjetasPendientes.length > 0 && (
          <div className="border-accent bg-accent-soft flex flex-wrap items-end gap-2.5 rounded-2xl border p-3">
            <div>
              <label
                htmlFor="pend-batch-tarjeta"
                className="mb-1 flex items-center gap-1 text-xs text-zinc-300"
              >
                <CreditCard className="text-accent h-3.5 w-3.5" />
                Tarjeta
              </label>
              <select
                id="pend-batch-tarjeta"
                value={batchTarjetaId}
                onChange={(e) => setBatchTarjetaId(e.target.value)}
                className="app-canvas min-h-10 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[var(--accent-border)]"
              >
                <option value="all">Todas las tarjetas ({tarjetasPendientes.length})</option>
                {tarjetas
                  .filter((t) => tarjetasPendientes.some((g) => g.tarjetaId === t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="pend-batch-forma-pago" className="mb-1 block text-xs text-zinc-300">
                Forma de pago
              </label>
              <select
                id="pend-batch-forma-pago"
                value={batchFormaPago}
                onChange={(e) => setBatchFormaPago(e.target.value)}
                className="app-canvas min-h-10 w-32 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[var(--accent-border)]"
              >
                {formasPago.map((fp) => (
                  <option key={fp.id} value={fp.nombre}>
                    {fp.nombre}
                  </option>
                ))}
                {batchFormaPago && !formasPago.some((fp) => fp.nombre === batchFormaPago) && (
                  <option value={batchFormaPago}>{batchFormaPago}</option>
                )}
              </select>
            </div>
            <button
              type="button"
              disabled={batchLoading || batchPreview.items.length === 0}
              onClick={() => setBatchConfirmOpen(true)}
              className="btn-primary inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50"
            >
              <CheckCheck className="h-4 w-4" />
              {batchLoading ? 'Marcando...' : 'Pagar tarjetas'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Cerrar error"
            className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {pendientes.length === 0 ? (
        <div className="app-surface rounded-2xl border p-10 text-center">
          <p className="text-sm font-medium text-zinc-200">No tenés gastos pendientes este mes.</p>
          <p className="mt-1 text-xs text-zinc-400">
            Todo lo cargado ya está ejecutado en tu saldo teórico.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
              <input
                id="pendientes-filtro"
                type="text"
                aria-label="Filtrar pendientes"
                placeholder="Buscar pendientes..."
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                className="app-surface w-full rounded-xl border py-2.5 pl-9 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
              />
              {filtro && (
                <button
                  type="button"
                  aria-label="Limpiar filtro"
                  onClick={() => setFiltro('')}
                  className="absolute right-1.5 top-1.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {!cerrado && (
              <button
                type="button"
                onClick={() => setDeleteAllOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 sm:min-h-9"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar todos los pendientes
              </button>
            )}
          </div>

          {pendientesFiltrados.length === 0 ? (
            <div className="app-surface rounded-2xl border p-8 text-center">
              <p className="text-sm text-zinc-400">
                No hay pendientes que coincidan con &ldquo;{filtro}&rdquo;.
              </p>
            </div>
          ) : (
            <div className="app-surface divide-y divide-zinc-800/70 rounded-2xl border">
              {pendientesFiltrados.map((g) => {
                const isPaying = payingId === g.id;
                const esUsd = g.tipo === 'tarjeta_usd';
                const tarjetaNombre = g.tarjetaId ? tarjetasMap.get(g.tarjetaId)?.nombre : null;

                return (
                  <div key={g.id} className="p-3.5 transition hover:bg-zinc-900/40">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-100">
                            {g.descripcion}
                          </span>
                          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                            {formatTipoGasto(g.tipo)}
                          </span>
                          {g.esEstimado && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                              Estimado
                            </span>
                          )}
                          {tarjetaNombre && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                esUsd
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : 'bg-zinc-800/90 text-zinc-200'
                              }`}
                            >
                              {tarjetaNombre}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {formatFechaCorta(g.dia)} · {g.formaPago}
                          {g.categoria ? ` · ${g.categoria}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                        <span
                          className={`shrink-0 whitespace-nowrap text-base font-bold tabular-nums ${
                            esUsd
                              ? 'text-sky-300'
                              : g.precioCentavos < 0
                                ? 'text-emerald-400'
                                : 'text-zinc-100'
                          }`}
                        >
                          {esUsd ? formatUsd(g.precioCentavos) : formatArs(g.precioCentavos)}
                        </span>

                        {!cerrado && (
                          <div className="flex items-center gap-1.5">
                            {/* Si es estimado, abre el ajuste rápido; si no, 1 toque paga directo y botón secundario ajusta */}
                            {g.esEstimado ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingId(isPaying ? null : g.id);
                                  setPayMonto(centavosAInput(g.precioCentavos));
                                  setPayFormaPago(g.formaPago);
                                }}
                                className="btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sm:min-h-9"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Pagar y ajustar
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={submittingId === g.id}
                                  onClick={() => quickOneTapPay(g)}
                                  className="btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50 sm:min-h-9"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Pagado
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayingId(isPaying ? null : g.id);
                                    setPayMonto(centavosAInput(g.precioCentavos));
                                    setPayFormaPago(g.formaPago);
                                  }}
                                  className="min-h-11 rounded-xl border border-zinc-700/80 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800/80 sm:min-h-9"
                                >
                                  Ajustar
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => onEditGasto(g)}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-9 sm:min-w-9"
                              title="Editar"
                              aria-label={`Editar ${g.descripcion}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setToDelete(g)}
                              className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-9 sm:min-w-9"
                              title="Eliminar"
                              aria-label={`Eliminar ${g.descripcion}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Panel inline de ajuste al pagar */}
                    {!cerrado && isPaying && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void confirmPay(g);
                        }}
                        className="mt-3 flex flex-wrap items-end gap-2.5 border-t border-zinc-800/80 pt-3"
                      >
                        <div>
                          <label
                            htmlFor={`pend-pay-monto-${g.id}`}
                            className="mb-1 block text-xs text-zinc-300"
                          >
                            Monto real ({esUsd ? 'USD' : 'ARS'})
                          </label>
                          <input
                            id={`pend-pay-monto-${g.id}`}
                            type="text"
                            inputMode="decimal"
                            autoFocus
                            value={payMonto}
                            onChange={(e) => setPayMonto(formatMontoInput(e.target.value))}
                            placeholder="0"
                            className="app-canvas border-accent min-h-10 w-36 rounded-xl border px-3 py-1.5 text-sm text-zinc-100"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`pend-pay-forma-${g.id}`}
                            className="mb-1 block text-xs text-zinc-300"
                          >
                            Forma de pago
                          </label>
                          <select
                            id={`pend-pay-forma-${g.id}`}
                            value={payFormaPago}
                            onChange={(e) => setPayFormaPago(e.target.value)}
                            className="app-canvas min-h-10 w-36 rounded-xl border border-zinc-800 px-3 py-1.5 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
                          >
                            {formasPago.map((fp) => (
                              <option key={fp.id} value={fp.nombre}>
                                {fp.nombre}
                              </option>
                            ))}
                            {payFormaPago && !formasPago.some((fp) => fp.nombre === payFormaPago) && (
                              <option value={payFormaPago}>{payFormaPago}</option>
                            )}
                          </select>
                        </div>
                        <button
                          type="submit"
                          disabled={submittingId === g.id}
                          className="btn-primary min-h-10 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          Confirmar pago
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayingId(null)}
                          className="min-h-10 rounded-xl px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200"
                        >
                          Cancelar
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmación con preview para Pago de Tarjetas en lote (F1) */}
      <ConfirmDialog
        open={batchConfirmOpen}
        variant="primary"
        title="Confirmar pago de tarjetas"
        description={`Se marcarán como ejecutados ${batchPreview.items.length} consumo(s) pendientes de ${batchPreview.tarjetaLabel} usando ${batchFormaPago}.`}
        confirmLabel={`Pagar (${batchPreview.items.length})`}
        loading={batchLoading}
        onCancel={() => setBatchConfirmOpen(false)}
        onConfirm={() => void handleBatchPayTarjetas()}
        details={
          <div className="app-canvas space-y-2 rounded-xl border border-zinc-800 p-3 text-xs">
            <div className="flex items-center justify-between text-zinc-300">
              <span>Tarjeta</span>
              <strong className="text-zinc-100">{batchPreview.tarjetaLabel}</strong>
            </div>
            <div className="flex items-center justify-between text-zinc-300">
              <span>Forma de pago</span>
              <strong className="text-zinc-100">{batchFormaPago}</strong>
            </div>
            <div className="flex items-center justify-between text-zinc-300">
              <span>Consumos a liquidar</span>
              <strong className="text-zinc-100 tabular-nums">{batchPreview.items.length}</strong>
            </div>
            {batchPreview.totalArsCentavos !== 0 && (
              <div className="flex items-center justify-between border-t border-zinc-800 pt-2 text-zinc-200">
                <span>Total ARS</span>
                <strong className="text-sm text-zinc-50 tabular-nums">
                  {formatArs(batchPreview.totalArsCentavos)}
                </strong>
              </div>
            )}
            {batchPreview.totalUsdCentavos !== 0 && (
              <div className="flex items-center justify-between text-sky-300">
                <span>Total USD (informativo)</span>
                <strong className="text-sm tabular-nums">
                  {formatUsd(batchPreview.totalUsdCentavos)}
                </strong>
              </div>
            )}
          </div>
        }
      />

      {/* Confirmación estilo GitHub para eliminar TODOS los pendientes del período */}
      <ConfirmDialog
        open={deleteAllOpen}
        variant="danger"
        title="Eliminar todos los pendientes"
        description={`Se eliminarán definitivamente todos los gastos pendientes de ${formatPeriodoLabel(periodo)}, sin importar el filtro de búsqueda activo. Esta acción no se puede deshacer.`}
        confirmLabel={`Eliminar ${deleteAllStats.total}`}
        requireTypedConfirmation={deleteAllStats.frase}
        loading={deletingAll}
        onCancel={() => setDeleteAllOpen(false)}
        onConfirm={() => void handleDeleteAllPendientes()}
        details={
          <div className="app-canvas space-y-1.5 rounded-xl border border-zinc-800 p-3 text-xs">
            <div className="flex items-center justify-between text-zinc-300">
              <span>Total a eliminar</span>
              <strong className="text-red-300 tabular-nums">{deleteAllStats.total}</strong>
            </div>
            {deleteAllStats.arsCount > 0 && (
              <div className="flex items-center justify-between text-zinc-300">
                <span>Pendientes ARS ({deleteAllStats.arsCount})</span>
                <strong className="text-zinc-100 tabular-nums">
                  {formatArs(totalPendienteArs)}
                </strong>
              </div>
            )}
            {deleteAllStats.usdCount > 0 && (
              <div className="flex items-center justify-between text-sky-300">
                <span>Pendientes USD ({deleteAllStats.usdCount})</span>
                <strong className="tabular-nums">
                  {formatUsd(deleteAllStats.totalUsdCentavos)}
                </strong>
              </div>
            )}
          </div>
        }
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Eliminar pendiente"
        description={`¿Seguro que querés eliminar "${toDelete?.descripcion ?? ''}"? No afectará las reglas de Fijos y Servicios.`}
        loading={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return;
          setError(null);
          setDeleting(true);
          try {
            const res = await client.api.gastos[':id'].$delete({
              param: { id: String(toDelete.id) },
            });
            await readJsonOrThrow(res);
            setToDelete(null);
            onRefresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo eliminar el pendiente');
            setToDelete(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
