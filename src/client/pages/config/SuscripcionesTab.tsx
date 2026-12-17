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

export function SuscripcionesTab({
  suscripciones,
  onReload,
  onRefreshDashboard,
  onError,
  onNotice,
  onAskDelete,
}: SuscripcionesTabProps) {
  const [editId, setEditId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [moneda, setMoneda] = useState<MonedaSuscripcion>('ARS');
  const [frecuencia, setFrecuencia] = useState<FrecuenciaSuscripcion>('mensual');
  const [dia, setDia] = useState('1');
  const [mes, setMes] = useState('1');
  const [estado, setEstado] = useState<EstadoSuscripcion>('activa');

  async function saveSuscripcion(e: React.FormEvent) {
    e.preventDefault();
    onError(null);
    const montoCentavos = parseMontoACentavos(monto);
    if (!nombre.trim() || montoCentavos === null) {
      onError('Completá nombre y monto válido');
      return;
    }
    const payload = {
      nombre: nombre.trim(),
      montoCentavos,
      moneda,
      estado,
      frecuencia,
      diaRenovacion: Number(dia),
      mesRenovacion: frecuencia === 'anual' ? Number(mes) : null,
    };
    try {
      if (editId) {
        const res = await client.api.config.suscripciones[':id'].$patch({
          param: { id: String(editId) },
          json: payload,
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.suscripciones.$post({ json: payload });
        await readJsonOrThrow(res);
      }
      setEditId(null);
      setNombre('');
      setMonto('');
      await onReload();
      onRefreshDashboard();
      onNotice('Suscripción guardada');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error guardando suscripción');
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={saveSuscripcion}
        className={`space-y-3 rounded-2xl p-4 transition ${
          editId
            ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
            : 'border border-zinc-800/80 bg-[#0d0d12]'
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editId ? 'Editar suscripción' : 'Nueva suscripción (solo widget informativo)'}
          </h2>
          {editId && (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-zinc-400">Nombre</label>
            <input
              type="text"
              placeholder="Ej. Spotify, iCloud..."
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Monto</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Ej. 5.000"
              value={monto}
              onChange={(e) => setMonto(formatMontoInput(e.target.value))}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Moneda</label>
            <select
              value={moneda}
              onChange={(e) => setMoneda(e.target.value as MonedaSuscripcion)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Frecuencia</label>
            <select
              value={frecuencia}
              onChange={(e) => setFrecuencia(e.target.value as FrecuenciaSuscripcion)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="mensual">Mensual</option>
              <option value="anual">Anual</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Día de renovación (1–31)</label>
            <input
              type="number"
              min={1}
              max={31}
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              placeholder="1–31"
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          {frecuencia === 'anual' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Mes de renovación (1–12)</label>
              <input
                type="number"
                min={1}
                max={12}
                value={mes}
                onChange={(e) => setMes(e.target.value)}
                placeholder="1–12"
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Estado</label>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoSuscripcion)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="activa">Activa</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setNombre('');
                setMonto('');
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
            {editId ? 'Guardar cambios' : 'Agregar suscripción'}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {suscripciones.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-6 text-center text-xs text-zinc-500">
            Sin suscripciones cargadas.
          </p>
        ) : (
          suscripciones.map((s) => (
            <div
              key={s.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 transition ${
                editId === s.id
                  ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border border-zinc-800/80 bg-[#0d0d12]'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      s.estado === 'activa' ? 'text-zinc-100' : 'text-zinc-500 line-through'
                    }`}
                  >
                    {s.nombre}
                  </span>
                  {editId === s.id && (
                    <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                      Editando
                    </span>
                  )}
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {s.frecuencia}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  {s.moneda === 'USD' ? formatUsd(s.montoCentavos) : formatArs(s.montoCentavos)} ·
                  Día {s.diaRenovacion}
                  {s.frecuencia === 'anual' && s.mesRenovacion ? ` / Mes ${s.mesRenovacion}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditId(s.id);
                    setNombre(s.nombre);
                    setMonto(centavosAInput(s.montoCentavos));
                    setMoneda(s.moneda);
                    setFrecuencia(s.frecuencia);
                    setDia(String(s.diaRenovacion));
                    if (s.mesRenovacion !== null) setMes(String(s.mesRenovacion));
                    setEstado(s.estado);
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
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
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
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
