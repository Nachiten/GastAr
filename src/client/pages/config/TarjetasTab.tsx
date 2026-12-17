import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { TarjetaInput } from '../../../domain/presupuesto';
import { client, readJsonOrThrow } from '../../api';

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
  const [editId, setEditId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [esTercero, setEsTercero] = useState(false);

  async function saveTarjeta(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) return;
    try {
      if (editId) {
        const res = await client.api.config.tarjetas[':id'].$patch({
          param: { id: String(editId) },
          json: { nombre: nombre.trim(), esTercero },
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.tarjetas.$post({
          json: { nombre: nombre.trim(), esTercero },
        });
        await readJsonOrThrow(res);
      }
      setEditId(null);
      setNombre('');
      setEsTercero(false);
      await onReload();
      onRefreshDashboard();
      onNotice('Tarjeta guardada');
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
        onSubmit={saveTarjeta}
        className={`rounded-2xl p-4 transition ${
          editId
            ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
            : 'border border-zinc-800/80 bg-[#0d0d12]'
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editId ? 'Editar tarjeta' : 'Nueva tarjeta'}
          </h2>
          {editId && (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs text-zinc-400">Nombre de la tarjeta</label>
            <input
              type="text"
              placeholder="Ej. Visa Nacho, Amex Nacho, Visa Ary"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 py-2 text-xs text-zinc-300">
            <input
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
            {editId ? 'Guardar' : 'Agregar'}
          </button>
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setNombre('');
                setEsTercero(false);
              }}
              className="rounded-xl border border-zinc-800 px-3 py-2 text-xs text-zinc-400"
            >
              Cancelar
            </button>
          )}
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
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 transition ${
                editId === t.id
                  ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border border-zinc-800/80 bg-[#0d0d12]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`text-sm font-semibold ${
                    t.activa ? 'text-zinc-100' : 'text-zinc-500 line-through'
                  }`}
                >
                  {t.nombre}
                </span>
                {editId === t.id && (
                  <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    Editando
                  </span>
                )}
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
                    setEditId(t.id);
                    setNombre(t.nombre);
                    setEsTercero(t.esTercero);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  title="Editar"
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
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
