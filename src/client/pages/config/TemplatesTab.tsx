import { useState } from 'react';
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { TipoGasto } from '../../../db/schema';
import { client, readJsonOrThrow } from '../../api';
import { formatTipoGasto, TIPO_GASTO_LABEL } from '../../format';
import { EditModal } from '../../components/EditModal';
import type { CategoriaRow } from './CategoriasTab';
import type { FormaPagoRow } from './FormasPagoTab';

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

const TIPOS = Object.entries(TIPO_GASTO_LABEL) as Array<[TipoGasto, string]>;

interface TemplateFormState {
  label: string;
  descripcion: string;
  categoria: string;
  formaPago: string;
  tipo: TipoGasto;
  esNegativo: boolean;
}

const EMPTY_TEMPLATE: TemplateFormState = {
  label: '',
  descripcion: '',
  categoria: '',
  formaPago: 'MP',
  tipo: 'variable',
  esNegativo: false,
};

function TemplateFields({
  idPrefix,
  form,
  setForm,
  categorias,
  formasPago,
  autoFillDesc = false,
}: {
  idPrefix: string;
  form: TemplateFormState;
  setForm: React.Dispatch<React.SetStateAction<TemplateFormState>>;
  categorias: CategoriaRow[];
  formasPago: FormaPagoRow[];
  autoFillDesc?: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idPrefix}-label`} className="mb-1 block text-xs text-zinc-400">
            Nombre del chip
          </label>
          <input
            id={`${idPrefix}-label`}
            type="text"
            placeholder="Ej. Rend MP, Super, Verduleria"
            value={form.label}
            onChange={(e) => {
              const val = e.target.value;
              setForm((f) => ({
                ...f,
                label: val,
                descripcion: autoFillDesc && !f.descripcion ? val : f.descripcion,
              }));
            }}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-desc`} className="mb-1 block text-xs text-zinc-400">
            Descripción precargada
          </label>
          <input
            id={`${idPrefix}-desc`}
            type="text"
            placeholder="Ej. Rendimientos MP"
            value={form.descripcion}
            onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-cat`} className="mb-1 block text-xs text-zinc-400">
            Categoría
          </label>
          <select
            id={`${idPrefix}-cat`}
            value={form.categoria}
            onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            <option value="">Sin categoría</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.nombre}>
                {c.nombre}
              </option>
            ))}
            {form.categoria && !categorias.some((c) => c.nombre === form.categoria) && (
              <option value={form.categoria}>{form.categoria}</option>
            )}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idPrefix}-tipo`} className="mb-1 block text-xs text-zinc-400">
            Tipo
          </label>
          <select
            id={`${idPrefix}-tipo`}
            value={form.tipo}
            onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value as TipoGasto }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            {TIPOS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-fp`} className="mb-1 block text-xs text-zinc-400">
            Forma de pago
          </label>
          <select
            id={`${idPrefix}-fp`}
            value={form.formaPago}
            onChange={(e) => setForm((f) => ({ ...f, formaPago: e.target.value }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            {formasPago.map((fp) => (
              <option key={fp.id} value={fp.nombre}>
                {fp.nombre}
              </option>
            ))}
            {form.formaPago && !formasPago.some((fp) => fp.nombre === form.formaPago) && (
              <option value={form.formaPago}>{form.formaPago}</option>
            )}
          </select>
        </div>
        <label
          htmlFor={`${idPrefix}-neg`}
          className="flex items-end gap-2 pb-2 text-xs text-zinc-300"
        >
          <input
            id={`${idPrefix}-neg`}
            type="checkbox"
            checked={form.esNegativo}
            onChange={(e) => setForm((f) => ({ ...f, esNegativo: e.target.checked }))}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Monto negativo (rendimiento / reintegro)
        </label>
      </div>
    </>
  );
}

export function TemplatesTab({
  templates,
  categorias,
  formasPago,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: TemplatesTabProps) {
  const [createForm, setCreateForm] = useState<TemplateFormState>(EMPTY_TEMPLATE);
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const [editForm, setEditForm] = useState<TemplateFormState>(EMPTY_TEMPLATE);
  const [editError, setEditError] = useState<string | null>(null);

  async function createTemplate(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    if (!createForm.label.trim() || !createForm.descripcion.trim()) {
      onError('Completá el nombre del chip y la descripción');
      return;
    }
    try {
      const res = await client.api.config.templates.$post({
        json: {
          label: createForm.label.trim(),
          descripcion: createForm.descripcion.trim(),
          categoria: createForm.categoria.trim(),
          formaPago: createForm.formaPago.trim() || 'MP',
          tipo: createForm.tipo,
          esNegativo: createForm.esNegativo,
        },
      });
      await readJsonOrThrow(res);
      setCreateForm(EMPTY_TEMPLATE);
      await onReload();
      onRefreshDashboard();
      onNotice('Template agregado');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando template');
    }
  }

  async function updateTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    if (!editForm.label.trim() || !editForm.descripcion.trim()) {
      setEditError('Completá el nombre del chip y la descripción');
      return;
    }
    try {
      const res = await client.api.config.templates[':id'].$patch({
        param: { id: String(editing.id) },
        json: {
          label: editForm.label.trim(),
          descripcion: editForm.descripcion.trim(),
          categoria: editForm.categoria.trim(),
          formaPago: editForm.formaPago.trim() || 'MP',
          tipo: editForm.tipo,
          esNegativo: editForm.esNegativo,
        },
      });
      await readJsonOrThrow(res);
      setEditing(null);
      setEditError(null);
      await onReload();
      onRefreshDashboard();
      onNotice('Template actualizado');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error guardando template');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={createTemplate}
        className="app-surface space-y-3 rounded-2xl border p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">Nuevo template de carga rápida</h2>
        <TemplateFields
          idPrefix="tpl-create"
          form={createForm}
          setForm={setCreateForm}
          categorias={categorias}
          formasPago={formasPago}
          autoFillDesc
        />
        <div className="flex justify-end">
          <button
            type="submit"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition"
          >
            <Plus className="h-4 w-4" />
            Agregar template
          </button>
        </div>
      </form>

      <div className="app-surface divide-y divide-zinc-800/70 rounded-2xl border">
        {templates.length === 0 ? (
          <p className="p-6 text-center text-xs text-zinc-400">
            Sin templates de carga rápida.
          </p>
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="border-accent bg-accent-soft text-accent inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium">
                    <Sparkles className="h-3 w-3" />
                    {t.label}
                  </span>
                  <span className="text-sm font-medium text-zinc-200">{t.descripcion}</span>
                  {t.esNegativo && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      negativo (-)
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {formatTipoGasto(t.tipo)} · {t.formaPago}
                  {t.categoria ? ` · ${t.categoria}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditError(null);
                    setEditing(t);
                    setEditForm({
                      label: t.label,
                      descripcion: t.descripcion,
                      categoria: t.categoria,
                      formaPago: t.formaPago,
                      tipo: t.tipo,
                      esNegativo: t.esNegativo,
                    });
                  }}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
                  title="Editar"
                  aria-label={`Editar ${t.label}`}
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
                  className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
                  title="Eliminar"
                  aria-label={`Eliminar ${t.label}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <EditModal
        open={Boolean(editing)}
        title="Editar template de carga rápida"
        error={editError}
        onClose={() => {
          setEditError(null);
          setEditing(null);
        }}
      >
        <form onSubmit={updateTemplate} className="space-y-4">
          <TemplateFields
            idPrefix="tpl-edit"
            form={editForm}
            setForm={setEditForm}
            categorias={categorias}
            formasPago={formasPago}
          />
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
