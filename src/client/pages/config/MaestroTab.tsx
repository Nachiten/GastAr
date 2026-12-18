import { useEffect, useState } from 'react';
import { Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { FrecuenciaMaestro, TipoMaestro } from '../../../db/schema';
import type { GastoPendienteGenerado, ReglaMaestroInput } from '../../../domain/recurrencia';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  DIAS_SEMANA_ES,
  formatArs,
  formatFechaCorta,
  formatMontoInput,
  formatPeriodoLabel,
  formatTipoGasto,
  parseMontoACentavos,
} from '../../format';
import { EditModal } from '../../components/EditModal';
import type { CategoriaRow } from './CategoriasTab';

interface PreviewGenerar {
  totalCount: number;
  aGenerarCount: number;
  yaExistentesCount: number;
  pasadosCount: number;
  items: GastoPendienteGenerado[];
}

interface MaestroTabProps {
  maestro: ReglaMaestroInput[];
  categorias: CategoriaRow[];
  periodoActual: string | null;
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

interface MaestroFormState {
  nombre: string;
  monto: string;
  categoria: string;
  tipo: TipoMaestro;
  frecuencia: FrecuenciaMaestro;
  diaSemana: string;
  diaMes: string;
  cantidad: string;
}

const EMPTY_FORM: MaestroFormState = {
  nombre: '',
  monto: '',
  categoria: '',
  tipo: 'fijo',
  frecuencia: 'mensual',
  diaSemana: '5',
  diaMes: '10',
  cantidad: '2',
};

function MaestroFields({
  idPrefix,
  form,
  setForm,
  categorias,
}: {
  idPrefix: string;
  form: MaestroFormState;
  setForm: React.Dispatch<React.SetStateAction<MaestroFormState>>;
  categorias: CategoriaRow[];
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idPrefix}-nombre`} className="mb-1 block text-xs text-zinc-400">
            Nombre
          </label>
          <input
            id={`${idPrefix}-nombre`}
            type="text"
            placeholder="Ej. Psico, Alquiler, Luz"
            value={form.nombre}
            onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
            className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-monto`} className="mb-1 block text-xs text-zinc-400">
            Monto base (ARS)
          </label>
          <input
            id={`${idPrefix}-monto`}
            type="text"
            inputMode="decimal"
            placeholder="Ej. 45.000"
            value={form.monto}
            onChange={(e) => setForm((f) => ({ ...f, monto: formatMontoInput(e.target.value) }))}
            className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-categoria`} className="mb-1 block text-xs text-zinc-400">
            Categoría (opcional)
          </label>
          <select
            id={`${idPrefix}-categoria`}
            value={form.categoria}
            onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
            className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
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
            onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value as TipoMaestro }))}
            className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
          >
            <option value="fijo">Fijo (monto exacto)</option>
            <option value="servicio">Servicio (estimado mes ant.)</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-frecuencia`} className="mb-1 block text-xs text-zinc-400">
            Frecuencia
          </label>
          <select
            id={`${idPrefix}-frecuencia`}
            value={form.frecuencia}
            onChange={(e) =>
              setForm((f) => ({ ...f, frecuencia: e.target.value as FrecuenciaMaestro }))
            }
            className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
          >
            <option value="mensual">Mensual (día del mes)</option>
            <option value="semanal">Semanal (día de semana)</option>
            <option value="cantidad_fija">Cantidad fija por mes</option>
          </select>
        </div>

        {form.frecuencia === 'semanal' && (
          <div>
            <label htmlFor={`${idPrefix}-dia-semana`} className="mb-1 block text-xs text-zinc-400">
              Día de la semana
            </label>
            <select
              id={`${idPrefix}-dia-semana`}
              value={form.diaSemana}
              onChange={(e) => setForm((f) => ({ ...f, diaSemana: e.target.value }))}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              {DIAS_SEMANA_ES.map((d, idx) => (
                <option key={d} value={idx}>
                  Todos los {d}
                </option>
              ))}
            </select>
          </div>
        )}

        {form.frecuencia === 'mensual' && (
          <div>
            <label htmlFor={`${idPrefix}-dia-mes`} className="mb-1 block text-xs text-zinc-400">
              Día del mes (1–31)
            </label>
            <input
              id={`${idPrefix}-dia-mes`}
              type="number"
              min={1}
              max={31}
              value={form.diaMes}
              onChange={(e) => setForm((f) => ({ ...f, diaMes: e.target.value }))}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
        )}

        {form.frecuencia === 'cantidad_fija' && (
          <div>
            <label htmlFor={`${idPrefix}-cantidad`} className="mb-1 block text-xs text-zinc-400">
              Veces por mes
            </label>
            <input
              id={`${idPrefix}-cantidad`}
              type="number"
              min={1}
              max={31}
              value={form.cantidad}
              onChange={(e) => setForm((f) => ({ ...f, cantidad: e.target.value }))}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
        )}
      </div>
    </>
  );
}

