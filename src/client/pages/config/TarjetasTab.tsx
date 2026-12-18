import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { TarjetaInput } from '../../../domain/presupuesto';
import { client, readJsonOrThrow } from '../../api';
import { EditModal } from '../../components/EditModal';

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

  async function createTarjeta(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) return;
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
    if (!editing || !eNombre.trim()) return;
    onError(null);
    try {
      const res = await client.api.config.tarjetas[':id'].$patch({
        param: { id: String(editing.id) },
        json: { nombre: eNombre.trim(), esTercero: eEsTercero },
      });
      await readJsonOrThrow(res);
      setEditing(null);
      await onReload();
      onRefreshDashboard();
      onNotice('Tarjeta actualizada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando tarjeta');
    }
  }

  async function toggleActiva(t: TarjetaInput) {
    onError(null);
    try {
      const res = await client.api.config.tarjetas[':id'].$patch({
        param: { id: String(t.id) },
        json: { activa: !t.activa },
      });
      await readJsonOrThrow(res);
      await onReload();
      onRefreshDashboard();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo actualizar la tarjeta');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={createTarjeta}
        className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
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
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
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
              className="h-4 w-4 accent-purple-500"
            />
            Es tarjeta de tercero
          </label>
          <button
            type="submit"
            className="neon-glow inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
          >
            <Plus className="h-4 w-4" />
            Agregar
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {tarjetas.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Todavía no cargaste tarjetas.
          </p>
        ) : (
          tarjetas.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`text-sm font-semibold ${
                    t.activa ? 'text-zinc-100' : 'text-zinc-500 line-through'
                  }`}
                >
                  {t.nombre}
                </span>
                {t.esTercero && (
                  <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] text-purple-300">
                    Tercero
                  </span>
                )}
                {!t.activa && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                    Inactiva
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleActiva(t)}
                  className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                >
                  {t.activa ? 'Desactivar' : 'Activar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(t);
                    setENombre(t.nombre);
                    setEEsTercero(t.esTercero);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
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
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                  title="Eliminar"
                  aria-label={`Eliminar ${t.nombre}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <EditModal open={Boolean(editing)} title="Editar tarjeta" onClose={() => setEditing(null)}>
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
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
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
              className="h-4 w-4 accent-purple-500"
            />
            Es tarjeta de tercero
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="neon-glow rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
            >
              Guardar cambios
            </button>
          </div>
        </form>
      </EditModal>
    </div>
  );
}
