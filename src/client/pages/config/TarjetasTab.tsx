import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { TarjetaInput } from '../../../domain/presupuesto';
import { client, readJsonOrThrow } from '../../api';
import { EditModal } from '../../components/EditModal';
import { ActiveInactiveList } from './ActiveInactiveList';

interface TarjetasTabProps {
  tarjetas: TarjetaInput[];
  onReload: () => Promise<void>;
  onRefreshDashboard: () => void;
  onError: (msg: string | null) => void;
  onNotice: (msg: string) => void;
  onAskDelete: (opts: {
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  }) => void;
}

export function TarjetasTab({
  tarjetas,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: TarjetasTabProps) {
  const [nombre, setNombre] = useState('');
  const [esTercero, setEsTercero] = useState(false);

  const [editing, setEditing] = useState<TarjetaInput | null>(null);
  const [eNombre, setENombre] = useState('');
  const [eEsTercero, setEEsTercero] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  async function createTarjeta(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) {
      onError('Ingresá un nombre para la tarjeta');
      return;
    }
    try {
      const res = await client.api.config.tarjetas.$post({
        json: { nombre: nombre.trim(), esTercero },
      });
      await readJsonOrThrow(res);
      setNombre('');
      setEsTercero(false);
      await onReload();
      onRefreshDashboard();
      onNotice('Tarjeta agregada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando tarjeta');
    }
  }

  async function updateTarjeta(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    if (!eNombre.trim()) {
      setEditError('Ingresá un nombre para la tarjeta');
      return;
    }
    try {
      const res = await client.api.config.tarjetas[':id'].$patch({
        param: { id: String(editing.id) },
        json: { nombre: eNombre.trim(), esTercero: eEsTercero },
      });
      await readJsonOrThrow(res);
      setEditing(null);
      setEditError(null);
      await onReload();
      onRefreshDashboard();
      onNotice('Tarjeta actualizada');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error guardando tarjeta');
    }
  }

  async function toggleActiva(t: TarjetaInput) {
    onError(null);
    setTogglingId(t.id);
    try {
      const nextActiva = !t.activa;
      const res = await client.api.config.tarjetas[':id'].$patch({
        param: { id: String(t.id) },
        json: { activa: nextActiva },
      });
      await readJsonOrThrow(res);
      await onReload();
      onRefreshDashboard();
      onNotice(nextActiva ? `"${t.nombre}" reactivada` : `"${t.nombre}" desactivada`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo actualizar la tarjeta');
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={createTarjeta}
        className="app-surface rounded-2xl border p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">Nueva tarjeta</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="tarj-create-nombre" className="mb-1 block text-xs text-zinc-400">
              Nombre de la tarjeta
            </label>
            <input
              id="tarj-create-nombre"
              type="text"
              placeholder="Ej. Visa Nacho, Amex Nacho, Visa Ary"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
            />
          </div>
          <label
            htmlFor="tarj-create-tercero"
            className="flex items-center gap-2 py-2 text-xs text-zinc-300"
          >
            <input
              id="tarj-create-tercero"
              type="checkbox"
              checked={esTercero}
              onChange={(e) => setEsTercero(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Es tarjeta de tercero
          </label>
          <button
            type="submit"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition"
          >
            <Plus className="h-4 w-4" />
            Agregar
          </button>
        </div>
      </form>

      <ActiveInactiveList
        items={tarjetas}
        isActive={(t) => t.activa}
        getKey={(t) => t.id}
        emptyAllLabel="Todavía no cargaste tarjetas."
        emptyActiveLabel="No hay tarjetas activas."
        inactiveHint="Ocultas al cargar gastos nuevos"
        renderRow={(t, active) => (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`text-sm font-semibold ${
                  active ? 'text-zinc-100' : 'text-zinc-300'
                }`}
              >
                {t.nombre}
              </span>
              {t.esTercero && (
                <span className="badge-accent rounded-full px-2 py-0.5 text-[11px] font-medium">
                  Tercero
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={togglingId === t.id}
                onClick={() => void toggleActiva(t)}
                aria-label={`${active ? 'Desactivar' : 'Reactivar'} ${t.nombre}`}
                className={`min-h-11 rounded-lg border px-3 py-1 text-xs font-medium transition disabled:opacity-50 sm:min-h-8 sm:px-2.5 ${
                  active
                    ? 'border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100'
                    : 'btn-accent-soft'
                }`}
              >
                {active ? 'Desactivar' : 'Reactivar'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditError(null);
                  setEditing(t);
                  setENombre(t.nombre);
                  setEEsTercero(t.esTercero);
                }}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
                title="Editar"
                aria-label={`Editar ${t.nombre}`}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskDelete({
                    title: 'Eliminar tarjeta',
                    description: `¿Seguro que querés eliminar "${t.nombre}"? Si ya tiene gastos históricos, se desactivará automáticamente para preservar el historial.`,
                    onConfirm: async () => {
                      const res = await client.api.config.tarjetas[':id'].$delete({
                        param: { id: String(t.id) },
                      });
                      const data = await readJsonOrThrow<{ softDeleted: boolean }>(res);
                      await onReload();
                      onRefreshDashboard();
                      onNotice(
                        data.softDeleted
                          ? 'Tarjeta desactivada (conserva historial)'
                          : 'Tarjeta eliminada',
                      );
                    },
                  })
                }
                className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
                title="Eliminar"
                aria-label={`Eliminar ${t.nombre}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      />

      <EditModal
        open={Boolean(editing)}
        title="Editar tarjeta"
        error={editError}
        onClose={() => {
          setEditError(null);
          setEditing(null);
        }}
      >
        <form onSubmit={updateTarjeta} className="space-y-4">
          <div>
            <label htmlFor="tarj-edit-nombre" className="mb-1 block text-xs text-zinc-400">
              Nombre de la tarjeta
            </label>
            <input
              id="tarj-edit-nombre"
              type="text"
              autoFocus
              value={eNombre}
              onChange={(e) => setENombre(e.target.value)}
              className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
            />
          </div>
          <label
            htmlFor="tarj-edit-tercero"
            className="flex items-center gap-2 text-xs text-zinc-300"
          >
            <input
              id="tarj-edit-tercero"
              type="checkbox"
              checked={eEsTercero}
              onChange={(e) => setEEsTercero(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Es tarjeta de tercero
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditError(null);
                setEditing(null);
              }}
              className="rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold transition"
            >
              Guardar cambios
            </button>
          </div>
        </form>
      </EditModal>
    </div>
  );
}
