import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Pencil,
  Plus,
  Repeat,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  DashboardCalculado,
  DesgloseTarjeta,
  GastoInput,
} from '../../domain/presupuesto';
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
  onSelectPeriodo: (periodo: string) => void;
  onOpenNewMonth: () => void;
  dashboard: DashboardCalculado;
  saldosReales: SaldoRealRow[];
  onEditGasto: (gasto: GastoInput) => void;
  onRefresh: () => void;
}

const CUENTAS_DEFAULT = ['MP', 'Santander', 'PP', 'Efectivo'];

export function Dashboard({
  periodos,
  periodoSeleccionado,
  onSelectPeriodo,
  onOpenNewMonth,
  dashboard,
  saldosReales,
  onEditGasto,
  onRefresh,
}: DashboardProps) {
  const [filtro, setFiltro] = useState('');
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({
    variables: true,
    pendientes: true,
    fijosImpactados: false,
    unicos: false,
    servicios: false,
    tarjetasTerceros: true,
    tarjetasPropias: true,
    gastosUsdTarjeta: false,
  });

  // Conciliación inline
  const [editingCuenta, setEditingCuenta] = useState<string | null>(null);
  const [editingMonto, setEditingMonto] = useState('');
  const [nuevaCuenta, setNuevaCuenta] = useState('');
  const [nuevoMonto, setNuevoMonto] = useState('');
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

  const cuentasSugeridasFaltantes = useMemo(() => {
    const existentes = new Set(saldosReales.map((s) => s.cuenta.toLowerCase()));
    return CUENTAS_DEFAULT.filter((c) => !existentes.has(c.toLowerCase()));
  }, [saldosReales]);

  async function saveSaldoReal(cuenta: string, montoStr: string) {
    setError(null);
    const montoCentavos = parseMontoACentavos(montoStr);
    if (montoCentavos === null || !cuenta.trim()) {
      setError('Ingresá cuenta y monto válido para conciliar');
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
      setNuevaCuenta('');
      setNuevoMonto('');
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
          <select
            aria-label="Seleccionar período"
            value={periodoSeleccionado}
            onChange={(e) => onSelectPeriodo(e.target.value)}
            className="rounded-xl border border-zinc-800 bg-[#0d0d12] px-3.5 py-2 text-sm font-semibold text-zinc-100 focus:border-purple-500 focus:outline-none"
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
          className="inline-flex items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-500/10 px-3.5 py-2 text-sm font-medium text-purple-300 transition hover:border-purple-400 hover:bg-purple-500/20"
        >
          <CalendarPlus className="h-4 w-4" />
          Iniciar nuevo mes
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-400">
          {error}
        </p>
      )}

      {/* KPIs principales */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="neon-border rounded-2xl bg-[#0d0d12] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Saldo utilizable total
          </p>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight ${
              dashboard.saldoUtilizableTotalCentavos < 0 ? 'text-red-400' : 'text-zinc-50'
            }`}
          >
            {formatArs(dashboard.saldoUtilizableTotalCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Luego de ejecutados y pendientes ARS</p>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Saldo por cuarto restante
            </p>
            <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
              {dashboard.cuartosRestantes} {dashboard.cuartosRestantes === 1 ? 'cuarto' : 'cuartos'}
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight ${
              dashboard.saldoPorCuartoRestanteCentavos < 0 ? 'text-red-400' : 'text-purple-300'
            }`}
          >
            {formatArs(dashboard.saldoPorCuartoRestanteCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Disponible por Q restante</p>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Ejecutados ARS
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100">
            {formatArs(dashboard.ejecutadosArsCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Excluye consumos en USD</p>
        </div>

        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Pendientes ARS
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-100">
            {formatArs(dashboard.pendientesArsCentavos)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {dashboard.bloques.pendientes.gastos.length} sin impactar
          </p>
        </div>
      </section>

      {/* Comparativa Q1–Q4 Variables vs Presupuesto Semanal */}
      <section className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            Variables por cuarto (Q1–Q4) vs presupuesto
          </h2>
          <span className="text-xs text-zinc-400">
            Objetivo:{' '}
            <strong className="text-purple-300">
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
                    : 'border-zinc-800/80 bg-[#09090b]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">
                    {q.label} <span className="font-normal text-zinc-500">({q.rango})</span>
                  </span>
                  <span className={excedido ? 'font-semibold text-red-400' : 'text-zinc-400'}>
                    {excedido
                      ? `+${formatArs(q.gastadoCentavos - q.presupuestoCentavos)}`
                      : `Quedan ${formatArs(q.diferenciaCentavos)}`}
                  </span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-zinc-100">
                  {formatArs(q.gastadoCentavos)}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      excedido ? 'bg-red-500' : 'bg-purple-500'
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
        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-purple-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Conciliación de saldos (ARS)</h2>
            </div>
            <div className="flex items-center gap-4 text-xs">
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

          {/* Error de cálculo */}
          <div
            className={`mt-3 flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
              hayErrorConciliacion
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-purple-500/25 bg-purple-500/5 text-purple-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {hayErrorConciliacion ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              ) : (
                <Check className="h-4 w-4 shrink-0 text-purple-400" />
              )}
              <span className="font-medium">Error de cálculo</span>
            </div>
            <span className="font-bold">
              {dashboard.errorCalculoCentavos === 0
                ? '$ 0 (Conciliado)'
                : `${dashboard.errorCalculoCentavos > 0 ? '+' : ''}${formatArs(
                    dashboard.errorCalculoCentavos,
                  )}`}
            </span>
          </div>

          {/* Lista editable inline de saldos reales */}
          <div className="mt-3 space-y-2">
            {saldosReales.map((s) => {
              const isEditing = editingCuenta === s.cuenta;
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-[#09090b] px-3 py-2"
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
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={editingMonto}
                        onChange={(e) => setEditingMonto(formatMontoInput(e.target.value))}
                        className="w-32 rounded-lg border border-purple-500 bg-[#0d0d12] px-2.5 py-1 text-right text-sm text-zinc-100 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingSaldo}
                        className="rounded-lg bg-purple-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCuenta(null)}
                        className="rounded-lg px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                      >
                        ×
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCuenta(s.cuenta);
                          setEditingMonto(centavosAInput(s.montoCentavos));
                        }}
                        className="rounded-lg px-2 py-1 text-sm font-semibold text-zinc-100 hover:bg-zinc-800"
                        title="Clic para editar saldo"
                      >
                        {formatArs(s.montoCentavos)}
                      </button>
                      <button
                        type="button"
                        onClick={() => askDeleteSaldo(s)}
                        className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
                        aria-label={`Eliminar saldo ${s.cuenta}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Agregar nueva cuenta rápida */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveSaldoReal(nuevaCuenta, nuevoMonto);
              }}
              className="flex flex-wrap items-end gap-2 pt-2"
            >
              <div className="min-w-[140px] flex-1">
                <label className="mb-1 block text-[11px] text-zinc-400">Cuenta</label>
                <input
                  type="text"
                  list="cuentas-sugeridas"
                  placeholder="MP, Santander..."
                  value={nuevaCuenta}
                  onChange={(e) => setNuevaCuenta(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
                />
              </div>
              <datalist id="cuentas-sugeridas">
                {cuentasSugeridasFaltantes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Saldo real (ARS)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={nuevoMonto}
                  onChange={(e) => setNuevoMonto(formatMontoInput(e.target.value))}
                  className="w-32 rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-1.5 text-right text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingSaldo || !nuevaCuenta.trim() || !nuevoMonto.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-purple-600/90 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Cargar
              </button>
            </form>
          </div>
        </div>

        {/* Widget informativo de Suscripciones */}
        <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-purple-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Suscripciones del mes</h2>
            </div>
            <span className="text-[11px] text-zinc-500">Informativo</span>
          </div>

          <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-400">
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
                <strong className="text-purple-300">
                  {formatUsd(dashboard.suscripcionesMes.totalUsdCentavos)}
                </strong>
              </span>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {dashboard.suscripcionesMes.items.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">
                Sin suscripciones activas para este mes.
              </p>
            ) : (
              dashboard.suscripcionesMes.items.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-[#09090b] px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-zinc-200">{s.nombre}</p>
                    <p className="text-[11px] text-zinc-500">
                      Día {s.diaRenovacion} · {s.frecuencia}
                    </p>
                  </div>
                  <span className="font-semibold text-zinc-100">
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
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Bloques del período
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Filtrar movimientos..."
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#0d0d12] py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <BloqueSimple
            titulo="1. Variables"
            total={formatArs(dashboard.bloques.variables.totalCentavos)}
            gastos={dashboard.bloques.variables.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.variables || filtroLower)}
            onToggle={() => toggleBloque('variables')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="2. Fijos impactados"
            total={formatArs(dashboard.bloques.fijosImpactados.totalCentavos)}
            gastos={dashboard.bloques.fijosImpactados.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.fijosImpactados || filtroLower)}
            onToggle={() => toggleBloque('fijosImpactados')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="3. Únicos"
            total={formatArs(dashboard.bloques.unicos.totalCentavos)}
            gastos={dashboard.bloques.unicos.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.unicos || filtroLower)}
            onToggle={() => toggleBloque('unicos')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueSimple
            titulo="4. Pendientes (no impactados)"
            total={formatArs(dashboard.bloques.pendientes.totalCentavos)}
            gastos={dashboard.bloques.pendientes.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.pendientes || filtroLower)}
            onToggle={() => toggleBloque('pendientes')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
            onQuickPay={handleQuickPay}
          />
          <BloqueSimple
            titulo="5. Servicios"
            total={formatArs(dashboard.bloques.servicios.totalCentavos)}
            gastos={dashboard.bloques.servicios.gastos.filter(matchesFiltro)}
            abierto={Boolean(abiertos.servicios || filtroLower)}
            onToggle={() => toggleBloque('servicios')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="6. Tarjetas de terceros"
            total={formatArs(dashboard.bloques.tarjetasTerceros.totalCentavos)}
            porTarjeta={dashboard.bloques.tarjetasTerceros.porTarjeta}
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.tarjetasTerceros || filtroLower)}
            onToggle={() => toggleBloque('tarjetasTerceros')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="7. Tarjetas propias"
            total={formatArs(dashboard.bloques.tarjetasPropias.totalCentavos)}
            porTarjeta={dashboard.bloques.tarjetasPropias.porTarjeta}
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.tarjetasPropias || filtroLower)}
            onToggle={() => toggleBloque('tarjetasPropias')}
            onEdit={onEditGasto}
            onDelete={askDeleteGasto}
          />
          <BloqueTarjetas
            titulo="8. Gastos USD tarjeta (informativo)"
            total={formatUsd(dashboard.bloques.gastosUsdTarjeta.totalUsdCentavos)}
            porTarjeta={dashboard.bloques.gastosUsdTarjeta.porTarjeta}
            esUsd
            filtroFn={matchesFiltro}
            abierto={Boolean(abiertos.gastosUsdTarjeta || filtroLower)}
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
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gasto: GastoInput;
  esUsd?: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-[#09090b] px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-medium text-zinc-100">{gasto.descripcion}</p>
          {gasto.esEstimado && (
            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              est.
            </span>
          )}
          {gasto.cuotaActual && gasto.cuotaTotal && (
            <span className="shrink-0 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
              {gasto.cuotaActual}/{gasto.cuotaTotal}
            </span>
          )}
          {gasto.estado === 'pendiente' && !onQuickPay && (
            <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
              pend.
            </span>
          )}
        </div>
        <p className="truncate text-xs text-zinc-500">
          {formatFechaCorta(gasto.dia)} · {gasto.formaPago}
          {gasto.categoria ? ` · ${gasto.categoria}` : ''}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span
          className={`font-semibold ${
            gasto.precioCentavos < 0 ? 'text-purple-300' : 'text-zinc-100'
          }`}
        >
          {esUsd ? formatUsd(gasto.precioCentavos) : formatArs(gasto.precioCentavos)}
        </span>
        {onQuickPay && gasto.estado === 'pendiente' && (
          <button
            type="button"
            onClick={() => onQuickPay(gasto)}
            className="rounded-lg bg-purple-600/20 p-1.5 text-purple-300 hover:bg-purple-600 hover:text-white"
            title="Marcar pagado"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onEdit(gasto)}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
          title="Editar"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(gasto)}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
          title="Eliminar"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function BloqueSimple({
  titulo,
  total,
  gastos,
  abierto,
  onToggle,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  titulo: string;
  total: string;
  gastos: GastoInput[];
  abierto: boolean;
  onToggle: () => void;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          {abierto ? (
            <ChevronDown className="h-4 w-4 text-purple-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          )}
          <span className="text-sm font-semibold text-zinc-100">{titulo}</span>
          <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-400">
            {gastos.length}
          </span>
        </div>
        <span className="text-sm font-bold text-zinc-100">{total}</span>
      </button>

      {abierto && (
        <div className="space-y-2 border-t border-zinc-800/70 p-3">
          {gastos.length === 0 ? (
            <p className="py-2 text-center text-xs text-zinc-500">Sin movimientos</p>
          ) : (
            gastos.map((g) => (
              <GastoRow
                key={g.id}
                gasto={g}
                onEdit={onEdit}
                onDelete={onDelete}
                onQuickPay={onQuickPay}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

function BloqueTarjetas({
  titulo,
  total,
  porTarjeta,
  esUsd = false,
  filtroFn,
  abierto,
  onToggle,
  onEdit,
  onDelete,
}: {
  titulo: string;
  total: string;
  porTarjeta: DesgloseTarjeta[];
  esUsd?: boolean;
  filtroFn: (g: GastoInput) => boolean;
  abierto: boolean;
  onToggle: () => void;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
}) {
  const gruposFiltrados = porTarjeta
    .map((grupo) => ({
      ...grupo,
      gastos: grupo.gastos.filter(filtroFn),
    }))
    .filter((grupo) => grupo.gastos.length > 0);

  const count = gruposFiltrados.reduce((acc, g) => acc + g.gastos.length, 0);

  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          {abierto ? (
            <ChevronDown className="h-4 w-4 text-purple-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          )}
          <span className="text-sm font-semibold text-zinc-100">{titulo}</span>
          <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-400">
            {count}
          </span>
        </div>
        <span className={`text-sm font-bold ${esUsd ? 'text-purple-300' : 'text-zinc-100'}`}>
          {total}
        </span>
      </button>

      {abierto && (
        <div className="space-y-3 border-t border-zinc-800/70 p-3">
          {gruposFiltrados.length === 0 ? (
            <p className="py-2 text-center text-xs text-zinc-500">Sin movimientos</p>
          ) : (
            gruposFiltrados.map((grupo) => (
              <div key={grupo.tarjetaId ?? 'none'} className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-purple-300">
                    <CreditCard className="h-3.5 w-3.5" />
                    {grupo.nombre}
                  </span>
                  <span className="font-semibold text-zinc-300">
                    {esUsd ? formatUsd(grupo.totalCentavos) : formatArs(grupo.totalCentavos)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {grupo.gastos.map((g) => (
                    <GastoRow
                      key={g.id}
                      gasto={g}
                      esUsd={esUsd}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
