import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Lock,
  LockOpen,
  Pencil,
  Repeat,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DashboardCalculado,
  DesgloseTarjeta,
  GastoInput,
} from '../../domain/presupuesto';
import type { ToastOptions } from '../App';
import { client, readJsonOrThrow } from '../api';
import {
  centavosAInput,
  formatArs,
  formatFechaCorta,
  formatMontoInput,
  formatPeriodoLabel,
  formatUsd,
  parseMontoACentavos,
} from '../format';
import { ConfirmDialog } from '../components/ConfirmDialog';

export interface SaldoRealRow {
  id: number;
  cuenta: string;
  montoCentavos: number;
}

export interface PeriodoRow {
  periodo: string;
  saldoInicialCentavos: number;
  sueldoCentavos: number;
  presupuestoSemanalCentavos: number;
  cerrado: boolean;
}

interface DashboardProps {
  periodos: PeriodoRow[];
  periodoSeleccionado: string;
  cerrado?: boolean;
  onReabrirMes?: () => void;
  onSelectPeriodo: (periodo: string) => void;
  onOpenNewMonth: () => void;
  dashboard: DashboardCalculado;
  saldosReales: SaldoRealRow[];
  formasPago: Array<{ id: number; nombre: string }>;
  onEditGasto: (gasto: GastoInput) => void;
  onRefresh: () => void;
  onShowToast?: (opts: ToastOptions) => void;
}

