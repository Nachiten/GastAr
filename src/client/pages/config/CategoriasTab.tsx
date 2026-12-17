import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { client, readJsonOrThrow } from '../../api';

export interface CategoriaRow {
  id: number;
  nombre: string;
}

interface CategoriasTabProps {
  categorias: CategoriaRow[];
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

export function CategoriasTab({
  categorias,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: CategoriasTabProps) {
  const [editId, setEditId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');

  async function saveCategoria(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) return;
    try {
      if (editId) {
        const res = await client.api.config.categorias[':id'].$patch({
          param: { id: String(editId) },
          json: { nombre: nombre.trim() },
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.categorias.$post({
          json: { nombre: nombre.trim() },
        });
        await readJsonOrThrow(res);
      }
      setEditId(null);
      setNombre('');
      await onReload();
      onRefreshDashboard();
      onNotice('Categoría guardada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando categoría');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={saveCategoria}
        className={`rounded-2xl p-4 transition ${
          editId
            ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
            : 'border border-zinc-800/80 bg-[#0d0d12]'
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editId ? 'Editar categoría' : 'Nueva categoría'}
          </h2>
          {editId && (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs text-zinc-400">Nombre de la categoría</label>
            <input
              type="text"
              placeholder="Ej. Super, Salidas, Hogar, Transporte..."
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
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
              }}
              className="rounded-xl border border-zinc-800 px-3 py-2 text-xs text-zinc-400"
            >
              Cancelar
            </button>
          )}
        </div>
      </form>

      <div className="space-y-2">
        {categorias.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Todavía no cargaste categorías.
          </p>
        ) : (
          categorias.map((cat) => (
            <div
              key={cat.id}
              className={`flex items-center justify-between gap-2 rounded-2xl px-4 py-3 transition ${
                editId === cat.id
                  ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border border-zinc-800/80 bg-[#0d0d12]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-100">{cat.nombre}</span>
                {editId === cat.id && (
                  <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    Editando
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditId(cat.id);
                    setNombre(cat.nombre);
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
                      title: 'Eliminar categoría',
                      description: `¿Seguro que querés eliminar "${cat.nombre}"? Los gastos existentes mantendrán su etiqueta actual.`,
                      onConfirm: async () => {
                        const res = await client.api.config.categorias[':id'].$delete({
                          param: { id: String(cat.id) },
                        });
                        await readJsonOrThrow(res);
                        await onReload();
                        onRefreshDashboard();
                        onNotice('Categoría eliminada');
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