function buildPayload(form: MaestroFormState) {
  const montoCentavos = parseMontoACentavos(form.monto);
  if (!form.nombre.trim() || montoCentavos === null) return null;
  return {
    nombre: form.nombre.trim(),
    montoCentavos,
    categoria: form.categoria.trim(),
    tipo: form.tipo,
    frecuencia: form.frecuencia,
    diaSemana: form.frecuencia === 'semanal' ? Number(form.diaSemana) : null,
    diaMes: form.frecuencia === 'mensual' ? Number(form.diaMes) : null,
    cantidadMensual: form.frecuencia === 'cantidad_fija' ? Number(form.cantidad) : null,
  };
}

export function MaestroTab({
  maestro,
  categorias,
  periodoActual,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: MaestroTabProps) {
  const [generating, setGenerating] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewGenerar | null>(null);
  const [createForm, setCreateForm] = useState<MaestroFormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<ReglaMaestroInput | null>(null);
  const [editForm, setEditForm] = useState<MaestroFormState>(EMPTY_FORM);

  useEffect(() => {
    if (!previewOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !generating && !previewLoading) setPreviewOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen, generating, previewLoading]);

  async function createMaestro(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    const payload = buildPayload(createForm);
    if (!payload) {
      onError('Completá nombre y monto válido');
      return;
    }
    try {
      const res = await client.api.config.maestro.$post({ json: payload });
      await readJsonOrThrow(res);
      setCreateForm(EMPTY_FORM);
      await onReload();
      onNotice('Plantilla agregada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando plantilla');
    }
  }

  async function updateMaestro(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    onError(null);
    const payload = buildPayload(editForm);
    if (!payload) {
      onError('Completá nombre y monto válido');
      return;
    }
    try {
      const res = await client.api.config.maestro[':id'].$patch({
        param: { id: String(editing.id) },
        json: payload,
      });
      await readJsonOrThrow(res);
      setEditing(null);
      await onReload();
      onNotice('Plantilla actualizada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando plantilla');
    }
  }

  async function toggleActivo(m: ReglaMaestroInput) {
    onError(null);
    try {
      const res = await client.api.config.maestro[':id'].$patch({
        param: { id: String(m.id) },
        json: { activo: !m.activo },
      });
      await readJsonOrThrow(res);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo actualizar la plantilla');
    }
  }

  async function abrirPreviewGenerar() {
    if (!periodoActual) return;
    onError(null);
    setPreviewData(null);
    setPreviewOpen(true);
    setPreviewLoading(true);
    try {
      const res = await client.api.periodos[':periodo']['preview-generar-pendientes'].$get({
        param: { periodo: periodoActual },
      });
      const data = await readJsonOrThrow<PreviewGenerar>(res);
      setPreviewData(data);
    } catch (err) {
      setPreviewOpen(false);
      onError(err instanceof Error ? err.message : 'No se pudo calcular la vista previa');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function confirmarGenerarEnPeriodoActual() {
    if (!periodoActual) return;
    onError(null);
    setGenerating(true);
    try {
      const res = await client.api.periodos[':periodo']['generar-pendientes'].$post({
        param: { periodo: periodoActual },
      });
      const data = await readJsonOrThrow<{ generadosCount: number; omitidasCount: number }>(res);
      setPreviewOpen(false);
      onRefreshDashboard();
      if (data.generadosCount === 0) {
        onNotice(
          `Todas las reglas activas ya estaban generadas en ${formatPeriodoLabel(periodoActual)}`,
        );
      } else {
        onNotice(
          `Se generaron ${data.generadosCount} pendientes en ${formatPeriodoLabel(periodoActual)}`,
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudieron generar los pendientes');
    } finally {
      setGenerating(false);
    }
  }

  const hayActivas = maestro.some((m) => m.activo);

  return (
    <div className="space-y-4">
      <form
        onSubmit={createMaestro}
        className="space-y-3 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">Nueva regla de Fijo o Servicio</h2>
        <MaestroFields
          idPrefix="maestro-create"
          form={createForm}
          setForm={setCreateForm}
          categorias={categorias}
        />
        <div className="flex justify-end">
          <button
            type="submit"
            className="neon-glow inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
          >
            <Plus className="h-4 w-4" />
            Agregar plantilla
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {maestro.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Sin plantillas en el maestro.
          </p>
        ) : (
          maestro.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      m.activo ? 'text-zinc-100' : 'text-zinc-500 line-through'
                    }`}
                  >
                    {m.nombre}
                  </span>
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {formatTipoGasto(m.tipo)}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  {formatArs(m.montoCentavos)} ·{' '}
                  {m.frecuencia === 'semanal'
                    ? `Semanal (${DIAS_SEMANA_ES[m.diaSemana ?? 0]})`
                    : m.frecuencia === 'mensual'
                      ? `Mensual (día ${m.diaMes})`
                      : `${m.cantidadMensual}× por mes`}
                  {m.categoria ? ` · ${m.categoria}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleActivo(m)}
                  className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                >
                  {m.activo ? 'Pausar' : 'Activar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(m);
                    setEditForm({
                      nombre: m.nombre,
                      monto: centavosAInput(m.montoCentavos),
                      categoria: m.categoria,
                      tipo: m.tipo,
                      frecuencia: m.frecuencia,
                      diaSemana: m.diaSemana !== null ? String(m.diaSemana) : '5',
                      diaMes: m.diaMes !== null ? String(m.diaMes) : '10',
                      cantidad: m.cantidadMensual !== null ? String(m.cantidadMensual) : '2',
                    });
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  title="Editar"
                  aria-label={`Editar ${m.nombre}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskDelete({
                      title: 'Eliminar plantilla',
                      description: `¿Seguro que querés eliminar "${m.nombre}" del maestro? Los gastos ya generados no se borrarán.`,
                      onConfirm: async () => {
                        const res = await client.api.config.maestro[':id'].$delete({
                          param: { id: String(m.id) },
                        });
                        await readJsonOrThrow(res);
                        await onReload();
                      },
                    })
                  }
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                  title="Eliminar"
                  aria-label={`Eliminar ${m.nombre}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {periodoActual && hayActivas && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => void abrirPreviewGenerar()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-600/40 bg-purple-600/10 px-3.5 py-2 text-xs font-semibold text-purple-200 transition hover:border-purple-600/65 hover:bg-purple-600/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generar pendientes en {formatPeriodoLabel(periodoActual)}
          </button>
        </div>
      )}

      {previewOpen && periodoActual && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !generating && !previewLoading) setPreviewOpen(false);
          }}
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-zinc-800 bg-[#0d0d12] p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-purple-400" />
                <h2 className="text-base font-semibold text-zinc-100">
                  Generar pendientes en {formatPeriodoLabel(periodoActual)}
                </h2>
              </div>
              <button
                type="button"
                disabled={generating}
                onClick={() => setPreviewOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewLoading && (
              <p className="py-8 text-center text-sm text-zinc-400">Calculando pendientes...</p>
            )}

            {!previewLoading && previewData && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-zinc-800 bg-[#09090b] p-2.5">
                    <p className="text-[11px] text-zinc-400">Total del mes</p>
                    <p className="mt-0.5 text-lg font-bold text-zinc-100">
                      {previewData.totalCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-purple-500/35 bg-purple-500/10 p-2.5">
                    <p className="text-[11px] text-purple-300">A generar</p>
                    <p className="mt-0.5 text-lg font-bold text-purple-200">
                      {previewData.aGenerarCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-[#09090b] p-2.5">
                    <p className="text-[11px] text-zinc-400">Existentes + pasados</p>
                    <p className="mt-0.5 text-lg font-bold text-zinc-300">
                      {previewData.yaExistentesCount + previewData.pasadosCount}
                    </p>
                    {(previewData.yaExistentesCount > 0 || previewData.pasadosCount > 0) && (
                      <p className="text-[10px] text-zinc-500">
                        {previewData.yaExistentesCount} exist. · {previewData.pasadosCount} pas.
                      </p>
                    )}
                  </div>
                </div>

                {previewData.items.length === 0 ? (
                  <p className="rounded-xl border border-zinc-800 bg-[#09090b] px-4 py-5 text-center text-xs text-zinc-400">
                    Todas las reglas activas ya fueron generadas en este mes. No hay nada nuevo por
                    agregar.
                  </p>
                ) : (
                  <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-800 bg-[#09090b] p-2.5">
                    {previewData.items.map((item, idx) => (
                      <div
                        key={`${item.reglaOrigenId}-${item.dia ?? idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/70 bg-[#0d0d12] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-zinc-100">{item.descripcion}</p>
                          <p className="text-zinc-500">
                            {formatFechaCorta(item.dia)} · {formatTipoGasto(item.tipo)}
                            {item.esEstimado ? ' · estimado' : ''}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold text-zinc-200">
                          {formatArs(item.precioCentavos)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => setPreviewOpen(false)}
                    className="rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900"
                  >
                    {previewData.aGenerarCount === 0 ? 'Cerrar' : 'Cancelar'}
                  </button>
                  {previewData.aGenerarCount > 0 && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => void confirmarGenerarEnPeriodoActual()}
                      className="neon-glow rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                    >
                      {generating
                        ? 'Generando...'
                        : `Confirmar y generar (${previewData.aGenerarCount})`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <EditModal
        open={Boolean(editing)}
        title="Editar regla recurrente"
        onClose={() => setEditing(null)}
      >
        <form onSubmit={updateMaestro} className="space-y-4">
          <MaestroFields
            idPrefix="maestro-edit"
            form={editForm}
            setForm={setEditForm}
            categorias={categorias}
          />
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
