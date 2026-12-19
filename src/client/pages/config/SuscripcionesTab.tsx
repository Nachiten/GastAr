import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  EstadoSuscripcion,
  FrecuenciaSuscripcion,
  MonedaSuscripcion,
} from '../../../db/schema';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  formatArs,
  formatMontoInput,
  formatUsd,
  parseMontoACentavos,
} from '../../format';
import { EditModal } from '../../components/EditModal';
import { ActiveInactiveList } from './ActiveInactiveList';

export interface SuscripcionRow {
  id: number;
  nombre: string;
  montoCentavos: number;
  moneda: MonedaSuscripcion;
  estado: EstadoSuscripcion;
  frecuencia: FrecuenciaSuscripcion;
  diaRenovacion: number;
  mesRenovacion: number | null;
}

interface SuscripcionesTabProps {
  suscripciones: SuscripcionRow[];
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

interface SubFormState {
  nombre: string;
  monto: string;
  moneda: MonedaSuscripcion;
  frecuencia: FrecuenciaSuscripcion;
  dia: string;
  mes: string;
  estado: EstadoSuscripcion;
}

const EMPTY_SUB: SubFormState = {
  nombre: '',
  monto: '',
  moneda: 'ARS',
  frecuencia: 'mensual',
  dia: '1',
  mes: '1',
  estado: 'activa',
};

function SubFields({
  idPrefix,
  form,
  setForm,
}: {
  idPrefix: string;
  form: SubFormState;
  setForm: React.Dispatch<React.SetStateAction<SubFormState>>;
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-nombre`} className="mb-1 block text-xs text-zinc-400">
            Nombre
          </label>
          <input
            id={`${idPrefix}-nombre`}
            type="text"
            placeholder="Ej. Spotify, iCloud..."
            value={form.nombre}
            onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-monto`} className="mb-1 block text-xs text-zinc-400">
            Monto
          </label>
          <input
            id={`${idPrefix}-monto`}
            type="text"
            inputMode="decimal"
            placeholder="Ej. 5.000"
            value={form.monto}
            onChange={(e) => setForm((f) => ({ ...f, monto: formatMontoInput(e.target.value) }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-moneda`} className="mb-1 block text-xs text-zinc-400">
            Moneda
          </label>
          <select
            id={`${idPrefix}-moneda`}
            value={form.moneda}
            onChange={(e) =>
              setForm((f) => ({ ...f, moneda: e.target.value as MonedaSuscripcion }))
            }
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            <option value="ARS">ARS</option>
            <option value="USD">USD</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor={`${idPrefix}-frecuencia`} className="mb-1 block text-xs text-zinc-400">
            Frecuencia
          </label>
          <select
            id={`${idPrefix}-frecuencia`}
            value={form.frecuencia}
            onChange={(e) =>
              setForm((f) => ({ ...f, frecuencia: e.target.value as FrecuenciaSuscripcion }))
            }
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            <option value="mensual">Mensual</option>
            <option value="anual">Anual</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-dia`} className="mb-1 block text-xs text-zinc-400">
            Día de renovación (1–31)
          </label>
          <input
            id={`${idPrefix}-dia`}
            type="number"
            min={1}
            max={31}
            value={form.dia}
            onChange={(e) => setForm((f) => ({ ...f, dia: e.target.value }))}
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          />
        </div>
        {form.frecuencia === 'anual' && (
          <div>
            <label htmlFor={`${idPrefix}-mes`} className="mb-1 block text-xs text-zinc-400">
              Mes de renovación (1–12)
            </label>
            <input
              id={`${idPrefix}-mes`}
              type="number"
              min={1}
              max={12}
              value={form.mes}
              onChange={(e) => setForm((f) => ({ ...f, mes: e.target.value }))}
              className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
            />
          </div>
        )}
        <div>
          <label htmlFor={`${idPrefix}-estado`} className="mb-1 block text-xs text-zinc-400">
            Estado
          </label>
          <select
            id={`${idPrefix}-estado`}
            value={form.estado}
            onChange={(e) =>
              setForm((f) => ({ ...f, estado: e.target.value as EstadoSuscripcion }))
            }
            className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent-border)]"
          >
            <option value="activa">Activa</option>
            <option value="cancelada">Inactiva</option>
          </select>
        </div>
      </div>
    </>
  );
}

function buildPayload(form: SubFormState) {
  const montoCentavos = parseMontoACentavos(form.monto);
  if (!form.nombre.trim() || montoCentavos === null) return null;
  return {
    nombre: form.nombre.trim(),
    montoCentavos,
    moneda: form.moneda,
    estado: form.estado,
    frecuencia: form.frecuencia,
    diaRenovacion: Number(form.dia),
    mesRenovacion: form.frecuencia === 'anual' ? Number(form.mes) : null,
  };
}

