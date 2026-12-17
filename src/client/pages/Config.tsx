import { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  Pencil,
  Plus,
  Repeat,
  SlidersHorizontal,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  EstadoSuscripcion,
  FrecuenciaMaestro,
  FrecuenciaSuscripcion,
  MonedaSuscripcion,
  TipoMaestro,
} from '../../db/schema';
import type { TarjetaInput } from '../../domain/presupuesto';
import type { ReglaMaestroInput } from '../../domain/recurrencia';
import { client, readJsonOrThrow } from '../api';
import {
  centavosAInput,
  DIAS_SEMANA_ES,
  formatArs,
  formatPeriodoLabel,
  formatUsd,
  parseMontoACentavos,
} from '../format';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { PeriodoRow } from './Dashboard';

interface SuscripcionRow {
  id: number;
  nombre: string;
  montoCentavos: number;
  moneda: MonedaSuscripcion;
  estado: EstadoSuscripcion;
  frecuencia: FrecuenciaSuscripcion;
  diaRenovacion: number;
  mesRenovacion: number | null;
}

interface ConfigProps {
  periodoActual: PeriodoRow | null;
  onRefreshDashboard: () => void;
  onPeriodoDeleted: () => void;
}

type ConfigTab = 'tarjetas' | 'maestro' | 'suscripciones' | 'periodo';

