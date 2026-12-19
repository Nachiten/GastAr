import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Lock,
  LockOpen,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  cuartoDelDia,
  type CuartoVariables,
  type DashboardCalculado,
  type DesgloseTarjeta,
  type GastoInput,
} from '../../domain/presupuesto';
import type { ToastOptions } from '../App';
import { client, readJsonOrThrow } from '../api';
import {
  formatArs,
  formatFechaCorta,
  formatPeriodoLabel,
  formatUsd,
} from '../format';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { PeriodoRow } from './Dashboard';

type CuartoNum = 1 | 2 | 3 | 4;
const ALL_CUARTOS: CuartoNum[] = [1, 2, 3, 4];

interface MovimientosProps {
  periodos: PeriodoRow[];
  periodoSeleccionado: string;
  hoy: string;
  cerrado?: boolean;
  onReabrirMes?: () => void;
  onSelectPeriodo: (periodo: string) => void;
  dashboard: DashboardCalculado;
  onEditGasto: (gasto: GastoInput) => void;
  onRefresh: () => void;
  onShowToast?: (opts: ToastOptions) => void;
}

function defaultDesktopQs(
  periodo: string,
  hoy: string,
  gastosPorQ: Record<CuartoNum, GastoInput[]>,
): CuartoNum[] {
  const periodoHoy = hoy.slice(0, 7);
  if (periodo === periodoHoy) {
    const actual = cuartoDelDia(Number(hoy.slice(8, 10)));
    if (actual === 1) return [1, 2];
    return [(actual - 1) as CuartoNum, actual];
  }
  const conDatos = ALL_CUARTOS.filter((q) => gastosPorQ[q].length > 0);
  if (conDatos.length >= 2) return conDatos.slice(-3);
  if (conDatos.length === 1) {
    const q = conDatos[0]!;
    return q === 4 ? [3, 4] : [q, (q + 1) as CuartoNum];
  }
  return [1, 2];
}

function defaultMobileQ(
  periodo: string,
  hoy: string,
  gastosPorQ: Record<CuartoNum, GastoInput[]>,
): CuartoNum {
  const periodoHoy = hoy.slice(0, 7);
  if (periodo === periodoHoy) {
    return cuartoDelDia(Number(hoy.slice(8, 10)));
  }
  const conDatos = ALL_CUARTOS.filter((q) => gastosPorQ[q].length > 0);
  return conDatos[conDatos.length - 1] ?? 1;
}

