import { useState } from 'react';
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { FrecuenciaMaestro, TipoMaestro } from '../../../db/schema';
import type { ReglaMaestroInput } from '../../../domain/recurrencia';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  DIAS_SEMANA_ES,
  formatArs,
  formatMontoInput,
  formatPeriodoLabel,
  parseMontoACentavos,
} from '../../format';

import type { CategoriaRow } from './CategoriasTab';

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
  const [editId, setEditId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [categoria, setCategoria] = useState('');
  const [tipo, setTipo] = useState<TipoMaestro>('fijo');
  const [frecuencia, setFrecuencia] = useState<FrecuenciaMaestro>('mensual');
  const [diaSemana, setDiaSemana] = useState('5');
  const [diaMes, setDiaMes] = useState('10');
  const [cantidad, setCantidad] = useState('2');

  async function saveMaestro(e: React.FormEvent) {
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
      categoria: categoria.trim(),
      tipo,
      frecuencia,
      diaSemana: frecuencia === 'semanal' ? Number(diaSemana) : null,
      diaMes: frecuencia === 'mensual' ? Number(diaMes) : null,
      cantidadMensual: frecuencia === 'cantidad_fija' ? Number(cantidad) : null,
    };
    try {
      if (editId) {
        const res = await client.api.config.maestro[':id'].$patch({
          param: { id: String(editId) },
          json: payload,
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.maestro.$post({ json: payload });
        await readJsonOrThrow(res);
      }
      setEditId(null);
      setNombre('');
      setMonto('');
      setCategoria('');
      await onReload();
      onNotice('Plantilla guardada');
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

  async function generarEnPeriodoActual() {
    if (!periodoActual) return;
    onError(null);
    setGenerating(true);
    try {
      const res = await client.api.periodos[':periodo']['generar-pendientes'].$post({
        param: { periodo: periodoActual },
      });
      const data = await readJsonOrThrow<{ generadosCount: number; omitidasCount: number }>(res);
      onRefreshDashboard();
      if (data.generadosCount === 0) {
        onNotice(`Todas las reglas activas ya estaban generadas en ${formatPeriodoLabel(periodoActual)}`);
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
      {periodoActual && hayActivas && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-500/30 bg-purple-500/5 px-4 py-3">
          <div className="text-xs text-zinc-300">
            <strong className="text-purple-200">Carga inicial o regla nueva:</strong> generá en{' '}
            <strong>{formatPeriodoLabel(periodoActual)}</strong> los pendientes de las reglas que
            todavía no estén en este mes (sin duplicar).
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => void generarEnPeriodoActual()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-purple-600/40 bg-purple-600/10 px-3.5 py-2 text-xs font-semibold text-purple-200 transition hover:border-purple-600/65 hover:bg-purple-600/20 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {generating
              ? 'Generando...'
              : `Generar pendientes en ${formatPeriodoLabel(periodoActual)}`}
          </button>
        </div>
      )}
      <form
        onSubmit={saveMaestro}
        className={`space-y-3 rounded-2xl p-4 transition ${
          editId
            ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
            : 'border border-zinc-800/80 bg-[#0d0d12]'
        }`}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editId ? 'Editar regla recurrente' : 'Nueva regla de Fijo o Servicio'}
          </h2>
          {editId && (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Nombre</label>
            <input
              type="text"
              placeholder="Ej. Psico, Alquiler, Luz"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Monto base (ARS)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Ej. 45.000"
              value={monto}
              onChange={(e) => setMonto(formatMontoInput(e.target.value))}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Categoría (opcional)</label>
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
              onChange={(e) => setTipo(e.target.value as TipoMaestro)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="fijo">Fijo (monto exacto)</option>
              <option value="servicio">Servicio (estimado mes ant.)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-400">Frecuencia</label>
            <select
              value={frecuencia}
              onChange={(e) => setFrecuencia(e.target.value as FrecuenciaMaestro)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            >
              <option value="mensual">Mensual (día del mes)</option>
              <option value="semanal">Semanal (día de semana)</option>
              <option value="cantidad_fija">Cantidad fija por mes</option>
            </select>
          </div>

          {frecuencia === 'semanal' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Día de la semana</label>
              <select
                value={diaSemana}
                onChange={(e) => setDiaSemana(e.target.value)}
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

          {frecuencia === 'mensual' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Día del mes (1–31)</label>
              <input
                type="number"
                min={1}
                max={31}
                value={diaMes}
                onChange={(e) => setDiaMes(e.target.value)}
                placeholder="1–31"
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>
          )}

          {frecuencia === 'cantidad_fija' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Veces por mes</label>
              <input
                type="number"
                min={1}
                max={31}
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                placeholder="Ej. 2"
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setNombre('');
                setMonto('');
                setCategoria('');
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
            {editId ? 'Guardar cambios' : 'Agregar plantilla'}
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
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 transition ${
                editId === m.id
                  ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border border-zinc-800/80 bg-[#0d0d12]'
              }`}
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
                  {editId === m.id && (
                    <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                      Editando
                    </span>
                  )}
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {m.tipo}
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
                    setEditId(m.id);
                    setNombre(m.nombre);
                    setMonto(centavosAInput(m.montoCentavos));
                    setCategoria(m.categoria);
                    setTipo(m.tipo);
                    setFrecuencia(m.frecuencia);
                    if (m.diaSemana !== null) setDiaSemana(String(m.diaSemana));
                    if (m.diaMes !== null) setDiaMes(String(m.diaMes));
                    if (m.cantidadMensual !== null) setCantidad(String(m.cantidadMensual));
                  }}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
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