export function SuscripcionesTab({
  suscripciones,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: SuscripcionesTabProps) {
  const [createForm, setCreateForm] = useState<SubFormState>(EMPTY_SUB);
  const [editing, setEditing] = useState<SuscripcionRow | null>(null);
  const [editForm, setEditForm] = useState<SubFormState>(EMPTY_SUB);
  const [editError, setEditError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  async function createSuscripcion(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    const payload = buildPayload(createForm);
    if (!payload) {
      onError('Completá nombre y monto válido');
      return;
    }
    try {
      const res = await client.api.config.suscripciones.$post({ json: payload });
      await readJsonOrThrow(res);
      setCreateForm(EMPTY_SUB);
      await onReload();
      onRefreshDashboard();
      onNotice('Suscripción agregada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando suscripción');
    }
  }

  async function updateSuscripcion(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    const payload = buildPayload(editForm);
    if (!payload) {
      setEditError('Completá nombre y monto válido');
      return;
    }
    try {
      const res = await client.api.config.suscripciones[':id'].$patch({
        param: { id: String(editing.id) },
        json: payload,
      });
      await readJsonOrThrow(res);
      setEditing(null);
      setEditError(null);
      await onReload();
      onRefreshDashboard();
      onNotice('Suscripción actualizada');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error guardando suscripción');
    }
  }

  async function toggleEstado(s: SuscripcionRow) {
    onError(null);
    setTogglingId(s.id);
    try {
      const nextEstado: EstadoSuscripcion = s.estado === 'activa' ? 'cancelada' : 'activa';
      const res = await client.api.config.suscripciones[':id'].$patch({
        param: { id: String(s.id) },
        json: { estado: nextEstado },
      });
      await readJsonOrThrow(res);
      await onReload();
      onRefreshDashboard();
      onNotice(
        nextEstado === 'activa' ? `"${s.nombre}" reactivada` : `"${s.nombre}" desactivada`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo actualizar la suscripción');
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={createSuscripcion}
        className="app-surface space-y-3 rounded-2xl border p-4"
      >
        <h2 className="text-sm font-semibold text-zinc-100">
          Nueva suscripción (solo widget informativo)
        </h2>
        <SubFields idPrefix="sub-create" form={createForm} setForm={setCreateForm} />
        <div className="flex justify-end">
          <button
            type="submit"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition"
          >
            <Plus className="h-4 w-4" />
            Agregar suscripción
          </button>
        </div>
      </form>

      <ActiveInactiveList
        items={suscripciones}
        isActive={(s) => s.estado === 'activa'}
        getKey={(s) => s.id}
        emptyAllLabel="Sin suscripciones cargadas."
        emptyActiveLabel="No hay suscripciones activas."
        inactiveHint="No aparecen en el dashboard"
        renderRow={(s, active) => (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-sm font-semibold ${
                    active ? 'text-zinc-100' : 'text-zinc-300'
                  }`}
                >
                  {s.nombre}
                </span>
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                  {s.frecuencia}
                </span>
              </div>
              <p className="text-xs text-zinc-400 tabular-nums">
                <span className={s.moneda === 'USD' ? 'font-medium text-sky-300' : ''}>
                  {s.moneda === 'USD' ? formatUsd(s.montoCentavos) : formatArs(s.montoCentavos)}
                </span>{' '}
                · Día {s.diaRenovacion}
                {s.frecuencia === 'anual' && s.mesRenovacion ? ` / Mes ${s.mesRenovacion}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={togglingId === s.id}
                onClick={() => void toggleEstado(s)}
                aria-label={`${active ? 'Desactivar' : 'Reactivar'} ${s.nombre}`}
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
                  setEditing(s);
                  setEditForm({
                    nombre: s.nombre,
                    monto: centavosAInput(s.montoCentavos),
                    moneda: s.moneda,
                    frecuencia: s.frecuencia,
                    dia: String(s.diaRenovacion),
                    mes: s.mesRenovacion !== null ? String(s.mesRenovacion) : '1',
                    estado: s.estado,
                  });
                }}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
                title="Editar"
                aria-label={`Editar ${s.nombre}`}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskDelete({
                    title: 'Eliminar suscripción',
                    description: `¿Seguro que querés eliminar "${s.nombre}"?`,
                    onConfirm: async () => {
                      const res = await client.api.config.suscripciones[':id'].$delete({
                        param: { id: String(s.id) },
                      });
                      await readJsonOrThrow(res);
                      await onReload();
                      onRefreshDashboard();
                    },
                  })
                }
                className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
                title="Eliminar"
                aria-label={`Eliminar ${s.nombre}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      />

      <EditModal
        open={Boolean(editing)}
        title="Editar suscripción"
        error={editError}
        onClose={() => {
          setEditError(null);
          setEditing(null);
        }}
      >
        <form onSubmit={updateSuscripcion} className="space-y-4">
          <SubFields idPrefix="sub-edit" form={editForm} setForm={setEditForm} />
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
