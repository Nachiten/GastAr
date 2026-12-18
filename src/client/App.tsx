import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, LayoutDashboard, Plus, Settings, Sparkles } from 'lucide-react';
import type { DashboardCalculado, GastoInput, TarjetaInput } from '../domain/presupuesto';
import { client, readJsonOrThrow } from './api';
import { formatMontoInput, parseMontoACentavos } from './format';
import { Dashboard, type PeriodoRow, type SaldoRealRow } from './pages/Dashboard';
import { Pendientes } from './pages/Pendientes';
import { Config } from './pages/Config';
import type { TemplateRow } from './pages/config/TemplatesTab';
import { QuickAddModal } from './components/QuickAddModal';
import { NewMonthModal } from './components/NewMonthModal';

type Tab = 'dashboard' | 'pendientes' | 'config';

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
  const [tab, setTab] = useState<Tab>('dashboard');
  const [loadingInit, setLoadingInit] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [userEmail, setUserEmail] = useState('');
  const [hoy, setHoy] = useState('');
  const [periodoSugerido, setPeriodoSugerido] = useState('');
  const [periodos, setPeriodos] = useState<PeriodoRow[]>([]);
  const [periodoSeleccionado, setPeriodoSeleccionado] = useState<string>('');
  const [dashData, setDashData] = useState<DashboardPayload | null>(null);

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
    const dRes = await client.api.periodos[':periodo'].dashboard.$get({ param: { periodo } });
    const dJson = await readJsonOrThrow<DashboardPayload>(dRes);
    setDashData(dJson);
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
      if (!periodoSeleccionado || quickAddOpen || newMonthOpen) return;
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
  }, [periodoSeleccionado, quickAddOpen, newMonthOpen]);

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

  if (loadingInit) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
        Cargando GastAr...
      </div>
    );
  }

  // Pantalla de primer ingreso (sin períodos)
  if (periodos.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] p-4">
        <div className="neon-border w-full max-w-md rounded-3xl bg-[#0d0d12] p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-purple-600/20 text-purple-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-zinc-100">GastAr</h1>
              <p className="text-xs text-zinc-400">Creá tu primer período para empezar</p>
            </div>
          </div>

          <form onSubmit={handleCreateFirstPeriodo} className="mt-6 space-y-4">
            <div>
              <label htmlFor="first-periodo" className="mb-1 block text-xs font-medium text-zinc-400">
                Período (YYYY-MM)
              </label>
              <input
                id="first-periodo"
                type="month"
                value={firstPeriodo}
                onChange={(e) => setFirstPeriodo(e.target.value)}
                required
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="first-saldo" className="mb-1 block text-xs font-medium text-zinc-400">
                Saldo inicial consolidado (ARS)
              </label>
              <input
                id="first-saldo"
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={firstSaldo}
                onChange={(e) => setFirstSaldo(formatMontoInput(e.target.value))}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="first-sueldo" className="mb-1 block text-xs font-medium text-zinc-400">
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
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creatingFirst}
              className="neon-glow w-full rounded-xl bg-purple-600 py-3 text-sm font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
            >
              {creatingFirst ? 'Creando período...' : 'Comenzar'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] pb-36 text-zinc-100 md:pb-10">
      {/* Top Bar Desktop + Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-6">
            <span className="text-lg font-bold tracking-tight text-zinc-100">
              Gast<span className="text-purple-400">Ar</span>
            </span>

            {/* Nav Desktop */}
            <nav className="hidden items-center gap-1 md:flex">
              <button
                type="button"
                onClick={() => setTab('dashboard')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'dashboard'
                    ? 'bg-purple-500/15 text-purple-300'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => setTab('pendientes')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'pendientes'
                    ? 'bg-purple-500/15 text-purple-300'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <Clock className="h-4 w-4" />
                Pendientes
                {allPendientes.length > 0 && (
                  <span className="rounded-full bg-purple-600/30 px-1.5 py-0.5 text-[11px] font-semibold text-purple-200">
                    {allPendientes.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('config')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  tab === 'config'
                    ? 'bg-purple-500/15 text-purple-300'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <Settings className="h-4 w-4" />
                Config
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {userEmail && (
              <span className="hidden text-xs text-zinc-500 lg:inline">{userEmail}</span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingGasto(null);
                setQuickAddOpen(true);
              }}
              className="neon-glow hidden items-center gap-2 rounded-xl bg-purple-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-purple-500 md:inline-flex"
            >
              <Plus className="h-4 w-4" />
              Nuevo gasto
              <kbd className="rounded bg-purple-900/70 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                N
              </kbd>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-5">
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
            {error}
          </div>
        )}

        {tab === 'dashboard' && dashData && (
          <Dashboard
            periodos={periodos}
            periodoSeleccionado={periodoSeleccionado}
            onSelectPeriodo={setPeriodoSeleccionado}
            onOpenNewMonth={() => setNewMonthOpen(true)}
            dashboard={dashData.dashboard}
            saldosReales={dashData.saldosReales}
            formasPago={dashData.formasPago}
            onEditGasto={(g) => {
              setEditingGasto(g);
              setQuickAddOpen(true);
            }}
            onRefresh={refreshCurrent}
          />
        )}

        {tab === 'pendientes' && dashData && (
          <Pendientes
            periodo={periodoSeleccionado}
            pendientes={allPendientes}
            tarjetas={dashData.tarjetas}
            formasPago={dashData.formasPago}
            onEditGasto={(g) => {
              setEditingGasto(g);
              setQuickAddOpen(true);
            }}
            onRefresh={refreshCurrent}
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

      {/* Botón flotante + en móvil (oculto en Config para no tapar acciones de formularios) */}
      {tab !== 'config' && (
        <button
          type="button"
          onClick={() => {
            setEditingGasto(null);
            setQuickAddOpen(true);
          }}
          aria-label="Nuevo gasto"
          className="neon-glow fixed right-4 bottom-20 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-purple-600 text-white transition active:scale-95 md:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Barra de navegación inferior fija en móvil */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/90 bg-[#09090b]/95 backdrop-blur-md md:hidden">
        <div className="grid grid-cols-3">
          <button
            type="button"
            onClick={() => setTab('dashboard')}
            className={`flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${
              tab === 'dashboard' ? 'text-purple-400' : 'text-zinc-500'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setTab('pendientes')}
            className={`relative flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${
              tab === 'pendientes' ? 'text-purple-400' : 'text-zinc-500'
            }`}
          >
            <div className="relative">
              <Clock className="h-5 w-5" />
              {allPendientes.length > 0 && (
                <span className="absolute -top-1 -right-2.5 rounded-full bg-purple-600 px-1.5 text-[10px] font-bold text-white">
                  {allPendientes.length}
                </span>
              )}
            </div>
            Pendientes
          </button>
          <button
            type="button"
            onClick={() => setTab('config')}
            className={`flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${
              tab === 'config' ? 'text-purple-400' : 'text-zinc-500'
            }`}
          >
            <Settings className="h-5 w-5" />
            Config
          </button>
        </div>
      </nav>

      {/* Modales */}
      <QuickAddModal
        open={quickAddOpen}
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

      <NewMonthModal
        open={newMonthOpen}
        periodoActual={periodoSeleccionado}
        periodoActualCerrado={dashData?.periodo.cerrado ?? false}
        onClose={() => setNewMonthOpen(false)}
        onCreated={(nuevoPeriodo) => {
          void loadPeriodos(nuevoPeriodo);
        }}
      />
    </div>
  );
}