export function Dashboard({
  periodos,
  periodoSeleccionado,
  cerrado = false,
  onReabrirMes,
  onSelectPeriodo,
  onOpenNewMonth,
  dashboard,
  saldosReales,
  formasPago,
  onEditGasto,
  onRefresh,
  onShowToast,
}: DashboardProps) {
  const [filtro, setFiltro] = useState('');
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({
    variables: true,
    pendientes: true,
    fijosImpactados: true,
    unicos: true,
    servicios: true,
    tarjetasTerceros: true,
    tarjetasPropias: true,
    gastosUsdTarjeta: true,
  });

  const allBloquesOpen = Object.values(abiertos).every(Boolean);

  function toggleAllBloques() {
    const next = !allBloquesOpen;
    setAbiertos({
      variables: next,
      pendientes: next,
      fijosImpactados: next,
      unicos: next,
      servicios: next,
      tarjetasTerceros: next,
      tarjetasPropias: next,
      gastosUsdTarjeta: next,
    });
  }

  // Conciliación inline
  const [editingCuenta, setEditingCuenta] = useState<string | null>(null);
  const [editingMonto, setEditingMonto] = useState('');
  const [savingSaldo, setSavingSaldo] = useState(false);

  // Confirmación de borrado
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtroLower = filtro.trim().toLowerCase();

  function matchesFiltro(g: GastoInput): boolean {
    if (!filtroLower) return true;
    return (
      g.descripcion.toLowerCase().includes(filtroLower) ||
      g.categoria.toLowerCase().includes(filtroLower) ||
      g.formaPago.toLowerCase().includes(filtroLower)
    );
  }

  function toggleBloque(key: string) {
    setAbiertos((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const cuentasConciliacion = useMemo(() => {
    const byCuenta = new Map(saldosReales.map((s) => [s.cuenta.toLowerCase(), s]));
    const items: Array<{
      cuenta: string;
      montoCentavos: number;
      saldoRow: SaldoRealRow | null;
      esLegacy: boolean;
    }> = [];
    const seen = new Set<string>();

    for (const fp of formasPago) {
      const key = fp.nombre.toLowerCase();
      seen.add(key);
      const existing = byCuenta.get(key) ?? null;
      items.push({
        cuenta: existing?.cuenta ?? fp.nombre,
        montoCentavos: existing?.montoCentavos ?? 0,
        saldoRow: existing,
        esLegacy: false,
      });
    }

    for (const s of saldosReales) {
      if (!seen.has(s.cuenta.toLowerCase())) {
        items.push({
          cuenta: s.cuenta,
          montoCentavos: s.montoCentavos,
          saldoRow: s,
          esLegacy: true,
        });
      }
    }

    return items;
  }, [formasPago, saldosReales]);

  async function saveSaldoReal(cuenta: string, montoStr: string) {
    setError(null);
    const montoCentavos = parseMontoACentavos(montoStr.trim() || '0');
    if (montoCentavos === null || !cuenta.trim()) {
      setError('Ingresá un monto válido para conciliar');
      return;
    }
    setSavingSaldo(true);
    try {
      const res = await client.api.periodos[':periodo']['saldos-reales'].$put({
        param: { periodo: periodoSeleccionado },
        json: { cuenta: cuenta.trim(), montoCentavos },
      });
      await readJsonOrThrow(res);
      setEditingCuenta(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el saldo real');
    } finally {
      setSavingSaldo(false);
    }
  }

  async function handleQuickPay(gasto: GastoInput) {
    setError(null);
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
    }
  }

  function askDeleteGasto(gasto: GastoInput) {
    setConfirmDelete({
      title: 'Eliminar gasto',
      description: `¿Seguro que querés eliminar "${gasto.descripcion}" (${
        gasto.tipo === 'tarjeta_usd' ? formatUsd(gasto.precioCentavos) : formatArs(gasto.precioCentavos)
      })? Esta acción no se puede deshacer.`,
      onConfirm: async () => {
        const res = await client.api.gastos[':id'].$delete({
          param: { id: String(gasto.id) },
        });
        await readJsonOrThrow(res);
        onRefresh();
      },
    });
  }

  function askDeleteSaldo(saldo: SaldoRealRow) {
    setConfirmDelete({
      title: 'Eliminar saldo real',
      description: `¿Seguro que querés eliminar la cuenta "${saldo.cuenta}" de la conciliación de ${periodoSeleccionado}?`,
      onConfirm: async () => {
        const res = await client.api.periodos[':periodo']['saldos-reales'][':id'].$delete({
          param: { periodo: periodoSeleccionado, id: String(saldo.id) },
        });
        await readJsonOrThrow(res);
        onRefresh();
      },
    });
  }

  const hayErrorConciliacion = dashboard.errorCalculoCentavos !== 0;

  return (
    <div className="space-y-6">
      {/* Header período + Iniciar nuevo mes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="sr-only">Dashboard — {formatPeriodoLabel(periodoSeleccionado)}</h1>
          <select
            id="dashboard-periodo"
            aria-label="Seleccionar período"
            value={periodoSeleccionado}
            onChange={(e) => onSelectPeriodo(e.target.value)}
            className="app-surface min-h-11 rounded-xl border px-3.5 py-2 text-sm font-semibold text-zinc-100 focus:border-[var(--accent-border)] sm:min-h-9"
          >
            {periodos.map((p) => (
              <option key={p.periodo} value={p.periodo}>
                {formatPeriodoLabel(p.periodo)} ({p.periodo}){p.cerrado ? ' · Cerrado' : ''}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenNewMonth}
          className="btn-secondary-cta inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition sm:min-h-9"
        >
          <CalendarPlus className="h-4 w-4" />
          Iniciar nuevo mes
        </button>
      </div>

      {cerrado && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-300">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-zinc-400" />
            <span>
              <strong className="text-zinc-100">Período cerrado</strong> — modo solo lectura. Reabrí
              el mes para cargar o editar movimientos y saldos de conciliación.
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
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPIs principales */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="app-surface-hero rounded-2xl border p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Saldo utilizable total
          </p>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
              dashboard.saldoUtilizableTotalCentavos < 0 ? 'text-red-400' : 'text-money-positive'
            }`}
          >
            {formatArs(dashboard.saldoUtilizableTotalCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Luego de ejecutados y pendientes ARS</p>
        </div>

        <div className="app-surface rounded-2xl border p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Saldo por cuarto restante
            </p>
            <span className="badge-accent shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums">
              {dashboard.cuartosRestantes}Q
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
              dashboard.saldoPorCuartoRestanteCentavos < 0
                ? 'text-red-400'
                : 'text-money-positive-secondary'
            }`}
          >
            {formatArs(dashboard.saldoPorCuartoRestanteCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Disponible por Q restante</p>
        </div>

        <div className="app-surface rounded-2xl border p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Ejecutados ARS
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 tabular-nums">
            {formatArs(dashboard.ejecutadosArsCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-400">Excluye consumos en USD</p>
        </div>

        <div className="app-surface rounded-2xl border p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Pendientes ARS
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 tabular-nums">
            {formatArs(dashboard.pendientesArsCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-400 tabular-nums">
            {dashboard.bloques.pendientes.gastos.length} sin impactar
          </p>
        </div>
      </section>

      {/* Comparativa Q1–Q4 Variables vs Presupuesto Semanal */}
      <section className="app-surface rounded-2xl border p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Variables por cuarto (Q1–Q4) vs presupuesto
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              El mes se divide en 4 cuartos fijos (días 1–8, 9–16, 17–24 y 25–fin).
            </p>
          </div>
          <span className="text-xs text-zinc-400 tabular-nums">
            Objetivo:{' '}
            <strong className="text-zinc-200">
              {formatArs(dashboard.variablesPorCuarto[0]?.presupuestoCentavos ?? 0)}
            </strong>{' '}
            / cuarto
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dashboard.variablesPorCuarto.map((q) => {
            const excedido = q.gastadoCentavos > q.presupuestoCentavos;
            const pct =
              q.presupuestoCentavos > 0
                ? Math.min(Math.max((q.gastadoCentavos / q.presupuestoCentavos) * 100, 0), 100)
                : 0;
            return (
              <div
                key={q.label}
                className={`rounded-xl border p-3 ${
                  excedido
                    ? 'border-red-500/40 bg-red-500/5'
                    : 'app-canvas border-zinc-800/80'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">
                    {q.label} <span className="font-normal text-zinc-400">({q.rango})</span>
                  </span>
                  <span
                    className={`tabular-nums ${
                      excedido ? 'font-semibold text-red-400' : 'text-q-remaining'
                    }`}
                  >
                    {excedido
                      ? `+${formatArs(q.gastadoCentavos - q.presupuestoCentavos)}`
                      : `Quedan ${formatArs(q.diferenciaCentavos)}`}
                  </span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-zinc-100 tabular-nums">
                  {formatArs(q.gastadoCentavos)}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      excedido ? 'bg-red-500' : 'bg-accent-solid'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Conciliación + Widget Suscripciones */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Panel de conciliación (2 cols en desktop) */}
        <div className="app-surface rounded-2xl border p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="icon-section h-4 w-4" />
              <h2 className="text-sm font-semibold text-zinc-100">Conciliación de saldos (ARS)</h2>
            </div>
            <div className="flex items-center gap-4 text-xs tabular-nums">
              <span className="text-zinc-400">
                Teórico:{' '}
                <strong className="text-zinc-100">
                  {formatArs(dashboard.saldoTeoricoCentavos)}
                </strong>
              </span>
              <span className="text-zinc-400">
                Reales:{' '}
                <strong className="text-zinc-100">
                  {formatArs(dashboard.saldosRealesTotalCentavos)}
                </strong>
              </span>
            </div>
          </div>

          {/* Diferencia de conciliación (F9) */}
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-sm ${
              hayErrorConciliacion
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {hayErrorConciliacion ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                ) : (
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
                <span className="font-medium">Diferencia de conciliación</span>
              </div>
              <span className="font-bold tabular-nums">
                {dashboard.errorCalculoCentavos === 0
                  ? '$ 0 (Conciliado)'
                  : `${dashboard.errorCalculoCentavos > 0 ? '+' : ''}${formatArs(
                      dashboard.errorCalculoCentavos,
                    )}`}
              </span>
            </div>
            {hayErrorConciliacion && dashboard.saldosRealesTotalCentavos === 0 && (
              <p className="mt-1 text-xs text-amber-200/85">
                Cargá tus saldos reales en las cuentas de abajo para conciliar contra el teórico.
              </p>
            )}
          </div>

          {/* Lista editable inline de todas las cuentas */}
          <div className="mt-3 divide-y divide-zinc-800/70">
            {cuentasConciliacion.map((s) => {
              const isEditing = !cerrado && editingCuenta === s.cuenta;
              return (
                <div
                  key={s.cuenta}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                >
                  <span className="text-sm font-medium text-zinc-200">{s.cuenta}</span>
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveSaldoReal(s.cuenta, editingMonto);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        id={`saldo-real-${s.cuenta}`}
                        aria-label={`Saldo real de ${s.cuenta}`}
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        placeholder="0"
                        value={editingMonto}
                        onChange={(e) => setEditingMonto(formatMontoInput(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingCuenta(null);
                        }}
                        className="app-canvas border-accent w-32 rounded-lg border px-2.5 py-1 text-right text-sm text-zinc-100 placeholder:text-zinc-500"
                      />
                      <button
                        type="submit"
                        disabled={savingSaldo}
                        className="btn-primary rounded-lg px-2.5 py-1 text-xs font-semibold"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        aria-label="Cancelar edición"
                        onClick={() => setEditingCuenta(null)}
                        className="rounded-lg px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                      >
                        ×
                      </button>
                    </form>
                  ) : cerrado ? (
                    <span
                      className={`px-2.5 py-1 text-sm font-semibold tabular-nums ${
                        s.saldoRow ? 'text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      {formatArs(s.montoCentavos)}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCuenta(s.cuenta);
                          setEditingMonto(s.montoCentavos === 0 ? '' : centavosAInput(s.montoCentavos));
                        }}
                        className={`min-h-11 rounded-lg px-2.5 py-1 text-sm font-semibold tabular-nums hover:bg-zinc-800 sm:min-h-8 ${
                          s.saldoRow ? 'text-zinc-100' : 'text-zinc-400'
                        }`}
                        title="Clic para editar saldo"
                      >
                        {formatArs(s.montoCentavos)}
                      </button>
                      {s.esLegacy && s.saldoRow && (
                        <button
                          type="button"
                          onClick={() => askDeleteSaldo(s.saldoRow!)}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
                          aria-label={`Eliminar saldo ${s.cuenta}`}
                        >
                          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Widget informativo de Suscripciones */}
        <div className="app-surface rounded-2xl border p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Repeat className="icon-section h-4 w-4" />
              <h2 className="text-sm font-semibold text-zinc-100">Suscripciones del mes</h2>
            </div>
            <span className="text-[11px] text-zinc-400">Informativo</span>
          </div>

          <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-400 tabular-nums">
            {dashboard.suscripcionesMes.totalArsCentavos > 0 && (
              <span>
                ARS:{' '}
                <strong className="text-zinc-100">
                  {formatArs(dashboard.suscripcionesMes.totalArsCentavos)}
                </strong>
              </span>
            )}
            {dashboard.suscripcionesMes.totalUsdCentavos > 0 && (
              <span>
                USD:{' '}
                <strong className="text-sky-300">
                  {formatUsd(dashboard.suscripcionesMes.totalUsdCentavos)}
                </strong>
              </span>
            )}
          </div>

          <div className="mt-3 divide-y divide-zinc-800/70">
            {dashboard.suscripcionesMes.items.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-400">
                Sin suscripciones activas para este mes.
              </p>
            ) : (
              dashboard.suscripcionesMes.items.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between py-2.5 text-sm first:pt-1 last:pb-0"
                >
                  <div>
                    <p className="font-medium text-zinc-200">{s.nombre}</p>
                    <p className="text-xs text-zinc-400">
                      Día {s.diaRenovacion} · {s.frecuencia}
                    </p>
                  </div>
                  <span
                    className={`font-semibold tabular-nums ${
                      s.moneda === 'USD' ? 'text-sky-300' : 'text-zinc-100'
                    }`}
                  >
                    {s.moneda === 'USD'
                      ? formatUsd(s.montoCentavos)
                      : formatArs(s.montoCentavos)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Los 8 bloques colapsables y filtrables */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Bloques del período
            </h2>
            <button
              type="button"
              onClick={toggleAllBloques}
              className="min-h-9 rounded-lg border border-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
            >
              {allBloquesOpen ? 'Colapsar todos' : 'Expandir todos'}
            </button>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              id="dashboard-filtro"
              type="text"
              aria-label="Filtrar movimientos"
              placeholder="Filtrar movimientos..."
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              className="app-surface w-full rounded-xl border py-2 pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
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
        </div>

        <div className="space-y-3">
          <BloqueSimple
            titulo="Variables"
            gastos={dashboard.bloques.variables.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.variables || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('variables')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="Pendientes (no impactados)"
            gastos={dashboard.bloques.pendientes.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.pendientes || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('pendientes')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
            onQuickPay={cerrado ? undefined : handleQuickPay}
          />
          <BloqueSimple
            titulo="Fijos impactados"
            gastos={dashboard.bloques.fijosImpactados.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.fijosImpactados || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('fijosImpactados')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="Únicos"
            gastos={dashboard.bloques.unicos.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.unicos || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('unicos')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="Servicios"
            gastos={dashboard.bloques.servicios.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.servicios || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('servicios')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="Tarjetas de terceros"
            porTarjeta={dashboard.bloques.tarjetasTerceros.porTarjeta}
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.tarjetasTerceros || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('tarjetasTerceros')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="Tarjetas propias"
            porTarjeta={dashboard.bloques.tarjetasPropias.porTarjeta}
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.tarjetasPropias || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('tarjetasPropias')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="Gastos USD tarjeta"
            porTarjeta={dashboard.bloques.gastosUsdTarjeta.porTarjeta}
            esUsd
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.gastosUsdTarjeta || filtroLower)}
            cerrado={cerrado}
            onToggle={() => toggleBloque('gastosUsdTarjeta')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={confirmDelete?.title ?? ''}
        description={confirmDelete?.description ?? ''}
        loading={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          setError(null);
          setDeleting(true);
          try {
            await confirmDelete.onConfirm();
            setConfirmDelete(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al eliminar');
            setConfirmDelete(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}

function GastoRow({
  gasto,
  esUsd = false,
  cerrado = false,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gasto: GastoInput;
  esUsd?: boolean;
  cerrado?: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  const hasQuickPay = Boolean(!cerrado && onQuickPay && gasto.estado === 'pendiente');

  return (
    <div
      className={`flex gap-2 px-3.5 py-2.5 text-sm transition hover:bg-zinc-900/40 ${
        hasQuickPay
          ? 'flex-col sm:flex-row sm:items-center sm:justify-between'
          : 'items-center justify-between'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-medium text-zinc-100">{gasto.descripcion}</p>
          {gasto.esEstimado && (
            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              est.
            </span>
          )}
          {gasto.cuotaActual && gasto.cuotaTotal && (
            <span className="badge-accent shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
              {gasto.cuotaActual}/{gasto.cuotaTotal}
            </span>
          )}
          {gasto.estado === 'pendiente' && !onQuickPay && (
            <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
              pend.
            </span>
          )}
        </div>
        <p className="truncate text-xs text-zinc-400">
          {formatFechaCorta(gasto.dia)} · {gasto.formaPago}
          {gasto.categoria ? ` · ${gasto.categoria}` : ''}
        </p>
      </div>

      <div
        className={`flex shrink-0 items-center gap-1.5 ${
          hasQuickPay ? 'justify-between sm:justify-end' : ''
        }`}
      >
        <span
          className={`font-semibold tabular-nums ${
            esUsd
              ? 'text-sky-300'
              : gasto.precioCentavos < 0
                ? 'text-emerald-400'
                : 'text-zinc-100'
          }`}
        >
          {esUsd ? formatUsd(gasto.precioCentavos) : formatArs(gasto.precioCentavos)}
        </span>
        {!cerrado && (
          <div className="flex items-center gap-1.5">
            {onQuickPay && gasto.estado === 'pendiente' && (
              <button
                type="button"
                onClick={() => onQuickPay(gasto)}
                className="btn-accent-soft inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border transition sm:min-h-8 sm:min-w-8"
                title="Marcar pagado"
                aria-label={`Marcar pagado ${gasto.descripcion}`}
              >
                <Check className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(gasto)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
              title="Editar"
              aria-label={`Editar ${gasto.descripcion}`}
            >
              <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(gasto)}
              className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
              title="Eliminar"
              aria-label={`Eliminar ${gasto.descripcion}`}
            >
              <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function GastoTable({
  gastos,
  esUsd = false,
  cerrado = false,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gastos: GastoInput[];
  esUsd?: boolean;
  cerrado?: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  return (
    <>
      {/* Móvil: lista compacta apilada */}
      <div className="divide-y divide-zinc-800/70 md:hidden">
        {gastos.map((g) => (
          <GastoRow
            key={g.id}
            gasto={g}
            esUsd={esUsd}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
            onQuickPay={onQuickPay}
          />
        ))}
      </div>

      {/* Desktop: vista tabular con columnas explícitas */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800/70 bg-zinc-900/35 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              <th className="w-24 px-4 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Descripción</th>
              <th className="w-40 px-3 py-2 font-medium">Categoría</th>
              <th className="w-36 px-3 py-2 font-medium">Forma de pago</th>
              <th className="w-36 px-3 py-2 text-right font-medium">Monto</th>
              {!cerrado && <th className="w-28 px-4 py-2 text-right font-medium">Acciones</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {gastos.map((g) => (
              <tr key={g.id} className="transition hover:bg-zinc-900/40">
                <td className="whitespace-nowrap px-4 py-2.5 text-xs text-zinc-400 tabular-nums">
                  {formatFechaCorta(g.dia)}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-zinc-100">{g.descripcion}</span>
                    {g.esEstimado && (
                      <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        est.
                      </span>
                    )}
                    {g.cuotaActual && g.cuotaTotal && (
                      <span className="badge-accent shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
                        {g.cuotaActual}/{g.cuotaTotal}
                      </span>
                    )}
                    {g.estado === 'pendiente' && !onQuickPay && (
                      <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        pend.
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs text-zinc-300">
                  {g.categoria || <span className="text-zinc-500">—</span>}
                </td>
                <td className="px-3 py-2.5 text-xs text-zinc-300">{g.formaPago}</td>
                <td
                  className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${
                    esUsd
                      ? 'text-sky-300'
                      : g.precioCentavos < 0
                        ? 'text-emerald-400'
                        : 'text-zinc-100'
                  }`}
                >
                  {esUsd ? formatUsd(g.precioCentavos) : formatArs(g.precioCentavos)}
                </td>
                {!cerrado && (
                  <td className="px-4 py-2 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      {onQuickPay && g.estado === 'pendiente' && (
                        <button
                          type="button"
                          onClick={() => onQuickPay(g)}
                          className="btn-accent-soft inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border transition"
                          title="Marcar pagado"
                          aria-label={`Marcar pagado ${g.descripcion}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(g)}
                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        title="Editar"
                        aria-label={`Editar ${g.descripcion}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(g)}
                        className="ml-0.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Eliminar"
                        aria-label={`Eliminar ${g.descripcion}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BloqueSimple({
  titulo,
  gastos,
  abierto,
  cerrado = false,
  onToggle,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  titulo: string;
  gastos: GastoInput[];
  abierto: boolean;
  cerrado?: boolean;
  onToggle: () => void;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  const totalCentavos = gastos.reduce((acc, g) => acc + g.precioCentavos, 0);

  return (
    <div className="app-surface overflow-hidden rounded-2xl border">
      <button
        type="button"
        aria-expanded={abierto}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          {abierto ? (
            <ChevronDown className="text-accent h-4 w-4 shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
          <span className="truncate text-sm font-semibold text-zinc-100">{titulo}</span>
          <span className="shrink-0 rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
            {gastos.length}
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm font-bold text-zinc-100 tabular-nums">
          {formatArs(totalCentavos)}
        </span>
      </button>

      {abierto && (
        <div className="border-t border-zinc-800/70">
          {gastos.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-400">Sin movimientos</p>
          ) : (
            <GastoTable
              gastos={gastos}
              cerrado={cerrado}
              onEdit={onEdit}
              onDelete={onDelete}
              onQuickPay={onQuickPay}
            />
          )}
        </div>
      )}
    </div>
  );
}

function BloqueTarjetas({
  titulo,
  porTarjeta,
  esUsd = false,
  filtroFn,
  abierto,
  cerrado = false,
  onToggle,
  onEdit,
  onDelete,
}: {
  titulo: string;
  porTarjeta: DesgloseTarjeta[];
  esUsd?: boolean;
  filtroFn: (g: GastoInput) => boolean;
  abierto: boolean;
  cerrado?: boolean;
  onToggle: () => void;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
}) {
  const gruposFiltrados = porTarjeta
    .map((grupo) => {
      const gastosFiltrados = grupo.gastos.filter(filtroFn);
      return {
        ...grupo,
        gastos: gastosFiltrados,
        totalCentavos: gastosFiltrados.reduce((acc, g) => acc + g.precioCentavos, 0),
      };
    })
    .filter((grupo) => grupo.gastos.length > 0);

  const count = gruposFiltrados.reduce((acc, g) => acc + g.gastos.length, 0);
  const totalCentavos = gruposFiltrados.reduce((acc, g) => acc + g.totalCentavos, 0);

  return (
    <div
      className={`app-surface overflow-hidden rounded-2xl border ${
        esUsd ? 'border-dashed border-sky-500/35' : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={abierto}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          {abierto ? (
            <ChevronDown className={`${esUsd ? 'text-sky-300' : 'text-accent'} h-4 w-4 shrink-0`} />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
          <span className="truncate text-sm font-semibold text-zinc-100">{titulo}</span>
          {esUsd && (
            <span className="shrink-0 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300">
              Informativo
            </span>
          )}
          <span className="shrink-0 rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
            {count}
          </span>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap text-sm font-bold tabular-nums ${
            esUsd ? 'text-sky-300' : 'text-zinc-100'
          }`}
        >
          {esUsd ? formatUsd(totalCentavos) : formatArs(totalCentavos)}
        </span>
      </button>

      {abierto && (
        <div className="divide-y divide-zinc-800/70 border-t border-zinc-800/70">
          {gruposFiltrados.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-400">Sin movimientos</p>
          ) : (
            gruposFiltrados.map((grupo) => (
              <div key={grupo.tarjetaId ?? 'none'}>
                <div className="flex items-center justify-between bg-zinc-900/50 px-4 py-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      esUsd ? 'text-sky-300' : 'text-accent'
                    }`}
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {grupo.nombre}
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      esUsd ? 'text-sky-300' : 'text-zinc-200'
                    }`}
                  >
                    {esUsd ? formatUsd(grupo.totalCentavos) : formatArs(grupo.totalCentavos)}
                  </span>
                </div>
                <GastoTable
                  gastos={grupo.gastos}
                  esUsd={esUsd}
                  cerrado={cerrado}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
