import { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, Repeat, SlidersHorizontal, Sparkles, Tag, Wallet, Wrench, X } from 'lucide-react';
import type { TarjetaInput } from '../../domain/presupuesto';
import type { ReglaMaestroInput } from '../../domain/recurrencia';
import { client, readJsonOrThrow } from '../api';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { PeriodoRow } from './Dashboard';
import { TarjetasTab } from './config/TarjetasTab';
import { MaestroTab } from './config/MaestroTab';
import { SuscripcionesTab, type SuscripcionRow } from './config/SuscripcionesTab';
import { PeriodoExportTab } from './config/PeriodoExportTab';
import { CategoriasTab, type CategoriaRow } from './config/CategoriasTab';
import { FormasPagoTab, type FormaPagoRow } from './config/FormasPagoTab';
import { TemplatesTab, type TemplateRow } from './config/TemplatesTab';

interface ConfigProps {
  periodos: PeriodoRow[];
  periodoActual: PeriodoRow | null;
  onRefreshDashboard: () => void;
  onPeriodoDeleted: () => void;
}

type ConfigTab =
  | 'tarjetas'
  | 'categorias'
  | 'formasPago'
  | 'templates'
  | 'maestro'
  | 'suscripciones'
  | 'periodo';

export function Config({
  periodos,
  periodoActual,
  onRefreshDashboard,
  onPeriodoDeleted,
}: ConfigProps) {
  const [tab, setTab] = useState<ConfigTab>('maestro');
  const [loadingInit, setLoadingInit] = useState(true);
  const [tarjetas, setTarjetas] = useState<TarjetaInput[]>([]);
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [formasPago, setFormasPago] = useState<FormaPagoRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [maestro, setMaestro] = useState<ReglaMaestroInput[]>([]);
  const [suscripciones, setSuscripciones] = useState<SuscripcionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, cRes, fpRes, tplRes, mRes, sRes] = await Promise.all([
        client.api.config.tarjetas.$get(),
        client.api.config.categorias.$get(),
        client.api.config['formas-pago'].$get(),
        client.api.config.templates.$get(),
        client.api.config.maestro.$get(),
        client.api.config.suscripciones.$get(),
      ]);
      const [tJson, cJson, fpJson, tplJson, mJson, sJson] = await Promise.all([
        readJsonOrThrow<{ tarjetas: TarjetaInput[] }>(tRes),
        readJsonOrThrow<{ categorias: CategoriaRow[] }>(cRes),
        readJsonOrThrow<{ formasPago: FormaPagoRow[] }>(fpRes),
        readJsonOrThrow<{ templates: TemplateRow[] }>(tplRes),
        readJsonOrThrow<{ maestro: ReglaMaestroInput[] }>(mRes),
        readJsonOrThrow<{ suscripciones: SuscripcionRow[] }>(sRes),
      ]);
      setTarjetas(tJson.tarjetas);
      setCategorias(cJson.categorias);
      setFormasPago(fpJson.formasPago);
      setTemplates(tplJson.templates);
      setMaestro(mJson.maestro);
      setSuscripciones(sJson.suscripciones);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando configuración');
    } finally {
      setLoadingInit(false);
    }
  }, []);

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  function flashNotice(msg: string) {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(msg);
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3500);
  }

  const tabs: Array<{ id: ConfigTab; label: string; icon: typeof CreditCard }> = [
    { id: 'maestro', label: 'Fijos y Servicios', icon: Wrench },
    { id: 'suscripciones', label: 'Suscripciones', icon: Repeat },
    { id: 'templates', label: 'Carga rápida', icon: Sparkles },
    { id: 'categorias', label: 'Categorías', icon: Tag },
    { id: 'formasPago', label: 'Formas de pago', icon: Wallet },
    { id: 'tarjetas', label: 'Tarjetas', icon: CreditCard },
    { id: 'periodo', label: 'Períodos y Export', icon: SlidersHorizontal },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-bold text-zinc-100">Configuración</h1>
        {periodoActual && (
          <span className="text-xs text-zinc-400 tabular-nums">
            Período activo: <strong className="text-zinc-200">{periodoActual.periodo}</strong>
            {periodoActual.cerrado && (
              <span className="ml-1.5 rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                Cerrado
              </span>
            )}
          </span>
        )}
      </div>

      {/* Navegación de 7 tabs con fade lateral de scroll en móvil y role="tablist" (F8) */}
      <div className="relative">
        <div
          role="tablist"
          aria-label="Secciones de configuración"
          className="flex gap-2 overflow-x-auto pb-1 pr-6 sm:flex-wrap sm:pr-0"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                }}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition sm:min-h-9 ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'app-surface text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--bg-canvas)] to-transparent sm:hidden"
        />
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
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <p
          role="status"
          aria-live="polite"
          className="border-accent bg-accent-soft text-accent rounded-xl border px-3.5 py-2 text-xs"
        >
          {notice}
        </p>
      )}

      {loadingInit ? (
        <div className="space-y-3" role="status" aria-label="Cargando configuración">
          <div className="app-surface h-28 animate-pulse rounded-2xl border" />
          <div className="app-surface h-16 animate-pulse rounded-2xl border" />
          <div className="app-surface h-16 animate-pulse rounded-2xl border" />
          <p className="sr-only">Cargando configuración...</p>
        </div>
      ) : (
        <>
          {tab === 'tarjetas' && (
        <TarjetasTab
          tarjetas={tarjetas}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

      {tab === 'categorias' && (
        <CategoriasTab
          categorias={categorias}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

      {tab === 'formasPago' && (
        <FormasPagoTab
          formasPago={formasPago}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

      {tab === 'templates' && (
        <TemplatesTab
          templates={templates}
          categorias={categorias}
          formasPago={formasPago}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

      {tab === 'maestro' && (
        <MaestroTab
          maestro={maestro}
          categorias={categorias}
          periodoActual={periodoActual?.periodo ?? null}
          periodoCerrado={periodoActual?.cerrado ?? false}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

      {tab === 'suscripciones' && (
        <SuscripcionesTab
          suscripciones={suscripciones}
          onReload={loadAll}
          onRefreshDashboard={onRefreshDashboard}
          onError={setError}
          onNotice={flashNotice}
          onAskDelete={setConfirmDelete}
        />
      )}

          {tab === 'periodo' && (
            <PeriodoExportTab
              periodos={periodos}
              periodoActual={periodoActual}
              onRefreshDashboard={onRefreshDashboard}
              onPeriodoDeleted={onPeriodoDeleted}
              onError={setError}
              onNotice={flashNotice}
              onAskDelete={setConfirmDelete}
            />
          )}
        </>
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
