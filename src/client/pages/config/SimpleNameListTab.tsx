import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { EditModal } from '../../components/EditModal';

export interface SimpleNameRow {
  id: number;
  nombre: string;
}

interface SimpleNameListTabProps {
  idPrefix: string;
  items: SimpleNameRow[];
  heading: string;
  subtitle?: string;
  fieldLabel: string;
  placeholder: string;
  emptyText: string;
  editTitle: string;
  deleteTitle: string;
  deleteDescription: (nombre: string) => string;
  onCreate: (nombre: string) => Promise<void>;
  onUpdate: (id: number, nombre: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  createdNotice: string;
  updatedNotice: string;
  deletedNotice: string;
  errorFallback: string;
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

export function SimpleNameListTab({
  idPrefix,
  items,
  heading,
  subtitle,
  fieldLabel,
  placeholder,
  emptyText,
  editTitle,
  deleteTitle,
  deleteDescription,
  onCreate,
  onUpdate,
  onDelete,
  createdNotice,
  updatedNotice,
  deletedNotice,
  errorFallback,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: SimpleNameListTabProps) {
  const [nombre, setNombre] = useState('');
  const [editing, setEditing] = useState<SimpleNameRow | null>(null);
  const [eNombre, setENombre] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) return;
    try {
      await onCreate(nombre.trim());
      setNombre('');
      await onReload();
      onRefreshDashboard();
      onNotice(createdNotice);
    } catch (err) {
      onError(err instanceof Error ? err.message : errorFallback);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !eNombre.trim()) return;
    onError(null);
    try {
      await onUpdate(editing.id, eNombre.trim());
      setEditing(null);
      await onReload();
      onRefreshDashboard();
      onNotice(updatedNotice);
    } catch (err) {
      onError(err instanceof Error ? err.message : errorFallback);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">{heading}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor={`${idPrefix}-create`} className="mb-1 block text-xs text-zinc-400">
              {fieldLabel}
            </label>
            <input
              id={`${idPrefix}-create`}
              type="text"
              placeholder={placeholder}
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
            Agregar
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            {emptyText}
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
            >
              <span className="text-sm font-semibold text-zinc-100">{item.nombre}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(item);
                    setENombre(item.nombre);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  title="Editar"
                  aria-label={`Editar ${item.nombre}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskDelete({
                      title: deleteTitle,
                      description: deleteDescription(item.nombre),
                      onConfirm: async () => {
                        await onDelete(item.id);
                        await onReload();
                        onRefreshDashboard();
                        onNotice(deletedNotice);
                      },
                    })
                  }
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                  title="Eliminar"
                  aria-label={`Eliminar ${item.nombre}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <EditModal open={Boolean(editing)} title={editTitle} onClose={() => setEditing(null)}>
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label htmlFor={`${idPrefix}-edit`} className="mb-1 block text-xs text-zinc-400">
              {fieldLabel}
            </label>
            <input
              id={`${idPrefix}-edit`}
              type="text"
              autoFocus
              value={eNombre}
              onChange={(e) => setENombre(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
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