export function Config({
  periodoActual,
  onRefreshDashboard,
  onPeriodoDeleted,
}: ConfigProps) {
  const [tab, setTab] = useState<ConfigTab>('tarjetas');
  const [tarjetas, setTarjetas] = useState<TarjetaInput[]>([]);
  const [maestro, setMaestro] = useState<ReglaMaestroInput[]>([]);
  const [suscripciones, setSuscripciones] = useState<SuscripcionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // --- Form Tarjetas ---
  const [editTarjetaId, setEditTarjetaId] = useState<number | null>(null);
  const [tNombre, setTNombre] = useState('');
  const [tEsTercero, setTEsTercero] = useState(false);

  // --- Form Maestro ---
  const [editMaestroId, setEditMaestroId] = useState<number | null>(null);
  const [mNombre, setMNombre] = useState('');
  const [mMonto, setMMonto] = useState('');
  const [mCategoria, setMCategoria] = useState('');
  const [mTipo, setMTipo] = useState<TipoMaestro>('fijo');
  const [mFrecuencia, setMFrecuencia] = useState<FrecuenciaMaestro>('mensual');
  const [mDiaSemana, setMDiaSemana] = useState('5');
  const [mDiaMes, setMDiaMes] = useState('10');
  const [mCantidad, setMCantidad] = useState('2');

  // --- Form Suscripciones ---
  const [editSubId, setEditSubId] = useState<number | null>(null);
  const [sNombre, setSNombre] = useState('');
  const [sMonto, setSMonto] = useState('');
  const [sMoneda, setSMoneda] = useState<MonedaSuscripcion>('ARS');
  const [sFrecuencia, setSFrecuencia] = useState<FrecuenciaSuscripcion>('mensual');
  const [sDia, setSDia] = useState('1');
  const [sMes, setSMes] = useState('1');
  const [sEstado, setSEstado] = useState<EstadoSuscripcion>('activa');

  // --- Form Período actual ---
  const [pSaldoInicial, setPSaldoInicial] = useState('');
  const [pSueldo, setPSueldo] = useState('');
  const [pPresupuesto, setPPresupuesto] = useState('');
  const [pCerrado, setPCerrado] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, mRes, sRes] = await Promise.all([
        client.api.config.tarjetas.$get(),
        client.api.config.maestro.$get(),
        client.api.config.suscripciones.$get(),
      ]);
      const [tJson, mJson, sJson] = await Promise.all([
        readJsonOrThrow<{ tarjetas: TarjetaInput[] }>(tRes),
        readJsonOrThrow<{ maestro: ReglaMaestroInput[] }>(mRes),
        readJsonOrThrow<{ suscripciones: SuscripcionRow[] }>(sRes),
      ]);
      setTarjetas(tJson.tarjetas);
      setMaestro(mJson.maestro);
      setSuscripciones(sJson.suscripciones);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando configuración');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!periodoActual) return;
    setPSaldoInicial(centavosAInput(periodoActual.saldoInicialCentavos));
    setPSueldo(centavosAInput(periodoActual.sueldoCentavos));
    setPPresupuesto(centavosAInput(periodoActual.presupuestoSemanalCentavos));
    setPCerrado(periodoActual.cerrado);
  }, [periodoActual]);

  function flashNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  }

  // --- Handlers Tarjetas ---
  async function saveTarjeta(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!tNombre.trim()) return;
    try {
      if (editTarjetaId) {
        const res = await client.api.config.tarjetas[':id'].$patch({
          param: { id: String(editTarjetaId) },
          json: { nombre: tNombre.trim(), esTercero: tEsTercero },
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.tarjetas.$post({
          json: { nombre: tNombre.trim(), esTercero: tEsTercero },
        });
        await readJsonOrThrow(res);
      }
      setEditTarjetaId(null);
      setTNombre('');
      setTEsTercero(false);
      await loadAll();
      onRefreshDashboard();
      flashNotice('Tarjeta guardada');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando tarjeta');
    }
  }

  async function toggleTarjetaActiva(t: TarjetaInput) {
    setError(null);
    const res = await client.api.config.tarjetas[':id'].$patch({
      param: { id: String(t.id) },
      json: { activa: !t.activa },
    });
    await readJsonOrThrow(res);
    await loadAll();
    onRefreshDashboard();
  }

  // --- Handlers Maestro ---
  async function saveMaestro(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const montoCentavos = parseMontoACentavos(mMonto);
    if (!mNombre.trim() || montoCentavos === null) {
      setError('Completá nombre y monto válido');
      return;
    }
    const payload = {
      nombre: mNombre.trim(),
      montoCentavos,
      categoria: mCategoria.trim(),
      tipo: mTipo,
      frecuencia: mFrecuencia,
      diaSemana: mFrecuencia === 'semanal' ? Number(mDiaSemana) : null,
      diaMes: mFrecuencia === 'mensual' ? Number(mDiaMes) : null,
      cantidadMensual: mFrecuencia === 'cantidad_fija' ? Number(mCantidad) : null,
    };
    try {
      if (editMaestroId) {
        const res = await client.api.config.maestro[':id'].$patch({
          param: { id: String(editMaestroId) },
          json: payload,
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.maestro.$post({ json: payload });
        await readJsonOrThrow(res);
      }
      setEditMaestroId(null);
      setMNombre('');
      setMMonto('');
      setMCategoria('');
      await loadAll();
      flashNotice('Plantilla guardada');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando plantilla');
    }
  }

  // --- Handlers Suscripciones ---
  async function saveSuscripcion(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const montoCentavos = parseMontoACentavos(sMonto);
    if (!sNombre.trim() || montoCentavos === null) {
      setError('Completá nombre y monto válido');
      return;
    }
    const payload = {
      nombre: sNombre.trim(),
      montoCentavos,
      moneda: sMoneda,
      estado: sEstado,
      frecuencia: sFrecuencia,
      diaRenovacion: Number(sDia),
      mesRenovacion: sFrecuencia === 'anual' ? Number(sMes) : null,
    };
    try {
      if (editSubId) {
        const res = await client.api.config.suscripciones[':id'].$patch({
          param: { id: String(editSubId) },
          json: payload,
        });
        await readJsonOrThrow(res);
      } else {
        const res = await client.api.config.suscripciones.$post({ json: payload });
        await readJsonOrThrow(res);
      }
      setEditSubId(null);
      setSNombre('');
      setSMonto('');
      await loadAll();
      onRefreshDashboard();
      flashNotice('Suscripción guardada');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando suscripción');
    }
  }

  // --- Handler Período actual ---
  async function savePeriodo(e: React.FormEvent) {
    e.preventDefault();
    if (!periodoActual) return;
    setError(null);
    const saldoInicialCentavos = parseMontoACentavos(pSaldoInicial);
    const sueldoCentavos = parseMontoACentavos(pSueldo);
    const presupuestoSemanalCentavos = parseMontoACentavos(pPresupuesto);
    if (
      saldoInicialCentavos === null ||
      sueldoCentavos === null ||
      presupuestoSemanalCentavos === null
    ) {
      setError('Revisá los montos del período');
      return;
    }
    try {
      const res = await client.api.periodos[':periodo'].$patch({
        param: { periodo: periodoActual.periodo },
        json: {
          saldoInicialCentavos,
          sueldoCentavos,
          presupuestoSemanalCentavos,
          cerrado: pCerrado,
        },
      });
      await readJsonOrThrow(res);
      onRefreshDashboard();
      flashNotice('Período actualizado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error actualizando período');
    }
  }

  const tabs: Array<{ id: ConfigTab; label: string; icon: typeof CreditCard }> = [
    { id: 'tarjetas', label: 'Tarjetas', icon: CreditCard },
    { id: 'maestro', label: 'Fijos y Servicios', icon: Wrench },
    { id: 'suscripciones', label: 'Suscripciones', icon: Repeat },
    { id: 'periodo', label: 'Período y Export', icon: SlidersHorizontal },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? 'border-purple-500/60 bg-purple-500/15 text-purple-200'
                  : 'border-zinc-800 bg-[#0d0d12] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-3.5 py-2 text-xs text-purple-300">
          {notice}
        </p>
      )}

      {/* TAB 1: TARJETAS */}
      {tab === 'tarjetas' && (
        <div className="space-y-4">
          <form
            onSubmit={saveTarjeta}
            className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
          >
            <h2 className="text-sm font-semibold text-zinc-100">
              {editTarjetaId ? 'Editar tarjeta' : 'Nueva tarjeta'}
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Ej. Visa Nacho, Amex Nacho, Visa Ary"
                value={tNombre}
                onChange={(e) => setTNombre(e.target.value)}
                className="min-w-[200px] flex-1 rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={tEsTercero}
                  onChange={(e) => setTEsTercero(e.target.checked)}
                  className="h-4 w-4 accent-purple-500"
                />
                Es tarjeta de tercero
              </label>
              <button
                type="submit"
                className="neon-glow inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
              >
                <Plus className="h-4 w-4" />
                {editTarjetaId ? 'Guardar' : 'Agregar'}
              </button>
              {editTarjetaId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditTarjetaId(null);
                    setTNombre('');
                    setTEsTercero(false);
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`text-sm font-semibold ${
                        t.activa ? 'text-zinc-100' : 'text-zinc-500 line-through'
                      }`}
                    >
                      {t.nombre}
                    </span>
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
                      onClick={() => toggleTarjetaActiva(t)}
                      className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                    >
                      {t.activa ? 'Desactivar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditTarjetaId(t.id);
                        setTNombre(t.nombre);
                        setTEsTercero(t.esTercero);
                      }}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      title="Editar"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          title: 'Eliminar tarjeta',
                          description: `¿Seguro que querés eliminar "${t.nombre}"? Si ya tiene gastos históricos, se desactivará automáticamente para preservar el historial.`,
                          onConfirm: async () => {
                            const res = await client.api.config.tarjetas[':id'].$delete({
                              param: { id: String(t.id) },
                            });
                            const data = await readJsonOrThrow<{ softDeleted: boolean }>(res);
                            await loadAll();
                            onRefreshDashboard();
                            flashNotice(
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
      )}

      {/* TAB 2: MAESTRO DE FIJOS Y SERVICIOS */}
      {tab === 'maestro' && (
        <div className="space-y-4">
          <form
            onSubmit={saveMaestro}
            className="space-y-3 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
          >
            <h2 className="text-sm font-semibold text-zinc-100">
              {editMaestroId ? 'Editar regla recurrente' : 'Nueva regla de Fijo o Servicio'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Nombre (ej. Psico, Alquiler, Luz)"
                value={mNombre}
                onChange={(e) => setMNombre(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Monto base ARS"
                value={mMonto}
                onChange={(e) => setMMonto(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Categoría (opcional)"
                value={mCategoria}
                onChange={(e) => setMCategoria(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={mTipo}
                onChange={(e) => setMTipo(e.target.value as TipoMaestro)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="fijo">Fijo (monto exacto)</option>
                <option value="servicio">Servicio (estimado mes ant.)</option>
              </select>

              <select
                value={mFrecuencia}
                onChange={(e) => setMFrecuencia(e.target.value as FrecuenciaMaestro)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="mensual">Mensual (día del mes)</option>
                <option value="semanal">Semanal (día de semana)</option>
                <option value="cantidad_fija">Cantidad fija por mes</option>
              </select>

              {mFrecuencia === 'semanal' && (
                <select
                  value={mDiaSemana}
                  onChange={(e) => setMDiaSemana(e.target.value)}
                  className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                >
                  {DIAS_SEMANA_ES.map((d, idx) => (
                    <option key={d} value={idx}>
                      Todos los {d}
                    </option>
                  ))}
                </select>
              )}

              {mFrecuencia === 'mensual' && (
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={mDiaMes}
                  onChange={(e) => setMDiaMes(e.target.value)}
                  placeholder="Día del mes (1–31)"
                  className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                />
              )}

              {mFrecuencia === 'cantidad_fija' && (
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={mCantidad}
                  onChange={(e) => setMCantidad(e.target.value)}
                  placeholder="Veces por mes"
                  className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                />
              )}
            </div>

            <div className="flex justify-end gap-2">
              {editMaestroId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditMaestroId(null);
                    setMNombre('');
                    setMMonto('');
                    setMCategoria('');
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
                {editMaestroId ? 'Guardar cambios' : 'Agregar plantilla'}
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
                      onClick={async () => {
                        const res = await client.api.config.maestro[':id'].$patch({
                          param: { id: String(m.id) },
                          json: { activo: !m.activo },
                        });
                        await readJsonOrThrow(res);
                        await loadAll();
                      }}
                      className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                    >
                      {m.activo ? 'Pausar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMaestroId(m.id);
                        setMNombre(m.nombre);
                        setMMonto(centavosAInput(m.montoCentavos));
                        setMCategoria(m.categoria);
                        setMTipo(m.tipo);
                        setMFrecuencia(m.frecuencia);
                        if (m.diaSemana !== null) setMDiaSemana(String(m.diaSemana));
                        if (m.diaMes !== null) setMDiaMes(String(m.diaMes));
                        if (m.cantidadMensual !== null) setMCantidad(String(m.cantidadMensual));
                      }}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          title: 'Eliminar plantilla',
                          description: `¿Seguro que querés eliminar "${m.nombre}" del maestro? Los gastos ya generados no se borrarán.`,
                          onConfirm: async () => {
                            const res = await client.api.config.maestro[':id'].$delete({
                              param: { id: String(m.id) },
                            });
                            await readJsonOrThrow(res);
                            await loadAll();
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
      )}

      {/* TAB 3: SUSCRIPCIONES */}
      {tab === 'suscripciones' && (
        <div className="space-y-4">
          <form
            onSubmit={saveSuscripcion}
            className="space-y-3 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
          >
            <h2 className="text-sm font-semibold text-zinc-100">
              {editSubId ? 'Editar suscripción' : 'Nueva suscripción (solo widget informativo)'}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input
                type="text"
                placeholder="Nombre (Spotify, iCloud...)"
                value={sNombre}
                onChange={(e) => setSNombre(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Monto"
                value={sMonto}
                onChange={(e) => setSMonto(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              <select
                value={sMoneda}
                onChange={(e) => setSMoneda(e.target.value as MonedaSuscripcion)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={sFrecuencia}
                onChange={(e) => setSFrecuencia(e.target.value as FrecuenciaSuscripcion)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="mensual">Mensual</option>
                <option value="anual">Anual</option>
              </select>
              <input
                type="number"
                min={1}
                max={31}
                value={sDia}
                onChange={(e) => setSDia(e.target.value)}
                placeholder="Día renovación"
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
              {sFrecuencia === 'anual' && (
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={sMes}
                  onChange={(e) => setSMes(e.target.value)}
                  placeholder="Mes (1–12)"
                  className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                />
              )}
              <select
                value={sEstado}
                onChange={(e) => setSEstado(e.target.value as EstadoSuscripcion)}
                className="rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="activa">Activa</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>

            <div className="flex justify-end gap-2">
              {editSubId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditSubId(null);
                    setSNombre('');
                    setSMonto('');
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
                {editSubId ? 'Guardar cambios' : 'Agregar suscripción'}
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] px-4 py-3"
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
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                        {s.frecuencia}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500">
                      {s.moneda === 'USD' ? formatUsd(s.montoCentavos) : formatArs(s.montoCentavos)}{' '}
                      · Día {s.diaRenovacion}
                      {s.frecuencia === 'anual' && s.mesRenovacion ? ` / Mes ${s.mesRenovacion}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditSubId(s.id);
                        setSNombre(s.nombre);
                        setSMonto(centavosAInput(s.montoCentavos));
                        setSMoneda(s.moneda);
                        setSFrecuencia(s.frecuencia);
                        setSDia(String(s.diaRenovacion));
                        if (s.mesRenovacion !== null) setSMes(String(s.mesRenovacion));
                        setSEstado(s.estado);
                      }}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          title: 'Eliminar suscripción',
                          description: `¿Seguro que querés eliminar "${s.nombre}"?`,
                          onConfirm: async () => {
                            const res = await client.api.config.suscripciones[':id'].$delete({
                              param: { id: String(s.id) },
                            });
                            await readJsonOrThrow(res);
                            await loadAll();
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
      )}

      {/* TAB 4: PERÍODO ACTUAL Y EXPORTACIÓN */}
      {tab === 'periodo' && (
        <div className="space-y-4">
          {periodoActual && (
            <form
              onSubmit={savePeriodo}
              className="space-y-4 rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-100">
                  Parámetros de {formatPeriodoLabel(periodoActual.periodo)} ({periodoActual.periodo})
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({
                      title: `Eliminar período ${periodoActual.periodo}`,
                      description:
                        'Se eliminará el período junto con todos sus gastos y saldos reales. Esta acción no se puede deshacer.',
                      onConfirm: async () => {
                        const res = await client.api.periodos[':periodo'].$delete({
                          param: { periodo: periodoActual.periodo },
                        });
                        await readJsonOrThrow(res);
                        onPeriodoDeleted();
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar período
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Saldo inicial (ARS)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pSaldoInicial}
                    onChange={(e) => setPSaldoInicial(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Sueldo (ARS)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pSueldo}
                    onChange={(e) => setPSueldo(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">
                    Presupuesto semanal objetivo
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pPresupuesto}
                    onChange={(e) => setPPresupuesto(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={pCerrado}
                  onChange={(e) => setPCerrado(e.target.checked)}
                  className="h-4 w-4 accent-purple-500"
                />
                Período cerrado (muestra saldo final sin dividir por cuartos)
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="neon-glow rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500"
                >
                  Guardar parámetros
                </button>
              </div>
            </form>
          )}

          {/* Exportación manual */}
          <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
            <h2 className="text-sm font-semibold text-zinc-100">Exportación manual y backup</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Descargá tus datos en cualquier momento en formato JSON completo o CSV de gastos.
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <a
                href="/api/config/export?format=json"
                download
                className="inline-flex items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-500/10 px-4 py-2 text-sm font-medium text-purple-200 hover:bg-purple-500/20"
              >
                <Download className="h-4 w-4" />
                Backup completo (.json)
              </a>
              <a
                href={
                  periodoActual
                    ? `/api/config/export?format=csv&periodo=${periodoActual.periodo}`
                    : '/api/config/export?format=csv'
                }
                download
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#09090b] px-4 py-2 text-sm font-medium text-zinc-200 hover:border-purple-500/40"
              >
                <Download className="h-4 w-4" />
                Gastos del mes (.csv)
              </a>
              <a
                href="/api/config/export?format=csv"
                download
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#09090b] px-4 py-2 text-sm font-medium text-zinc-400 hover:text-zinc-200"
              >
                <Download className="h-4 w-4" />
                Todos los gastos (.csv)
              </a>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={confirmDelete?.title ?? ''}
        description={confirmDelete?.description ?? ''}
        loading={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          setDeleting(true);
          try {
            await confirmDelete.onConfirm();
            setConfirmDelete(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al eliminar');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
