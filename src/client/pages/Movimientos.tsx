import { useEffect, useMemo, useState } from 'react';
import {
  Check,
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
  type DashboardCalculado,
  type GastoInput,
} from '../../domain/presupuesto';
import type { ToastOptions } from '../App';
import { client, readJsonOrThrow } from '../api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  formatArs,
  formatFechaCorta,
  formatPeriodoLabel,
  formatUsd,
} from '../format';
import {
  ALL_CUARTOS,
  BLOQUES_META,
  buildBloquesPorVista,
  buildCuartosComparacion,
  cuartoDeGasto,
  defaultBloquesActivos,
  getBloqueCount,
  type BloqueKey,
  type BloqueVista,
  type CuartoComparacion,
  type CuartoNum,
  type FiltroCuarto,
} from '../movimientos';
import type { PeriodoRow } from './Dashboard';

type MovimientosTab = 'bloques' | 'cuartos';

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

const ALL_BLOQUES_KEYS: readonly BloqueKey[] = BLOQUES_META.map((b) => b.key);

function defaultMobileCompareQ(
  periodo: string,
  hoy: string,
  dashboard: DashboardCalculado,
): CuartoNum {
  if (periodo === hoy.slice(0, 7)) {
    return cuartoDelDia(Number(hoy.slice(8, 10)));
  }
  const conDatos = dashboard.variablesPorCuarto.filter((c) => c.gastadoCentavos !== 0);
  return conDatos[conDatos.length - 1]?.cuarto ?? 1;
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
  const [activeTab, setActiveTab] = useState<MovimientosTab>('bloques');
  const [filtro, setFiltro] = useState('');

  // Estado de Tab "Por bloques" — persiste al cambiar de período
  const [selectedBloques, setSelectedBloques] = useState<BloqueKey[]>(() =>
    defaultBloquesActivos(dashboard),
  );
  const [selectedQ, setSelectedQ] = useState<FiltroCuarto>('all');

  // Estado de Tab "Comparar Qs"
  const [selectedQs, setSelectedQs] = useState<CuartoNum[]>(() => [...ALL_CUARTOS]);
  const [mobileCompareQ, setMobileCompareQ] = useState<CuartoNum | 'all'>(() =>
    defaultMobileCompareQ(periodoSeleccionado, hoy, dashboard),
  );

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Solo limpiar errores al cambiar de período (mantener filtros elegidos por el usuario)
  useEffect(() => {
    setError(null);
  }, [periodoSeleccionado]);

  const cuartoActualMes: CuartoNum | null =
    periodoSeleccionado === hoy.slice(0, 7)
      ? cuartoDelDia(Number(hoy.slice(8, 10)))
      : null;

  const hasFiltro = filtro.trim().length > 0;

  const bloquesVisibles = useMemo(
    () =>
      buildBloquesPorVista({
        dashboard,
        selectedBloques,
        selectedQ,
        filtro,
      }),
    [dashboard, selectedBloques, selectedQ, filtro],
  );

  const desktopCuartosVisibles = useMemo(
    () =>
      buildCuartosComparacion({
        dashboard,
        selectedQs,
        filtro,
      }),
    [dashboard, selectedQs, filtro],
  );

  const mobileCuartosVisibles = useMemo(
    () =>
      buildCuartosComparacion({
        dashboard,
        selectedQs: mobileCompareQ === 'all' ? ALL_CUARTOS : [mobileCompareQ],
        filtro,
      }),
    [dashboard, mobileCompareQ, filtro],
  );

  const cuartosCountMap = useMemo(() => {
    const counts: Record<CuartoNum, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const g of dashboard.bloques.variables.gastos) {
      counts[cuartoDeGasto(g)] += 1;
    }
    return counts;
  }, [dashboard.bloques.variables.gastos]);

  function toggleBloqueSelection(key: BloqueKey) {
    setSelectedBloques((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      const next = new Set([...prev, key]);
      return ALL_BLOQUES_KEYS.filter((k) => next.has(k));
    });
  }

  function toggleDesktopQ(q: CuartoNum) {
    setSelectedQs((prev) => {
      if (prev.includes(q)) {
        return prev.filter((item) => item !== q);
      }
      return [...prev, q].sort((a, b) => a - b);
    });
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
        gasto.tipo === 'tarjeta_usd'
          ? formatUsd(gasto.precioCentavos)
          : formatArs(gasto.precioCentavos)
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

  const bloquesGridCols =
    bloquesVisibles.length <= 1
      ? 'grid-cols-1'
      : bloquesVisibles.length === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  const isCompactBloques = bloquesVisibles.length >= 2;

  const cuartosGridCols =
    desktopCuartosVisibles.length <= 1
      ? 'grid-cols-1'
      : desktopCuartosVisibles.length === 2
        ? 'grid-cols-2'
        : desktopCuartosVisibles.length === 3
          ? 'grid-cols-2 xl:grid-cols-3'
          : 'grid-cols-2';

  const isCompactCuartos = desktopCuartosVisibles.length >= 2;

  return (
    <div className="space-y-5">
      {/* Header: título + período + buscador global */}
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
              className="absolute right-1.5 top-1.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs internas: Por bloques | Comparar Qs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Vista de movimientos"
          className="app-surface inline-flex rounded-xl border p-1"
        >
          <button
            id="tab-bloques"
            type="button"
            role="tab"
            aria-selected={activeTab === 'bloques'}
            aria-controls="panel-bloques"
            onClick={() => setActiveTab('bloques')}
            className={`min-h-10 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition sm:min-h-8 ${
              activeTab === 'bloques'
                ? 'nav-active border-[var(--accent-border)]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Por bloques
          </button>
          <button
            id="tab-cuartos"
            type="button"
            role="tab"
            aria-selected={activeTab === 'cuartos'}
            aria-controls="panel-cuartos"
            onClick={() => setActiveTab('cuartos')}
            className={`min-h-10 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition sm:min-h-8 ${
              activeTab === 'cuartos'
                ? 'nav-active border-[var(--accent-border)]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Comparar Qs
          </button>
        </div>

        {hasFiltro && (
          <p className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <Search className="h-3.5 w-3.5 text-accent" />
            <span>
              {activeTab === 'bloques' ? 'Buscando en todos los bloques' : 'Buscando en Q1–Q4'}
            </span>
          </p>
        )}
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

      {/* TAB 1: Por bloques */}
      {activeTab === 'bloques' && (
        <section
          id="panel-bloques"
          role="tabpanel"
          aria-labelledby="tab-bloques"
          className="space-y-4"
        >
          {/* Barra primaria (8 bloques) + barra secundaria (filtro global de Q) */}
          <div className="space-y-2.5">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div
                role="group"
                aria-label="Seleccionar bloques del período"
                className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0"
              >
                {BLOQUES_META.map((meta) => {
                  const count = getBloqueCount(dashboard, meta.key, hasFiltro ? 'all' : selectedQ);
                  const active = !hasFiltro && selectedBloques.includes(meta.key);
                  const isEmpty = count === 0;
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      title={meta.label}
                      aria-pressed={active}
                      disabled={hasFiltro}
                      onClick={() => toggleBloqueSelection(meta.key)}
                      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 md:min-h-9 ${
                        active
                          ? 'btn-accent-soft'
                          : 'border-zinc-800 bg-[var(--bg-surface)] text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                      } ${isEmpty && !hasFiltro ? 'opacity-60' : ''}`}
                    >
                      <span>{meta.shortLabel}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                          active ? 'bg-black/25 text-current' : 'bg-zinc-900/80 text-zinc-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {!hasFiltro && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedBloques(defaultBloquesActivos(dashboard, selectedQ))}
                    className="min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
                  >
                    Con mov.
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBloques([...ALL_BLOQUES_KEYS])}
                    disabled={selectedBloques.length === ALL_BLOQUES_KEYS.length}
                    className="min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBloques([])}
                    disabled={selectedBloques.length === 0}
                    className="min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Ninguno
                  </button>
                </div>
              )}
            </div>

            {/* Filtro secundario global por cuarto (aplica a todos los bloques) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-zinc-400">Cuarto:</span>
              <div
                role="group"
                aria-label="Filtrar todos los bloques por cuarto"
                className="flex flex-wrap items-center gap-1"
              >
                {(
                  [
                    { value: 'all', label: 'Todos' },
                    { value: 1, label: 'Q1' },
                    { value: 2, label: 'Q2' },
                    { value: 3, label: 'Q3' },
                    { value: 4, label: 'Q4' },
                  ] as const
                ).map((opt) => {
                  const active = !hasFiltro && selectedQ === opt.value;
                  const isCurrent = opt.value !== 'all' && cuartoActualMes === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      aria-pressed={active}
                      disabled={hasFiltro}
                      onClick={() => setSelectedQ(opt.value)}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        active
                          ? 'btn-accent-soft'
                          : 'border-zinc-800 bg-[var(--bg-surface)] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      <span>{opt.label}</span>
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
              </div>
            </div>
          </div>

          {/* Grilla adaptativa de bloques */}
          {bloquesVisibles.length === 0 ? (
            <div className="app-surface rounded-2xl border p-8 text-center">
              {hasFiltro ? (
                <>
                  <p className="text-sm text-zinc-300">
                    No hay movimientos que coincidan con &ldquo;{filtro}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFiltro('')}
                    className="btn-secondary-cta mt-3 min-h-10 rounded-xl border px-4 py-1.5 text-xs font-semibold transition sm:min-h-9"
                  >
                    Limpiar búsqueda
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-zinc-300">
                    No hay bloques seleccionados. Elegí uno o más arriba para ver tus movimientos.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBloques(defaultBloquesActivos(dashboard, selectedQ))}
                      className="btn-secondary-cta min-h-10 rounded-xl border px-4 py-1.5 text-xs font-semibold transition sm:min-h-9"
                    >
                      Mostrar con movimientos
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBloques([...ALL_BLOQUES_KEYS])}
                      className="min-h-10 rounded-xl border border-zinc-800 px-4 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 sm:min-h-9"
                    >
                      Mostrar todos
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className={`grid items-start gap-3 ${bloquesGridCols}`}>
              {bloquesVisibles.map((bloque) => (
                <BloquePanel
                  key={bloque.key}
                  bloque={bloque}
                  compact={isCompactBloques}
                  hasFiltro={hasFiltro}
                  selectedQ={selectedQ}
                  cerrado={cerrado}
                  onEdit={onEditGasto}
                  onDelete={askDeleteGasto}
                  onQuickPay={cerrado ? undefined : handleQuickPay}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Comparar Qs */}
      {activeTab === 'cuartos' && (
        <section
          id="panel-cuartos"
          role="tabpanel"
          aria-labelledby="tab-cuartos"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-zinc-200">Variables por cuarto</h2>
              <span className="rounded-full bg-zinc-800/90 px-2.5 py-0.5 text-xs font-semibold text-zinc-200 tabular-nums">
                {formatArs(dashboard.bloques.variables.totalCentavos)}
              </span>
            </div>

            {/* Desktop: chips multi-toggle Q1..Q4 + Todos */}
            <div
              className="hidden items-center gap-1.5 md:flex"
              role="group"
              aria-label="Seleccionar cuartos a comparar"
            >
              {dashboard.variablesPorCuarto.map((meta) => {
                const active = !hasFiltro && selectedQs.includes(meta.cuarto);
                const isCurrent = cuartoActualMes === meta.cuarto;
                const count = cuartosCountMap[meta.cuarto];
                return (
                  <button
                    key={meta.label}
                    type="button"
                    aria-pressed={active}
                    disabled={hasFiltro}
                    onClick={() => toggleDesktopQ(meta.cuarto)}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      active
                        ? 'btn-accent-soft'
                        : 'border-zinc-800 bg-[var(--bg-surface)] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <span>{meta.label}</span>
                    <span className="font-normal opacity-75">({meta.rango})</span>
                    <span className="rounded-full bg-zinc-900/70 px-1.5 py-0.5 text-[10px] tabular-nums">
                      {count}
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
              {!hasFiltro && (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedQs([...ALL_CUARTOS])}
                    disabled={selectedQs.length === ALL_CUARTOS.length}
                    className="ml-1 min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedQs([])}
                    disabled={selectedQs.length === 0}
                    className="min-h-9 rounded-xl border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Ninguno
                  </button>
                </>
              )}
            </div>

            {/* Mobile: toggle Ver todos / Un cuarto */}
            {!hasFiltro && (
              <button
                type="button"
                onClick={() =>
                  setMobileCompareQ((prev) =>
                    prev === 'all'
                      ? defaultMobileCompareQ(periodoSeleccionado, hoy, dashboard)
                      : 'all',
                  )
                }
                className="min-h-9 rounded-xl border border-zinc-800 px-3 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 md:hidden"
              >
                {mobileCompareQ === 'all' ? 'Un cuarto' : 'Ver todos'}
              </button>
            )}
          </div>

          {/* Mobile: selector segmentado Q1–Q4 */}
          {!hasFiltro && (
            <div
              role="group"
              aria-label="Seleccionar cuarto"
              className="app-surface grid grid-cols-4 gap-1 rounded-2xl border p-1 md:hidden"
            >
              {dashboard.variablesPorCuarto.map((meta) => {
                const active = mobileCompareQ === meta.cuarto;
                const isCurrent = cuartoActualMes === meta.cuarto;
                const count = cuartosCountMap[meta.cuarto];
                return (
                  <button
                    key={meta.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMobileCompareQ(meta.cuarto)}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-xl border px-1.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'nav-active border-[var(--accent-border)]'
                        : 'border-transparent text-zinc-400 hover:text-zinc-200'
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
                      {count} mov.
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Desktop: grilla side-by-side de Qs */}
          <div className="hidden md:block">
            {desktopCuartosVisibles.length === 0 ? (
              <div className="app-surface rounded-2xl border p-8 text-center">
                <p className="text-sm text-zinc-300">
                  {hasFiltro
                    ? `No hay variables que coincidan con "${filtro}".`
                    : 'Seleccioná al menos un cuarto arriba para comparar tus variables.'}
                </p>
                {hasFiltro ? (
                  <button
                    type="button"
                    onClick={() => setFiltro('')}
                    className="btn-secondary-cta mt-3 min-h-9 rounded-xl border px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Limpiar búsqueda
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedQs([...ALL_CUARTOS])}
                    className="btn-secondary-cta mt-3 min-h-9 rounded-xl border px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Mostrar Q1–Q4
                  </button>
                )}
              </div>
            ) : (
              <div className={`grid items-start gap-3 ${cuartosGridCols}`}>
                {desktopCuartosVisibles.map((item) => (
                  <CuartoVariablesPanel
                    key={item.meta.label}
                    item={item}
                    isCurrent={cuartoActualMes === item.meta.cuarto}
                    compact={isCompactCuartos}
                    cerrado={cerrado}
                    onEdit={onEditGasto}
                    onDelete={askDeleteGasto}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Mobile: Q seleccionado o todos apilados */}
          <div className="space-y-3 md:hidden">
            {mobileCuartosVisibles.length === 0 ? (
              <div className="app-surface rounded-2xl border p-8 text-center">
                <p className="text-sm text-zinc-300">
                  No hay variables que coincidan con &ldquo;{filtro}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setFiltro('')}
                  className="btn-secondary-cta mt-3 min-h-10 rounded-xl border px-4 py-1.5 text-xs font-semibold"
                >
                  Limpiar búsqueda
                </button>
              </div>
            ) : (
              mobileCuartosVisibles.map((item) => (
                <CuartoVariablesPanel
                  key={item.meta.label}
                  item={item}
                  isCurrent={cuartoActualMes === item.meta.cuarto}
                  compact={false}
                  cerrado={cerrado}
                  onEdit={onEditGasto}
                  onDelete={askDeleteGasto}
                />
              ))
            )}
          </div>
        </section>
      )}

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

function BloquePanel({
  bloque,
  compact,
  hasFiltro,
  selectedQ,
  cerrado,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  bloque: BloqueVista;
  compact: boolean;
  hasFiltro: boolean;
  selectedQ: FiltroCuarto;
  cerrado: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  const emptyText =
    selectedQ === 'all' || hasFiltro ? 'Sin movimientos' : `Sin movimientos en Q${selectedQ}`;

  if (bloque.kind === 'variables') {
    const excedido = !hasFiltro && bloque.totalCentavos > bloque.presupuestoCentavos;
    const pct =
      bloque.presupuestoCentavos > 0
        ? Math.min(Math.max((bloque.totalCentavos / bloque.presupuestoCentavos) * 100, 0), 100)
        : 0;
    const diferencia = bloque.presupuestoCentavos - bloque.totalCentavos;
    const showCuartoBadge = bloque.selectedQ === 'all' || hasFiltro;

    return (
      <div
        className={`app-surface flex flex-col overflow-hidden rounded-2xl border ${
          excedido ? 'border-red-500/35' : ''
        }`}
      >
        {/* Header de Variables + barra de presupuesto */}
        <div className="border-b border-zinc-800/70 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-bold text-zinc-100">{bloque.label}</span>
              {bloque.cuartoMeta && (
                <span className="shrink-0 text-xs text-zinc-400">
                  ({bloque.cuartoMeta.rango})
                </span>
              )}
              <span className="shrink-0 rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
                {bloque.count}
              </span>
            </div>
            <span className="shrink-0 whitespace-nowrap text-sm font-bold text-zinc-100 tabular-nums">
              {formatArs(bloque.totalCentavos)}
            </span>
          </div>

          {/* Barra de presupuesto */}
          {!hasFiltro && (
            <>
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-400 tabular-nums">
                  {bloque.selectedQ === 'all'
                    ? `Obj. mes ${formatArs(bloque.presupuestoCentavos)}`
                    : `Obj. ${formatArs(bloque.presupuestoCentavos)}`}
                </span>
                <span
                  className={`tabular-nums ${
                    excedido ? 'font-semibold text-red-400' : 'text-q-remaining'
                  }`}
                >
                  {excedido
                    ? `+${formatArs(bloque.totalCentavos - bloque.presupuestoCentavos)}`
                    : `Quedan ${formatArs(diferencia)}`}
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
            </>
          )}
        </div>

        {/* Contenido */}
        <div>
          {bloque.gastos.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-zinc-400">
              {bloque.selectedQ === 'all'
                ? 'Sin movimientos variables'
                : `Sin variables en Q${bloque.selectedQ}`}
            </p>
          ) : compact ? (
            <CompactGastoTable
              gastos={bloque.gastos}
              showCuartoBadge={showCuartoBadge}
              cerrado={cerrado}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ) : (
            <GastoTable
              gastos={bloque.gastos}
              showCuartoBadge={showCuartoBadge}
              cerrado={cerrado}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          )}
        </div>
      </div>
    );
  }

  if (bloque.kind === 'tarjetas') {
    const esUsd = bloque.esUsd;
    return (
      <div
        className={`app-surface flex flex-col overflow-hidden rounded-2xl border ${
          esUsd ? 'border-dashed border-sky-500/35' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800/70 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-zinc-100">{bloque.label}</span>
            {esUsd && (
              <span className="shrink-0 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                Informativo
              </span>
            )}
            <span className="shrink-0 rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
              {bloque.count}
            </span>
          </div>
          <span
            className={`shrink-0 whitespace-nowrap text-sm font-bold tabular-nums ${
              esUsd ? 'text-sky-300' : 'text-zinc-100'
            }`}
          >
            {esUsd ? formatUsd(bloque.totalCentavos) : formatArs(bloque.totalCentavos)}
          </span>
        </div>

        <div className="divide-y divide-zinc-800/70">
          {bloque.porTarjeta.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-zinc-400">{emptyText}</p>
          ) : (
            bloque.porTarjeta.map((grupo) => (
              <div key={grupo.tarjetaId ?? 'none'}>
                <div className="flex items-center justify-between bg-zinc-900/50 px-3.5 py-2 text-xs">
                  <span
                    className={`inline-flex min-w-0 items-center gap-1.5 truncate font-semibold ${
                      esUsd ? 'text-sky-300' : 'text-accent'
                    }`}
                  >
                    <CreditCard className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{grupo.nombre}</span>
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap font-semibold tabular-nums ${
                      esUsd ? 'text-sky-300' : 'text-zinc-200'
                    }`}
                  >
                    {esUsd ? formatUsd(grupo.totalCentavos) : formatArs(grupo.totalCentavos)}
                  </span>
                </div>
                {compact ? (
                  <CompactGastoTable
                    gastos={grupo.gastos}
                    esUsd={esUsd}
                    cerrado={cerrado}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                ) : (
                  <GastoTable
                    gastos={grupo.gastos}
                    esUsd={esUsd}
                    cerrado={cerrado}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // Bloque simple: Pendientes, Fijos impactados, Únicos, Servicios
  const blockQuickPay = bloque.key === 'pendientes' ? onQuickPay : undefined;

  return (
    <div className="app-surface flex flex-col overflow-hidden rounded-2xl border">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-zinc-100">{bloque.label}</span>
          <span className="shrink-0 rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums">
            {bloque.count}
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm font-bold text-zinc-100 tabular-nums">
          {formatArs(bloque.totalCentavos)}
        </span>
      </div>

      <div>
        {bloque.gastos.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-zinc-400">{emptyText}</p>
        ) : compact ? (
          <CompactGastoTable
            gastos={bloque.gastos}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
            onQuickPay={blockQuickPay}
          />
        ) : (
          <GastoTable
            gastos={bloque.gastos}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
            onQuickPay={blockQuickPay}
          />
        )}
      </div>
    </div>
  );
}

function CuartoVariablesPanel({
  item,
  isCurrent,
  compact,
  cerrado,
  onEdit,
  onDelete,
}: {
  item: CuartoComparacion;
  isCurrent: boolean;
  compact: boolean;
  cerrado: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
}) {
  const { meta, gastos, totalCentavos } = item;
  const excedido = meta.gastadoCentavos > meta.presupuestoCentavos;
  const pct =
    meta.presupuestoCentavos > 0
      ? Math.min(Math.max((meta.gastadoCentavos / meta.presupuestoCentavos) * 100, 0), 100)
      : 0;

  return (
    <div
      className={`app-surface flex flex-col overflow-hidden rounded-2xl border ${
        excedido ? 'border-red-500/35' : ''
      }`}
    >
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
            {formatArs(totalCentavos)}
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-zinc-400 tabular-nums">
            Obj. {formatArs(meta.presupuestoCentavos)}
          </span>
          <span
            className={`tabular-nums ${excedido ? 'font-semibold text-red-400' : 'text-q-remaining'}`}
          >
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

      <div className="flex-1">
        {gastos.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-zinc-400">
            Sin variables en {meta.label}
          </p>
        ) : compact ? (
          <CompactGastoTable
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

function CompactGastoTable({
  gastos,
  esUsd = false,
  showCuartoBadge = false,
  cerrado = false,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gastos: GastoInput[];
  esUsd?: boolean;
  showCuartoBadge?: boolean;
  cerrado?: boolean;
  onEdit: (g: GastoInput) => void;
  onDelete: (g: GastoInput) => void;
  onQuickPay?: (g: GastoInput) => void;
}) {
  return (
    <>
      {/* Mobile: filas apiladas con targets táctiles min-h-11 */}
      <div className="divide-y divide-zinc-800/70 md:hidden">
        {gastos.map((g) => (
          <GastoRow
            key={g.id}
            gasto={g}
            esUsd={esUsd}
            showCuartoBadge={showCuartoBadge}
            cerrado={cerrado}
            onEdit={onEdit}
            onDelete={onDelete}
            onQuickPay={onQuickPay}
          />
        ))}
      </div>

      {/* Desktop: tabla compacta unificada de 3 columnas */}
      <div className="hidden md:block">
        <table className="w-full table-fixed border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800/70 bg-zinc-900/35 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              <th className="px-3 py-2 font-medium">Movimiento</th>
              <th className="w-24 px-2 py-2 text-right font-medium">Monto</th>
              {!cerrado && (
                <th
                  className={`${onQuickPay ? 'w-24' : 'w-16'} px-2 py-2 text-right font-medium`}
                >
                  Acciones
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {gastos.map((g) => (
              <tr key={g.id} className="transition hover:bg-zinc-900/40">
                <td className="min-w-0 px-3 py-2 align-top">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-zinc-100" title={g.descripcion}>
                      {g.descripcion}
                    </span>
                    {showCuartoBadge && (
                      <span className="shrink-0 rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                        Q{cuartoDeGasto(g)}
                      </span>
                    )}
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
                  <p className="truncate text-[11px] text-zinc-400 tabular-nums">
                    {formatFechaCorta(g.dia)} · {g.formaPago}
                    {g.categoria ? ` · ${g.categoria}` : ''}
                  </p>
                </td>
                <td
                  className={`whitespace-nowrap px-2 py-2 text-right align-top font-semibold tabular-nums ${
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
                  <td className="px-2 py-1.5 text-right align-top">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {onQuickPay && g.estado === 'pendiente' && (
                        <button
                          type="button"
                          onClick={() => onQuickPay(g)}
                          className="btn-accent-soft inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg border transition"
                          title="Marcar pagado"
                          aria-label={`Marcar pagado ${g.descripcion}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(g)}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                        title="Editar"
                        aria-label={`Editar ${g.descripcion}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(g)}
                        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400"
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

function GastoRow({
  gasto,
  esUsd = false,
  showCuartoBadge = false,
  cerrado = false,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gasto: GastoInput;
  esUsd?: boolean;
  showCuartoBadge?: boolean;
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
          {showCuartoBadge && (
            <span className="shrink-0 rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
              Q{cuartoDeGasto(gasto)}
            </span>
          )}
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
        <p className="truncate text-xs text-zinc-400 tabular-nums">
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
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
              title="Editar"
              aria-label={`Editar ${gasto.descripcion}`}
            >
              <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(gasto)}
              className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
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
  showCuartoBadge = false,
  cerrado = false,
  onEdit,
  onDelete,
  onQuickPay,
}: {
  gastos: GastoInput[];
  esUsd?: boolean;
  showCuartoBadge?: boolean;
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
            showCuartoBadge={showCuartoBadge}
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
                    {showCuartoBadge && (
                      <span className="shrink-0 rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                        Q{cuartoDeGasto(g)}
                      </span>
                    )}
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
                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                        title="Editar"
                        aria-label={`Editar ${g.descripcion}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(g)}
                        className="ml-0.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400"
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