export function Movimientos({
  periodos,
  periodoSeleccionado,
  hoy,
  cerrado = false,
  onReabrirMes,
  onSelectPeriodo,
  dashboard,
  onEditGasto,
  onRefresh,
  onShowToast,
}: MovimientosProps) {
  const [filtro, setFiltro] = useState('');
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({
    pendientes: true,
    fijosImpactados: true,
    unicos: true,
    servicios: true,
    tarjetasTerceros: true,
    tarjetasPropias: true,
    gastosUsdTarjeta: true,
  });

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gastosVariablesPorQ = useMemo(() => {
    const map: Record<CuartoNum, GastoInput[]> = { 1: [], 2: [], 3: [], 4: [] };
    for (const g of dashboard.bloques.variables.gastos) {
      const diaNum = g.dia ? Number(g.dia.slice(8, 10)) : 1;
      const q = cuartoDelDia(diaNum);
      map[q].push(g);
    }
    return map;
  }, [dashboard.bloques.variables.gastos]);

  const cuartoActualMes: CuartoNum | null =
    periodoSeleccionado === hoy.slice(0, 7)
      ? cuartoDelDia(Number(hoy.slice(8, 10)))
      : null;

  const [selectedQs, setSelectedQs] = useState<CuartoNum[]>(() =>
    defaultDesktopQs(periodoSeleccionado, hoy, gastosVariablesPorQ),
  );
  const [mobileQ, setMobileQ] = useState<CuartoNum | 'all'>(() =>
    defaultMobileQ(periodoSeleccionado, hoy, gastosVariablesPorQ),
  );

  // Recalcular selección inicial al cambiar de período
  useEffect(() => {
    setSelectedQs(defaultDesktopQs(periodoSeleccionado, hoy, gastosVariablesPorQ));
    setMobileQ(defaultMobileQ(periodoSeleccionado, hoy, gastosVariablesPorQ));
    setFiltro('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodoSeleccionado]);

  const allBloquesOpen = Object.values(abiertos).every(Boolean);

  function toggleAllBloques() {
    const next = !allBloquesOpen;
    setAbiertos({
      pendientes: next,
      fijosImpactados: next,
      unicos: next,
      servicios: next,
      tarjetasTerceros: next,
      tarjetasPropias: next,
      gastosUsdTarjeta: next,
    });
  }

  function toggleBloque(key: string) {
    setAbiertos((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleDesktopQ(q: CuartoNum) {
    setSelectedQs((prev) => {
      if (prev.includes(q)) {
        return prev.filter((item) => item !== q);
      }
      return [...prev, q].sort((a, b) => a - b);
    });
  }

  const filtroLower = filtro.trim().toLowerCase();

  function matchesFiltro(g: GastoInput): boolean {
    if (!filtroLower) return true;
    return (
      g.descripcion.toLowerCase().includes(filtroLower) ||
      g.categoria.toLowerCase().includes(filtroLower) ||
      g.formaPago.toLowerCase().includes(filtroLower)
    );
  }

  const cuartosData = useMemo(() => {
    return dashboard.variablesPorCuarto.map((meta) => {
      const todos = gastosVariablesPorQ[meta.cuarto];
      const filtrados = todos.filter(matchesFiltro);
      return {
        meta,
        todos,
        filtrados,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard.variablesPorCuarto, gastosVariablesPorQ, filtroLower]);

  // En desktop: si hay filtro activo, mostramos los Q con coincidencias para no ocultar resultados
  const desktopCuartosVisibles = useMemo(() => {
    if (filtroLower) {
      return cuartosData.filter((c) => c.filtrados.length > 0);
    }
    return cuartosData.filter((c) => selectedQs.includes(c.meta.cuarto));
  }, [cuartosData, filtroLower, selectedQs]);

  // En mobile: si hay filtro activo, buscamos en Q1–Q4 automáticamente
  const mobileCuartosVisibles = useMemo(() => {
    if (filtroLower) {
      return cuartosData.filter((c) => c.filtrados.length > 0);
    }
    if (mobileQ === 'all') return cuartosData;
    return cuartosData.filter((c) => c.meta.cuarto === mobileQ);
  }, [cuartosData, filtroLower, mobileQ]);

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

  const desktopGridCols =
    desktopCuartosVisibles.length <= 1
      ? 'grid-cols-1'
      : desktopCuartosVisibles.length === 2
        ? 'grid-cols-2'
        : desktopCuartosVisibles.length === 3
          ? 'grid-cols-2 xl:grid-cols-3'
          : 'grid-cols-2';

  const isCompactDesktop = desktopCuartosVisibles.length >= 2;

  return (
    <div className="space-y-6">
      {/* Header período + filtro global */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold tracking-tight text-zinc-100">Movimientos</h1>
          <select
            id="movimientos-periodo"
            aria-label="Seleccionar período"
            value={periodoSeleccionado}
            onChange={(e) => onSelectPeriodo(e.target.value)}
            className="app-surface min-h-11 rounded-xl border px-3 py-1.5 text-sm font-semibold text-zinc-100 focus:border-[var(--accent-border)] sm:min-h-9"
          >
            {periodos.map((p) => (
              <option key={p.periodo} value={p.periodo}>
                {formatPeriodoLabel(p.periodo)} ({p.periodo}){p.cerrado ? ' · Cerrado' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            id="movimientos-filtro"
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

      {cerrado && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-300">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-zinc-400" />
            <span>
              <strong className="text-zinc-100">Período cerrado</strong> — modo solo lectura. Reabrí
              el mes para cargar, editar o eliminar movimientos.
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

      {/* Sección 1: Variables por cuarto (Q1–Q4) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Variables por cuarto
            </h2>
            <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-xs font-semibold text-zinc-200 tabular-nums">
              {formatArs(dashboard.bloques.variables.totalCentavos)}
            </span>
          </div>

          {/* Selector Desktop: toggles multi-selección para comparar Qs side-by-side */}
          <div className="hidden items-center gap-1.5 md:flex" role="group" aria-label="Mostrar u ocultar cuartos">
            {cuartosData.map(({ meta, todos }) => {
              const active = !filtroLower && selectedQs.includes(meta.cuarto);
              const isCurrent = cuartoActualMes === meta.cuarto;
              return (
                <button
                  key={meta.label}
                  type="button"
                  aria-pressed={active}
                  disabled={Boolean(filtroLower)}
                  onClick={() => toggleDesktopQ(meta.cuarto)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                    active
                      ? 'btn-accent-soft'
                      : 'border-zinc-800 bg-[var(--bg-surface)] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <span>{meta.label}</span>
                  <span className="font-normal opacity-75">({meta.rango})</span>
                  <span className="rounded-full bg-zinc-900/70 px-1.5 py-0.5 text-[10px] tabular-nums">
                    {todos.length}
                  </span>
                  {isCurrent && (
                    <span
                      className="bg-accent-solid h-1.5 w-1.5 rounded-full"
                      title="Cuarto actual"
                      aria-label="Cuarto actual"
                    />
                  )}
                </button>
              );
            })}
            {!filtroLower && (
              <button
                type="button"
                onClick={() =>
                  setSelectedQs(selectedQs.length === 4 ? defaultDesktopQs(periodoSeleccionado, hoy, gastosVariablesPorQ) : ALL_CUARTOS)
                }
                className="ml-1 min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
              >
                {selectedQs.length === 4 ? 'Reducir' : 'Ver todos'}
              </button>
            )}
          </div>

          {/* Toggle Mobile: Ver todos / Por cuarto */}
          {!filtroLower && (
            <button
              type="button"
              onClick={() =>
                setMobileQ((prev) =>
                  prev === 'all'
                    ? defaultMobileQ(periodoSeleccionado, hoy, gastosVariablesPorQ)
                    : 'all',
                )
              }
              className="min-h-9 rounded-lg border border-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 md:hidden"
            >
              {mobileQ === 'all' ? 'Un cuarto' : 'Ver todos'}
            </button>
          )}
        </div>

        {/* Selector Mobile: segmented control Q1–Q4 */}
        {!filtroLower && (
          <div
            role="tablist"
            aria-label="Seleccionar cuarto"
            className="app-surface grid grid-cols-4 gap-1 rounded-2xl border p-1 md:hidden"
          >
            {cuartosData.map(({ meta, todos }) => {
              const active = mobileQ === meta.cuarto;
              const isCurrent = cuartoActualMes === meta.cuarto;
              return (
                <button
                  key={meta.label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileQ(meta.cuarto)}
                  className={`flex min-h-11 flex-col items-center justify-center rounded-xl px-1.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'nav-active border border-[var(--accent-border)]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    {meta.label}
                    {isCurrent && (
                      <span
                        className="bg-accent-solid h-1.5 w-1.5 rounded-full"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="text-[10px] font-normal opacity-80 tabular-nums">
                    {todos.length} mov.
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Vista Desktop: 1 a 3 tablas side-by-side (o 2x2 si se eligen los 4) */}
        <div className="hidden md:block">
          {desktopCuartosVisibles.length === 0 ? (
            <div className="app-surface rounded-2xl border p-6 text-center">
              <p className="text-sm text-zinc-400">
                {filtroLower
                  ? `No hay variables que coincidan con "${filtro}".`
                  : 'Seleccioná al menos un cuarto arriba para ver o comparar tus variables.'}
              </p>
              {!filtroLower && (
                <button
                  type="button"
                  onClick={() => setSelectedQs(ALL_CUARTOS)}
                  className="btn-secondary-cta mt-3 min-h-9 rounded-xl border px-3.5 py-1.5 text-xs font-semibold"
                >
                  Mostrar Q1–Q4
                </button>
              )}
            </div>
          ) : (
            <div className={`grid gap-3 ${desktopGridCols}`}>
              {desktopCuartosVisibles.map(({ meta, filtrados }) => (
                <CuartoVariablesPanel
                  key={meta.label}
                  meta={meta}
                  gastos={filtrados}
                  isCurrent={cuartoActualMes === meta.cuarto}
                  isFiltered={Boolean(filtroLower)}
                  compact={isCompactDesktop}
                  cerrado={cerrado}
                  onEdit={onEditGasto}
                  onDelete={askDeleteGasto}
                />
              ))}
            </div>
          )}
        </div>

        {/* Vista Mobile: Q activo o todos apilados */}
        <div className="space-y-3 md:hidden">
          {mobileCuartosVisibles.length === 0 ? (
            <div className="app-surface rounded-2xl border p-6 text-center">
              <p className="text-sm text-zinc-400">
                No hay variables que coincidan con &ldquo;{filtro}&rdquo;.
              </p>
            </div>
          ) : (
            mobileCuartosVisibles.map(({ meta, filtrados }) => (
              <CuartoVariablesPanel
                key={meta.label}
                meta={meta}
                gastos={filtrados}
                isCurrent={cuartoActualMes === meta.cuarto}
                isFiltered={Boolean(filtroLower)}
                compact={false}
                cerrado={cerrado}
                onEdit={onEditGasto}
                onDelete={askDeleteGasto}
              />
            ))
          )}
        </div>
      </section>

      {/* Sección 2: Otros bloques del período */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Otros bloques del período
            </h2>
            <button
              type="button"
              onClick={toggleAllBloques}
              className="min-h-9 rounded-lg border border-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
            >
              {allBloquesOpen ? 'Colapsar todos' : 'Expandir todos'}
            </button>
          </div>
        </div>

        <div className="space-y-3">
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

function CuartoVariablesPanel({
  meta,
  gastos,
  isCurrent,
  isFiltered,
  compact,
  cerrado,
  onEdit,
  onDelete,
}: {
  meta: CuartoVariables;
  gastos: GastoInput[];
  isCurrent: boolean;
  isFiltered: boolean;
  compact: boolean;
  cerrado: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
}) {
  const excedido = meta.gastadoCentavos > meta.presupuestoCentavos;
  const pct =
    meta.presupuestoCentavos > 0
      ? Math.min(Math.max((meta.gastadoCentavos / meta.presupuestoCentavos) * 100, 0), 100)
      : 0;
  const totalMostrado = isFiltered
    ? gastos.reduce((acc, g) => acc + g.precioCentavos, 0)
    : meta.gastadoCentavos;

  return (
    <div
      className={`app-surface flex flex-col overflow-hidden rounded-2xl border ${
        excedido ? 'border-red-500/35' : ''
      }`}
    >
      {/* Header del cuarto */}
      <div className="border-b border-zinc-800/70 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm font-bold text-zinc-100">{meta.label}</span>
            <span className="text-xs text-zinc-400">({meta.rango})</span>
            {isCurrent && (
              <span className="badge-accent rounded-full px-2 py-0.5 text-[10px] font-semibold">
                Actual
              </span>
            )}
            <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
              {gastos.length}
            </span>
          </div>
          <span className="shrink-0 whitespace-nowrap text-sm font-bold text-zinc-100 tabular-nums">
            {formatArs(totalMostrado)}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-400 tabular-nums">
            Obj. {formatArs(meta.presupuestoCentavos)}
          </span>
          <span className={`tabular-nums ${excedido ? 'font-semibold text-red-400' : 'text-q-remaining'}`}>
            {excedido
              ? `+${formatArs(meta.gastadoCentavos - meta.presupuestoCentavos)}`
              : `Quedan ${formatArs(meta.diferenciaCentavos)}`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className={`h-full rounded-full transition-all ${
              excedido ? 'bg-red-500' : 'bg-accent-solid'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Lista / tabla de gastos del cuarto */}
      <div className="flex-1">
        {gastos.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-zinc-400">
            Sin variables en {meta.label}
          </p>
        ) : compact ? (
          <CompactQTable
            gastos={gastos}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ) : (
          <GastoTable
            gastos={gastos}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        )}
      </div>
    </div>
  );
}

function CompactQTable({
  gastos,
  cerrado = false,
  onEdit,
  onDelete,
}: {
  gastos: GastoInput[];
  cerrado?: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
}) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-xs">
      <thead>
        <tr className="border-b border-zinc-800/70 bg-zinc-900/35 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
          <th className="w-12 px-3 py-2 font-medium">Día</th>
          <th className="px-2 py-2 font-medium">Movimiento</th>
          <th className="w-24 px-2 py-2 text-right font-medium">Monto</th>
          {!cerrado && <th className="w-16 px-2 py-2 text-right font-medium">Acc.</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-800/60">
        {gastos.map((g) => (
          <tr key={g.id} className="transition hover:bg-zinc-900/40">
            <td className="whitespace-nowrap px-3 py-2 align-top text-[11px] text-zinc-400 tabular-nums">
              {formatFechaCorta(g.dia)}
            </td>
            <td className="min-w-0 px-2 py-2 align-top">
              <p className="truncate font-medium text-zinc-100" title={g.descripcion}>
                {g.descripcion}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {g.formaPago}
                {g.categoria ? ` · ${g.categoria}` : ''}
              </p>
            </td>
            <td
              className={`whitespace-nowrap px-2 py-2 text-right align-top font-semibold tabular-nums ${
                g.precioCentavos < 0 ? 'text-emerald-400' : 'text-zinc-100'
              }`}
            >
              {formatArs(g.precioCentavos)}
            </td>
            {!cerrado && (
              <td className="px-2 py-1.5 text-right align-top">
                <div className="inline-flex items-center justify-end gap-0.5">
                  <button
                    type="button"
                    onClick={() => onEdit(g)}
                    className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    title="Editar"
                    aria-label={`Editar ${g.descripcion}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(g)}
                    className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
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
