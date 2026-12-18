import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCheck, CreditCard, Pencil, Search, Trash2, X } from 'lucide-react';
import type { GastoInput, TarjetaInput } from '../../domain/presupuesto';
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
  pendientes: GastoInput[];
  tarjetas: TarjetaInput[];
  formasPago: Array<{ id: number; nombre: string }>;
  onEditGasto: (gasto: GastoInput) => void;
  onRefresh: () => void;
}

export function Pendientes({
  periodo,
  pendientes,
  tarjetas,
  formasPago,
  onEditGasto,
  onRefresh,
}: PendientesProps) {
  const [payingId, setPayingId] = useState<number | null>(null);
  const [payMonto, setPayMonto] = useState('');
  const [payFormaPago, setPayFormaPago] = useState('MP');
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  // Pago en lote de tarjetas pendientes
  const [batchTarjetaId, setBatchTarjetaId] = useState<string>('all');
  const [batchFormaPago, setBatchFormaPago] = useState(
    () =>
      formasPago.find((fp) => fp.nombre === 'Santander')?.nombre ??
      formasPago[0]?.nombre ??
      'Santander',
  );
  const [batchLoading, setBatchLoading] = useState(false);
  const [filtro, setFiltro] = useState('');

  // Borrado con confirmación explícita
  const [toDelete, setToDelete] = useState<GastoInput | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBatchTarjetaId('all');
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

  const totalPendienteArs = useMemo(
    () =>
      pendientes
        .filter((g) => g.tipo !== 'tarjeta_usd')
        .reduce((acc, g) => acc + g.precioCentavos, 0),
    [pendientes],
  );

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
      const res = await client.api.gastos['pagar-tarjetas-lote'].$post({
        json: {
          periodo,
          tarjetaId: batchTarjetaId === 'all' ? undefined : Number(batchTarjetaId),
          formaPago: batchFormaPago.trim() || undefined,
        },
      });
      await readJsonOrThrow(res);
      setBatchTarjetaId('all');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron pagar las tarjetas');
    } finally {
      setBatchLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-lg font-bold text-zinc-100">Pendientes ({pendientes.length})</h1>
            <span className="text-xs font-medium text-zinc-400">
              {formatPeriodoLabel(periodo)}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Total reservado en ARS:{' '}
            <strong className="text-purple-300">{formatArs(totalPendienteArs)}</strong>
          </p>
        </div>

        {/* Acción de lote para tarjetas pendientes */}
        {tarjetasPendientes.length > 0 && (
          <div className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-purple-500/30 bg-purple-500/5 p-3">
            <div>
              <label
                htmlFor="pend-batch-tarjeta"
                className="mb-1 flex items-center gap-1 text-[11px] text-zinc-400"
              >
                <CreditCard className="h-3 w-3 text-purple-400" />
                Tarjeta
              </label>
              <select
                id="pend-batch-tarjeta"
                value={batchTarjetaId}
                onChange={(e) => setBatchTarjetaId(e.target.value)}
                className="rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-purple-500 focus:outline-none"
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
              <label htmlFor="pend-batch-forma-pago" className="mb-1 block text-[11px] text-zinc-400">
                Forma de pago
              </label>
              <select
                id="pend-batch-forma-pago"
                value={batchFormaPago}
                onChange={(e) => setBatchFormaPago(e.target.value)}
                className="w-32 rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-purple-500 focus:outline-none"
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
              disabled={batchLoading}
              onClick={handleBatchPayTarjetas}
              className="neon-glow inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {batchLoading ? 'Marcando...' : 'Pagar tarjetas'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-400">
          {error}
        </p>
      )}

      {pendientes.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-10 text-center">
          <p className="text-sm font-medium text-zinc-300">No tenés gastos pendientes este mes.</p>
          <p className="mt-1 text-xs text-zinc-500">
            Todo lo cargado ya está ejecutado en tu saldo teórico.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              id="pendientes-filtro"
              type="text"
              aria-label="Filtrar pendientes"
              placeholder="Buscar pendientes..."
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#0d0d12] py-2 pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
            />
            {filtro && (
              <button
                type="button"
                aria-label="Limpiar filtro"
                onClick={() => setFiltro('')}
                className="absolute right-2 top-2 rounded-lg p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {pendientesFiltrados.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-8 text-center">
              <p className="text-sm text-zinc-400">
                No hay pendientes que coincidan con &ldquo;{filtro}&rdquo;.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendientesFiltrados.map((g) => {
                const isPaying = payingId === g.id;
                const esUsd = g.tipo === 'tarjeta_usd';
                const tarjetaNombre = g.tarjetaId ? tarjetasMap.get(g.tarjetaId)?.nombre : null;

                return (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-3.5 transition hover:border-zinc-700"
                  >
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
                              estimado
                            </span>
                          )}
                          {tarjetaNombre && (
                            <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] text-purple-300">
                              {tarjetaNombre}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {formatFechaCorta(g.dia)} · {g.formaPago}
                          {g.categoria ? ` · ${g.categoria}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:justify-end">
                        <span className="shrink-0 whitespace-nowrap text-base font-bold text-zinc-100">
                          {esUsd ? formatUsd(g.precioCentavos) : formatArs(g.precioCentavos)}
                        </span>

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
                              className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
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
                                className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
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
                                className="rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
                              >
                                Ajustar
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => onEditGasto(g)}
                            className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                            title="Editar"
                            aria-label={`Editar ${g.descripcion}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setToDelete(g)}
                            className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                            title="Eliminar"
                            aria-label={`Eliminar ${g.descripcion}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Panel inline de ajuste al pagar */}
                    {isPaying && (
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
                            className="mb-1 block text-[11px] text-zinc-400"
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
                            className="w-36 rounded-xl border border-purple-500/60 bg-[#09090b] px-3 py-1.5 text-sm text-zinc-100 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`pend-pay-forma-${g.id}`}
                            className="mb-1 block text-[11px] text-zinc-400"
                          >
                            Forma de pago
                          </label>
                          <select
                            id={`pend-pay-forma-${g.id}`}
                            value={payFormaPago}
                            onChange={(e) => setPayFormaPago(e.target.value)}
                            className="w-36 rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-1.5 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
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
                          className="rounded-xl bg-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                        >
                          Confirmar pago
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayingId(null)}
                          className="rounded-xl px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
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

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Eliminar pendiente"
        description={`¿Seguro que querés eliminar "${toDelete?.descripcion ?? ''}"? No afectará la plantilla maestra.`}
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
