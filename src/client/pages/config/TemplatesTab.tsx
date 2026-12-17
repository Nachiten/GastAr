import { useState } from 'react';
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { TipoGasto } from '../../../db/schema';
import { client, readJsonOrThrow } from '../../api';
import { FORMAS_PAGO_SUGERIDAS } from '../../format';
import type { CategoriaRow } from './CategoriasTab';

export interface TemplateRow {
  id: number;
  label: string;
  descripcion: string;
  categoria: string;
  formaPago: string;
  tipo: TipoGasto;
  esNegativo: boolean;
}

interface TemplatesTabProps {
  templates: TemplateRow[];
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

const TIPOS: Array<{ value: TipoGasto; label: string }> = [
  { value: 'variable', label: 'Variable' },
  { value: 'fijo', label: 'Fijo' },
  { value: 'unico', label: 'Único' },
  { value: 'servicio', label: 'Servicio' },
  { value: 'tarjeta', label: 'Tarjeta ARS' },
  { value: 'tarjeta_usd', label: 'Tarjeta USD' },
];

export function TemplatesTab({
  templates,
  categorias,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: TemplatesTabProps) {
  const [editId, setEditId] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState('');
  const [formaPago, setFormaPago] = useState('MP');
  const [tipo, setTipo] = useState<TipoGasto>('variable');
  const [esNegativo, setEsNegativo] = useState(false);

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!label.trim() || !descripcion.trim()) {
      onError('Completá el nombre del chip y la descripción');
      return;
    }
    const payload = {
      label: label.trim(),
      descripcion: descripcion.trim(),
      categoria: categoria.trim(),
      formaPago: formaPago.trim() || 'MP',
      tipo,
      esNegativo,
    };
    try {
      if (editId) {
        const res = await client.api.config.templates[':id'].$patch({
          param: { id: String(editId) },
          json: payload,
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.templates.$post({ json: payload });
        await readJsonOrThrow(res);
      }
      setEditId(null);
      setLabel('');
      setDescripcion('');
      setCategoria('');
      setFormaPago('MP');
      setTipo('variable');
      setEsNegativo(false);
      await onReload();
      onRefreshDashboard();
      onNotice('Template guardado');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando template');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={saveTemplate}
        className={`space-y-3 rounded-2xl p-4 transition ${
          editId
            ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
            : 'border border-zinc-800/80 bg-[#0d0d12]'
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editId ? 'Editar template de carga rápida' : 'Nuevo template de carga rápida'}
          </h2>
          {editId && (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Nombre del chip</label>
            <input
              type="text"
              placeholder="Ej. Rend MP, Super, Verduleria"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (!editId && !descripcion) setDescripcion(e.target.value);
              }}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Descripción precargada</label>
            <input
              type="text"
              placeholder="Ej. Rendimientos MP"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Categoría</label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="">Sin categoría</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.nombre}>
                  {c.nombre}
                </option>
              ))}
              {categoria && !categorias.some((c) => c.nombre === categoria) && (
                <option value={categoria}>{categoria}</option>
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Tipo</label>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoGasto)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              {TIPOS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Forma de pago</label>
            <input
              type="text"
              list="template-formas-pago"
              value={formaPago}
              onChange={(e) => setFormaPago(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
            <datalist id="template-formas-pago">
              {FORMAS_PAGO_SUGERIDAS.map((fp) => (
                <option key={fp} value={fp} />
              ))}
            </datalist>
          </div>
          <label className="flex items-end gap-2 pb-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={esNegativo}
              onChange={(e) => setEsNegativo(e.target.checked)}
              className="h-4 w-4 accent-purple-500"
            />
            Monto negativo (rendimiento / reintegro)
          </label>
        </div>

        <div className="flex justify-end gap-2">
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setLabel('');
                setDescripcion('');
                setCategoria('');
                setFormaPago('MP');
                setTipo('variable');
                setEsNegativo(false);
              }}
              className="rounded-xl border border-zinc-800 px-3 py-2 text-xs text-zinc-400"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            className="neon-glow inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
          >
            <Plus className="h-4 w-4" />
            {editId ? 'Guardar cambios' : 'Agregar template'}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {templates.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Sin templates de carga rápida.
          </p>
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 transition ${
                editId === t.id
                  ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border border-zinc-800/80 bg-[#0d0d12]'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-xs font-medium text-purple-300">
                    <Sparkles className="h-3 w-3" />
                    {t.label}
                  </span>
                  <span className="text-sm font-medium text-zinc-200">{t.descripcion}</span>
                  {editId === t.id && (
                    <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                      Editando
                    </span>
                  )}
                  {t.esNegativo && (
                    <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-purple-300">
                      negativo (-)
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {t.tipo} · {t.formaPago}
                  {t.categoria ? ` · ${t.categoria}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditId(t.id);
                    setLabel(t.label);
                    setDescripcion(t.descripcion);
                    setCategoria(t.categoria);
                    setFormaPago(t.formaPago);
                    setTipo(t.tipo);
                    setEsNegativo(t.esNegativo);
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
                      title: 'Eliminar template',
                      description: `¿Seguro que querés eliminar el chip "${t.label}" de carga rápida?`,
                      onConfirm: async () => {
                        const res = await client.api.config.templates[':id'].$delete({
                          param: { id: String(t.id) },
                        });
                        await readJsonOrThrow(res);
                        await onReload();
                        onRefreshDashboard();
                        onNotice('Template eliminado');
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
