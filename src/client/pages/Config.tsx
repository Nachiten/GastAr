import { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, Repeat, SlidersHorizontal, Sparkles, Tag, Wallet, Wrench } from 'lucide-react';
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
      <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
              }}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? 'border-purple-500/60 bg-purple-500/15 text-purple-200'
                  : 'border-zinc-800 bg-[#0d0d12] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-3.5 py-2 text-xs text-purple-300">
          {notice}
        </p>
      )}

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
