import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { client, readJsonOrThrow } from '../../api';
import { EditModal } from '../../components/EditModal';

export interface FormaPagoRow {
  id: number;
  nombre: string;
}

interface FormasPagoTabProps {
  formasPago: FormaPagoRow[];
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

export function FormasPagoTab({
  formasPago,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: FormasPagoTabProps) {
  const [nombre, setNombre] = useState('');
  const [editing, setEditing] = useState<FormaPagoRow | null>(null);
  const [eNombre, setENombre] = useState('');

  async function createFormaPago(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!nombre.trim()) return;
    try {
      const res = await client.api.config['formas-pago'].$post({
        json: { nombre: nombre.trim() },
      });
      await readJsonOrThrow(res);
      setNombre('');
      await onReload();
      onRefreshDashboard();
      onNotice('Forma de pago agregada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando forma de pago');
    }
  }

  async function updateFormaPago(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !eNombre.trim()) return;
    onError(null);
    try {
      const res = await client.api.config['formas-pago'][':id'].$patch({
        param: { id: String(editing.id) },
        json: { nombre: eNombre.trim() },
      });
      await readJsonOrThrow(res);
      setEditing(null);
      await onReload();
      onRefreshDashboard();
      onNotice('Forma de pago actualizada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando forma de pago');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={createFormaPago}
        className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">Nueva forma de pago / cuenta</h2>
        <p className="mt-0.5 text-xs text-zinc-500">
          Se usa en gastos, templates de carga rápida y conciliación de saldos.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs text-zinc-400">Nombre</label>
            <input
              type="text"
              placeholder="Ej. Efectivo, Santander, MP, PP..."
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
        {formasPago.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Todavía no cargaste formas de pago.
          </p>
        ) : (
          formasPago.map((fp) => (
            <div
              key={fp.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
            >
              <span className="text-sm font-semibold text-zinc-100">{fp.nombre}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(fp);
                    setENombre(fp.nombre);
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
                      title: 'Eliminar forma de pago',
                      description: `¿Seguro que querés eliminar "${fp.nombre}"? Los gastos y saldos existentes mantendrán su etiqueta actual.`,
                      onConfirm: async () => {
                        const res = await client.api.config['formas-pago'][':id'].$delete({
                          param: { id: String(fp.id) },
                        });
                        await readJsonOrThrow(res);
                        await onReload();
                        onRefreshDashboard();
                        onNotice('Forma de pago eliminada');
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

      <EditModal open={Boolean(editing)} title="Editar forma de pago" onClose={() => setEditing(null)}>
        <form onSubmit={updateFormaPago} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Nombre</label>
            <input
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
