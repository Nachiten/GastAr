import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, LayoutDashboard, LockOpen, Plus, ReceiptText, RotateCcw, Settings, Sparkles, X } from 'lucide-react';
import type { DashboardCalculado, GastoInput, TarjetaInput } from '../domain/presupuesto';
import { client, readJsonOrThrow } from './api';
import { formatMontoInput, formatPeriodoLabel, parseMontoACentavos } from './format';
import { Dashboard, type PeriodoRow, type SaldoRealRow } from './pages/Dashboard';
import { Movimientos } from './pages/Movimientos';
import { Pendientes } from './pages/Pendientes';
import { Config } from './pages/Config';
import type { TemplateRow } from './pages/config/TemplatesTab';
import { ConfirmDialog } from './components/ConfirmDialog';
import { QuickAddModal } from './components/QuickAddModal';
import { NewMonthModal } from './components/NewMonthModal';
import { applyAccent, readSavedAccent } from './theme';

type Tab = 'dashboard' | 'movimientos' | 'pendientes' | 'config';

const VALID_TABS: readonly Tab[] = ['dashboard', 'movimientos', 'pendientes', 'config'];

function readInitialTab(): Tab {
  const hash = window.location.hash.replace(/^#/, '') as Tab;
  return VALID_TABS.includes(hash) ? hash : 'dashboard';
}

export interface ToastOptions {
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void>;
}

interface DashboardPayload {
  periodo: PeriodoRow;
  dashboard: DashboardCalculado;
  saldosReales: SaldoRealRow[];
  tarjetas: TarjetaInput[];
  categorias: Array<{ id: number; nombre: string }>;
  formasPago: Array<{ id: number; nombre: string }>;
  templates: TemplateRow[];
  categoriasSugeridas: Record<string, string>;
  hoy: string;
}

export function App() {
  const [tab, setTab] = useState<Tab>(readInitialTab);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Toast global con soporte de Deshacer (F5)
  const [toast, setToast] = useState<ToastOptions | null>(null);
  const [undoingToast, setUndoingToast] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [userEmail, setUserEmail] = useState('');
  const [hoy, setHoy] = useState('');
  const [periodoSugerido, setPeriodoSugerido] = useState('');
  const [periodos, setPeriodos] = useState<PeriodoRow[]>([]);
  const [periodoSeleccionado, setPeriodoSeleccionado] = useState<string>('');
  const [dashData, setDashData] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    applyAccent(readSavedAccent());
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((opts: ToastOptions) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(opts);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const allPendientes = useMemo(() => {
    if (!dashData) return [];
    const usdPendientes = dashData.dashboard.bloques.gastosUsdTarjeta.porTarjeta
      .flatMap((t) => t.gastos)
      .filter((g) => g.estado === 'pendiente');
    return [...dashData.dashboard.bloques.pendientes.gastos, ...usdPendientes].sort((a, b) => {
      if (a.dia === null && b.dia === null) return b.id - a.id;
      if (a.dia === null) return 1;
      if (b.dia === null) return -1;
      return a.dia.localeCompare(b.dia) || b.id - a.id;
    });
  }, [dashData]);

  // Modales
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingGasto, setEditingGasto] = useState<GastoInput | null>(null);
  const [newMonthOpen, setNewMonthOpen] = useState(false);
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false);
  const [reopening, setReopening] = useState(false);

  const isPeriodoCerrado = dashData?.periodo.cerrado ?? false;

  // Onboarding (primer período)
  const [firstPeriodo, setFirstPeriodo] = useState('');
  const [firstSaldo, setFirstSaldo] = useState('0');
  const [firstSueldo, setFirstSueldo] = useState('');
  const [creatingFirst, setCreatingFirst] = useState(false);

  const loadPeriodos = useCallback(async (preferPeriodo?: string) => {
    setError(null);
    const res = await client.api.periodos.$get();
    const data = await readJsonOrThrow<{
      periodos: PeriodoRow[];
      hoy: string;
      periodoActual: string;
      userEmail: string;
    }>(res);
    setPeriodos(data.periodos);
    setHoy(data.hoy);
    setPeriodoSugerido(data.periodoActual);
    setUserEmail(data.userEmail);
    setFirstPeriodo((prev) => prev || data.periodoActual);

    if (data.periodos.length === 0) {
      setPeriodoSeleccionado('');
      setDashData(null);
      return;
    }

    const nextSelected =
      preferPeriodo && data.periodos.some((p) => p.periodo === preferPeriodo)
        ? preferPeriodo
        : data.periodos.some((p) => p.periodo === data.periodoActual)
          ? data.periodoActual
          : (data.periodos[0]?.periodo ?? '');
    setPeriodoSeleccionado(nextSelected);
  }, []);

  const loadDashboard = useCallback(async (periodo: string) => {
    if (!periodo) return;
    setError(null);
    setLoadingDashboard(true);
    try {
      const dRes = await client.api.periodos[':periodo'].dashboard.$get({ param: { periodo } });
      const dJson = await readJsonOrThrow<DashboardPayload>(dRes);
      setDashData(dJson);
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  useEffect(() => {
    loadPeriodos()
      .catch((err) => setError(err instanceof Error ? err.message : 'Error al iniciar'))
      .finally(() => setLoadingInit(false));
  }, [loadPeriodos]);

  useEffect(() => {
    if (!periodoSeleccionado) return;
    loadDashboard(periodoSeleccionado).catch((err) =>
      setError(err instanceof Error ? err.message : 'Error cargando período'),
    );
  }, [periodoSeleccionado, loadDashboard]);

  // Atajo de teclado N en PC para abrir Carga rápida sin soltar el teclado
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!periodoSeleccionado || isPeriodoCerrado || quickAddOpen || newMonthOpen || reopenConfirmOpen) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setEditingGasto(null);
        setQuickAddOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [periodoSeleccionado, isPeriodoCerrado, quickAddOpen, newMonthOpen, reopenConfirmOpen]);

  async function handleCreateFirstPeriodo(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const saldoCentavos = parseMontoACentavos(firstSaldo);
    const sueldoCentavos = parseMontoACentavos(firstSueldo);
    if (saldoCentavos === null || sueldoCentavos === null) {
      setError('Ingresá montos válidos para saldo inicial y sueldo');
      return;
    }
    setCreatingFirst(true);
    try {
      const res = await client.api.periodos.$post({
        json: {
          periodo: firstPeriodo || periodoSugerido,
          saldoInicialCentavos: saldoCentavos,
          sueldoCentavos,
        },
      });
      const created = await readJsonOrThrow<{ periodo: PeriodoRow }>(res);
      await loadPeriodos(created.periodo.periodo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error creando período');
    } finally {
      setCreatingFirst(false);
    }
  }

  function refreshCurrent() {
    if (!periodoSeleccionado) return;
    loadPeriodos(periodoSeleccionado).catch((err) =>
      setError(err instanceof Error ? err.message : 'Error actualizando períodos'),
    );
    loadDashboard(periodoSeleccionado).catch((err) =>
      setError(err instanceof Error ? err.message : 'Error actualizando dashboard'),
    );
  }

  async function handleReabrirMes() {
    if (!periodoSeleccionado) return;
    setError(null);
    setReopening(true);
    try {
      const res = await client.api.periodos[':periodo'].$patch({
        param: { periodo: periodoSeleccionado },
        json: { cerrado: false },
      });
      await readJsonOrThrow(res);
      setReopenConfirmOpen(false);
      refreshCurrent();
      showToast({ message: `Período ${periodoSeleccionado} reabierto` });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reabrir el período');
      setReopenConfirmOpen(false);
    } finally {
      setReopening(false);
    }
  }

  if (loadingInit) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center text-sm text-zinc-400">
        Cargando GastAr...
      </div>
    );
  }

  // Pantalla de primer ingreso (sin períodos)
  if (periodos.length === 0) {
    return (
      <div className="app-canvas flex min-h-screen items-center justify-center p-4">
        <div className="app-surface-hero w-full max-w-md rounded-3xl border p-6">
          <div className="flex items-center gap-2.5">
            <div className="bg-accent-soft text-accent flex h-10 w-10 items-center justify-center rounded-2xl">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-zinc-100">GastAr</h1>
              <p className="text-xs text-zinc-400">Creá tu primer período para empezar</p>
            </div>
          </div>

          <form onSubmit={handleCreateFirstPeriodo} className="mt-6 space-y-4">
            <div>
              <label htmlFor="first-periodo" className="mb-1 block text-xs font-medium text-zinc-300">
                Período (YYYY-MM)
              </label>
              <input
                id="first-periodo"
                type="month"
                value={firstPeriodo}
                onChange={(e) => setFirstPeriodo(e.target.value)}
                required
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
            </div>

            <div>
              <label htmlFor="first-saldo" className="mb-1 block text-xs font-medium text-zinc-300">
                Saldo inicial consolidado (ARS)
              </label>
              <input
                id="first-saldo"
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={firstSaldo}
                onChange={(e) => setFirstSaldo(formatMontoInput(e.target.value))}
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
              <p className="mt-1 text-xs text-zinc-400">
                Suma de tu efectivo, bancos y billeteras en ARS hoy.
              </p>
            </div>

            <div>
              <label htmlFor="first-sueldo" className="mb-1 block text-xs font-medium text-zinc-300">
                Sueldo del mes (ARS)
              </label>
              <input
                id="first-sueldo"
                type="text"
                inputMode="decimal"
                autoFocus
                placeholder="Ej. 1.500.000"
                value={firstSueldo}
                onChange={(e) => setFirstSueldo(formatMontoInput(e.target.value))}
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creatingFirst}
              className="btn-primary w-full rounded-xl py-3 text-sm font-semibold transition disabled:opacity-50"
            >
              {creatingFirst ? 'Creando período...' : 'Comenzar'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app-canvas min-h-screen pb-36 text-zinc-100 md:pb-10">
      {/* Top Bar Desktop + Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[var(--bg-canvas)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-6">
            <span className="text-lg font-bold tracking-tight text-zinc-100">
              Gast<span className="text-accent">Ar</span>
            </span>

            {/* Nav Desktop */}
            <nav aria-label="Navegación principal" className="hidden items-center gap-1 md:flex">
              <button
                type="button"
                onClick={() => setTab('dashboard')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'dashboard'
                    ? 'nav-active'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => setTab('movimientos')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'movimientos'
                    ? 'nav-active'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <ReceiptText className="h-4 w-4" />
                Movimientos
              </button>
              <button
                type="button"
                onClick={() => setTab('pendientes')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'pendientes'
                    ? 'nav-active'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <Clock className="h-4 w-4" />
                Pendientes
                {allPendientes.length > 0 && (
                  <span className="badge-accent rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
                    {allPendientes.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('config')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'config'
                    ? 'nav-active'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <Settings className="h-4 w-4" />
                Config
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {userEmail && (
              <span className="hidden text-xs text-zinc-400 lg:inline">{userEmail}</span>
            )}
            {isPeriodoCerrado ? (
              <button
                type="button"
                onClick={() => setReopenConfirmOpen(true)}
                className="btn-secondary-cta inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition md:px-3.5 md:py-2 md:text-sm"
              >
                <LockOpen className="h-4 w-4" />
                Reabrir mes
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingGasto(null);
                  setQuickAddOpen(true);
                }}
                className="btn-primary hidden items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition md:inline-flex"
              >
                <Plus className="h-4 w-4" />
                Nuevo gasto
                <kbd className="kbd-accent rounded px-1.5 py-0.5 text-[10px] font-semibold">N</kbd>
              </button>
            )}
          </div>
        </div>

        {/* Barra sutil de carga al cambiar período */}
        {loadingDashboard && (
          <div className="h-0.5 w-full overflow-hidden bg-zinc-900" role="status" aria-label="Cargando período">
            <div className="bg-accent-solid h-full w-1/2 animate-pulse" />
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto max-w-6xl px-4 py-5 transition-opacity ${
          loadingDashboard ? 'opacity-70' : 'opacity-100'
        }`}
      >
        {error && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
          >
            <span>
              {/failed to fetch|load failed|no autenticado|token de cloudflare/i.test(error)
                ? 'Tu sesión expiró o se perdió la conexión. Recargá para volver a ingresar.'
                : error}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {/failed to fetch|load failed|no autenticado|token de cloudflare/i.test(error) && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="btn-secondary-cta inline-flex min-h-9 items-center rounded-lg border px-3 py-1 text-xs font-semibold"
                >
                  Recargar sesión
                </button>
              )}
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Cerrar error"
                className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {tab === 'dashboard' && dashData && (
          <Dashboard
            periodos={periodos}
            periodoSeleccionado={periodoSeleccionado}
            cerrado={isPeriodoCerrado}
            onReabrirMes={() => setReopenConfirmOpen(true)}
            onSelectPeriodo={setPeriodoSeleccionado}
            onOpenNewMonth={() => setNewMonthOpen(true)}
            dashboard={dashData.dashboard}
            saldosReales={dashData.saldosReales}
            formasPago={dashData.formasPago}
            onRefresh={refreshCurrent}
          />
        )}

        {tab === 'movimientos' && dashData && (
          <Movimientos
            periodos={periodos}
            periodoSeleccionado={periodoSeleccionado}
            hoy={dashData.hoy ?? hoy}
            cerrado={isPeriodoCerrado}
            onReabrirMes={() => setReopenConfirmOpen(true)}
            onSelectPeriodo={setPeriodoSeleccionado}
            dashboard={dashData.dashboard}
            onEditGasto={(g) => {
              if (isPeriodoCerrado) return;
              setEditingGasto(g);
              setQuickAddOpen(true);
            }}
            onRefresh={refreshCurrent}
            onShowToast={showToast}
          />
        )}

        {tab === 'pendientes' && dashData && (
          <Pendientes
            periodo={periodoSeleccionado}
            cerrado={isPeriodoCerrado}
            onReabrirMes={() => setReopenConfirmOpen(true)}
            pendientes={allPendientes}
            tarjetas={dashData.tarjetas}
            formasPago={dashData.formasPago}
            onEditGasto={(g) => {
              if (isPeriodoCerrado) return;
              setEditingGasto(g);
              setQuickAddOpen(true);
            }}
            onRefresh={refreshCurrent}
            onShowToast={showToast}
          />
        )}

        {tab === 'config' && (
          <Config
            periodos={periodos}
            periodoActual={dashData?.periodo ?? null}
            onRefreshDashboard={refreshCurrent}
            onPeriodoDeleted={() => {
              loadPeriodos().catch((err) =>
                setError(err instanceof Error ? err.message : 'Error recargando períodos'),
              );
            }}
          />
        )}
      </main>

      {/* Toast global con acción Deshacer (F5) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-zinc-700/90 bg-[var(--bg-surface-elevated)] px-4 py-3 text-sm text-zinc-100 shadow-2xl md:bottom-6"
        >
          <span className="min-w-0 truncate">{toast.message}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            {toast.onUndo && (
              <button
                type="button"
                disabled={undoingToast}
                onClick={async () => {
                  if (!toast.onUndo) return;
                  setUndoingToast(true);
                  try {
                    await toast.onUndo();
                    dismissToast();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'No se pudo deshacer');
                    dismissToast();
                  } finally {
                    setUndoingToast(false);
                  }
                }}
                className="btn-accent-soft inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {undoingToast ? 'Revirtiendo...' : (toast.undoLabel ?? 'Deshacer')}
              </button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Cerrar notificación"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Botón flotante + en móvil (oculto en Config o cuando el período está cerrado) */}
      {tab !== 'config' && !isPeriodoCerrado && (
        <button
          type="button"
          onClick={() => {
            setEditingGasto(null);
            setQuickAddOpen(true);
          }}
          aria-label="Nuevo gasto"
          className="btn-primary fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Barra de navegación inferior fija en móvil */}
      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/90 bg-[var(--bg-canvas)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4">
          <button
            type="button"
            onClick={() => setTab('dashboard')}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${
              tab === 'dashboard' ? 'text-accent' : 'text-zinc-400'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setTab('movimientos')}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${
              tab === 'movimientos' ? 'text-accent' : 'text-zinc-400'
            }`}
          >
            <ReceiptText className="h-5 w-5" />
            Movimientos
          </button>
          <button
            type="button"
            onClick={() => setTab('pendientes')}
            className={`relative flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${
              tab === 'pendientes' ? 'text-accent' : 'text-zinc-400'
            }`}
          >
            <div className="relative">
              <Clock className="h-5 w-5" />
              {allPendientes.length > 0 && (
                <span className="bg-accent-solid absolute -top-1 -right-2.5 rounded-full px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {allPendientes.length}
                </span>
              )}
            </div>
            Pendientes
          </button>
          <button
            type="button"
            onClick={() => setTab('config')}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium ${
              tab === 'config' ? 'text-accent' : 'text-zinc-400'
            }`}
          >
            <Settings className="h-5 w-5" />
            Config
          </button>
        </div>
      </nav>

      {/* Modales */}
      <QuickAddModal
        open={quickAddOpen && !isPeriodoCerrado}
        periodo={periodoSeleccionado}
        hoy={dashData?.hoy ?? hoy}
        tarjetas={dashData?.tarjetas ?? []}
        categorias={dashData?.categorias ?? []}
        formasPago={dashData?.formasPago ?? []}
        templates={dashData?.templates ?? []}
        categoriasSugeridas={dashData?.categoriasSugeridas ?? {}}
        editingGasto={editingGasto}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingGasto(null);
        }}
        onSaved={refreshCurrent}
      />

      <ConfirmDialog
        open={reopenConfirmOpen}
        variant="primary"
        title={`Reabrir ${formatPeriodoLabel(periodoSeleccionado)}`}
        description={`El período ${periodoSeleccionado} volverá a estar abierto y podrás crear, editar o eliminar movimientos y saldos de conciliación.`}
        confirmLabel="Reabrir mes"
        loading={reopening}
        onCancel={() => setReopenConfirmOpen(false)}
        onConfirm={() => void handleReabrirMes()}
      />

      <NewMonthModal
        open={newMonthOpen}
        periodoActual={periodoSeleccionado}
        periodoActualCerrado={dashData?.periodo.cerrado ?? false}
        onClose={() => setNewMonthOpen(false)}
        onCreated={(nuevoPeriodo) => {
          void loadPeriodos(nuevoPeriodo);
          showToast({ message: `Período ${nuevoPeriodo} creado correctamente` });
        }}
      />
    </div>
  );
}
