import { useEffect, useMemo, useRef, useState } from 'react';
import { CreditCard, Sparkles, X } from 'lucide-react';
import type { EstadoGasto, TipoGasto } from '../../db/schema';
import type { GastoInput, TarjetaInput } from '../../domain/presupuesto';
import { client, readJsonOrThrow } from '../api';
import {
  centavosAInput,
  formatMontoInput,
  parseMontoACentavos,
  TIPO_GASTO_LABEL,
} from '../format';

import type { TemplateRow } from '../pages/config/TemplatesTab';

interface QuickAddModalProps {
  open: boolean;
  periodo: string;
  hoy: string;
  tarjetas: TarjetaInput[];
  categorias: Array<{ id: number; nombre: string }>;
  formasPago: Array<{ id: number; nombre: string }>;
  templates: TemplateRow[];
  categoriasSugeridas: Record<string, string>;
  editingGasto?: GastoInput | null;
  onClose: () => void;
  onSaved: () => void;
}

const TIPOS_OPCIONES = Object.entries(TIPO_GASTO_LABEL) as Array<[TipoGasto, string]>;

export function QuickAddModal({
  open,
  periodo,
  hoy,
  tarjetas,
  categorias,
  formasPago,
  templates,
  categoriasSugeridas,
  editingGasto,
  onClose,
  onSaved,
}: QuickAddModalProps) {
  const montoRef = useRef<HTMLInputElement>(null);
  const tarjetasActivas = useMemo(
    () => tarjetas.filter((t) => t.activa || t.id === editingGasto?.tarjetaId),
    [tarjetas, editingGasto],
  );
  const categoriasOpciones = useMemo(() => {
    const set = new Set(categorias.map((c) => c.nombre));
    if (editingGasto?.categoria) set.add(editingGasto.categoria);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categorias, editingGasto]);

  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState('');
  const [categoriaEditadaManual, setCategoriaEditadaManual] = useState(false);
  const [dia, setDia] = useState(hoy);
  const [formaPago, setFormaPago] = useState('MP');
  const [tipo, setTipo] = useState<TipoGasto>('variable');
  const [estado, setEstado] = useState<EstadoGasto>('ejecutado');
  const [tarjetaId, setTarjetaId] = useState<string>('');
  const [cuotaActual, setCuotaActual] = useState('');
  const [cuotaTotal, setCuotaTotal] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargarOtro, setCargarOtro] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const esTarjeta = tipo === 'tarjeta' || tipo === 'tarjeta_usd';

  const formasPagoOpciones = useMemo(
    () => formasPago.map((fp) => fp.nombre),
    [formasPago],
  );
  const defaultFormaPago = useMemo(
    () => (formasPagoOpciones.includes('MP') ? 'MP' : (formasPagoOpciones[0] ?? 'MP')),
    [formasPagoOpciones],
  );
  const defaultFormaPagoRef = useRef(defaultFormaPago);
  defaultFormaPagoRef.current = defaultFormaPago;

  const tarjetasActivasRef = useRef(tarjetasActivas);
  tarjetasActivasRef.current = tarjetasActivas;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSavedNotice(null);
    setCargarOtro(true);
    if (editingGasto) {
      setMonto(centavosAInput(editingGasto.precioCentavos));
      setDescripcion(editingGasto.descripcion);
      setCategoria(editingGasto.categoria);
      setCategoriaEditadaManual(true);
      setDia(editingGasto.dia ?? '');
      setFormaPago(editingGasto.formaPago);
      setTipo(editingGasto.tipo);
      setEstado(editingGasto.estado);
      setTarjetaId(editingGasto.tarjetaId ? String(editingGasto.tarjetaId) : '');
      setCuotaActual(editingGasto.cuotaActual ? String(editingGasto.cuotaActual) : '');
      setCuotaTotal(editingGasto.cuotaTotal ? String(editingGasto.cuotaTotal) : '');
    } else {
      setMonto('');
      setDescripcion('');
      setCategoria('');
      setCategoriaEditadaManual(false);
      setDia(hoy.startsWith(periodo) ? hoy : `${periodo}-01`);
      setFormaPago(defaultFormaPagoRef.current);
      setTipo('variable');
      setEstado('ejecutado');
      setTarjetaId(tarjetasActivasRef.current[0] ? String(tarjetasActivasRef.current[0].id) : '');
      setCuotaActual('');
      setCuotaTotal('');
    }
    requestAnimationFrame(() => montoRef.current?.focus());
  }, [open, editingGasto, hoy, periodo]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  function handleDescripcionChange(val: string) {
    if (error) setError(null);
    setDescripcion(val);
    if (!categoriaEditadaManual) {
      const match = categoriasSugeridas[val.trim().toLowerCase()];
      if (match) setCategoria(match);
    }
  }

  function applyTemplate(tpl: TemplateRow) {
    if (error) setError(null);
    setDescripcion(tpl.descripcion);
    setCategoria(tpl.categoria);
    setCategoriaEditadaManual(true);
    setTipo(tpl.tipo);
    setFormaPago(tpl.formaPago);
    setEstado('ejecutado');
    if (tpl.esNegativo && !monto.trim().startsWith('-')) {
      setMonto((prev) => (prev.trim() ? `-${prev.trim()}` : '-'));
    } else if (!tpl.esNegativo && monto.trim() === '-') {
      setMonto('');
    }
    montoRef.current?.focus();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const precioCentavos = parseMontoACentavos(monto);
    if (precioCentavos === null) {
      setError('Ingresá un monto válido');
      montoRef.current?.focus();
      return;
    }
    if (!descripcion.trim()) {
      setError('Ingresá una descripción');
      return;
    }
    if (esTarjeta && !tarjetaId) {
      setError('Seleccioná una tarjeta (podés crear una en Config > Tarjetas)');
      return;
    }

    const parsedCuotaActual = esTarjeta && cuotaActual.trim() ? Number(cuotaActual) : null;
    const parsedCuotaTotal = esTarjeta && cuotaTotal.trim() ? Number(cuotaTotal) : null;

    setSaving(true);
    try {
      const payload = {
        periodo,
        precioCentavos,
        dia: dia.trim() ? dia.trim() : null,
        descripcion: descripcion.trim(),
        categoria: categoria.trim(),
        formaPago: formaPago.trim() || 'MP',
        tipo,
        tarjetaId: esTarjeta ? Number(tarjetaId) : null,
        estado,
        cuotaActual: parsedCuotaActual,
        cuotaTotal: parsedCuotaTotal,
      };

      if (editingGasto) {
        const res = await client.api.gastos[':id'].$patch({
          param: { id: String(editingGasto.id) },
          json: payload,
        });
        await readJsonOrThrow(res);
        onSaved();
        onClose();
      } else {
        const res = await client.api.gastos.$post({ json: payload });
        await readJsonOrThrow(res);
        onSaved();
        if (cargarOtro) {
          setMonto('');
          setDescripcion('');
          setCategoria('');
          setCategoriaEditadaManual(false);
          setCuotaActual('');
          setCuotaTotal('');
          setSavedNotice(`Guardado: ${payload.descripcion}`);
          requestAnimationFrame(() => montoRef.current?.focus());
        } else {
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-zinc-800 bg-[#0d0d12] p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-zinc-100">
              {editingGasto ? 'Editar movimiento' : 'Carga rápida'}
            </h2>
            {editingGasto && (
              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
                Editando
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!editingGasto && templates.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {templates.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyTemplate(t)}
                className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-medium text-purple-300 transition hover:border-purple-400 hover:bg-purple-500/20"
              >
                <Sparkles className="h-3 w-3" />
                {t.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {/* Monto grande con foco directo */}
          <div>
            <label htmlFor="qa-monto" className="mb-1 block text-xs font-medium text-zinc-400">
              Monto ({tipo === 'tarjeta_usd' ? 'USD' : 'ARS'} — negativo para rendimientos/reintegros)
            </label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3.5 text-lg font-semibold text-purple-400">
                {tipo === 'tarjeta_usd' ? 'U$S' : '$'}
              </span>
              <input
                id="qa-monto"
                ref={montoRef}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={monto}
                onChange={(e) => {
                  if (error) setError(null);
                  setMonto(formatMontoInput(e.target.value));
                }}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] py-3 pl-13 pr-4 text-2xl font-bold tracking-tight text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qa-descripcion" className="mb-1 block text-xs font-medium text-zinc-400">
                Descripción
              </label>
              <input
                id="qa-descripcion"
                type="text"
                placeholder="Ej. Café, Súper, Psico..."
                value={descripcion}
                onChange={(e) => handleDescripcionChange(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="qa-categoria" className="mb-1 block text-xs font-medium text-zinc-400">
                Categoría
              </label>
              <select
                id="qa-categoria"
                value={categoria}
                onChange={(e) => {
                  setCategoria(e.target.value);
                  setCategoriaEditadaManual(true);
                }}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="">Sin categoría</option>
                {categoriasOpciones.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                {categoria && !categoriasOpciones.includes(categoria) && (
                  <option value={categoria}>{categoria}</option>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-2">
              <label htmlFor="qa-tipo" className="mb-1 block text-xs font-medium text-zinc-400">
                Tipo
              </label>
              <select
                id="qa-tipo"
                value={tipo}
                onChange={(e) => {
                  const nextTipo = e.target.value as TipoGasto;
                  setTipo(nextTipo);
                  if (
                    (nextTipo === 'tarjeta' || nextTipo === 'tarjeta_usd') &&
                    !tarjetaId &&
                    tarjetasActivas[0]
                  ) {
                    setTarjetaId(String(tarjetasActivas[0].id));
                  }
                }}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                {TIPOS_OPCIONES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qa-forma-pago" className="mb-1 block text-xs font-medium text-zinc-400">
                Forma pago
              </label>
              <select
                id="qa-forma-pago"
                value={formaPago}
                onChange={(e) => setFormaPago(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                {formasPagoOpciones.map((fp) => (
                  <option key={fp} value={fp}>
                    {fp}
                  </option>
                ))}
                {formaPago && !formasPagoOpciones.includes(formaPago) && (
                  <option value={formaPago}>{formaPago}</option>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="qa-estado" className="mb-1 block text-xs font-medium text-zinc-400">
                Estado
              </label>
              <select
                id="qa-estado"
                value={estado}
                onChange={(e) => setEstado(e.target.value as EstadoGasto)}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              >
                <option value="ejecutado">Ejecutado</option>
                <option value="pendiente">Pendiente</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="qa-fecha" className="mb-1 block text-xs font-medium text-zinc-400">
              Fecha
            </label>
            <input
              id="qa-fecha"
              type="date"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
            />
          </div>

          {/* Campos exclusivos de tarjeta / tarjeta_usd */}
          {esTarjeta && (
            <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-purple-300">
                <CreditCard className="h-3.5 w-3.5" />
                Datos de tarjeta
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label htmlFor="qa-tarjeta" className="mb-1 block text-xs text-zinc-400">
                    Tarjeta
                  </label>
                  <select
                    id="qa-tarjeta"
                    value={tarjetaId}
                    onChange={(e) => setTarjetaId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
                  >
                    <option value="">Seleccionar...</option>
                    {tarjetasActivas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}
                        {t.esTercero ? ' (Tercero)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="qa-cuota-actual" className="mb-1 block text-xs text-zinc-400">
                    Cuota actual
                  </label>
                  <input
                    id="qa-cuota-actual"
                    type="number"
                    min={1}
                    placeholder="Opcional"
                    value={cuotaActual}
                    onChange={(e) => setCuotaActual(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qa-cuota-total" className="mb-1 block text-xs text-zinc-400">
                    Cuota total
                  </label>
                  <input
                    id="qa-cuota-total"
                    type="number"
                    min={1}
                    placeholder="Opcional"
                    value={cuotaTotal}
                    onChange={(e) => setCuotaTotal(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-purple-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {savedNotice && !error && (
            <p className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs text-purple-300">
              {savedNotice}
            </p>
          )}

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {!editingGasto ? (
              <label htmlFor="qa-cargar-otro" className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                <input
                  id="qa-cargar-otro"
                  type="checkbox"
                  checked={cargarOtro}
                  onChange={(e) => setCargarOtro(e.target.checked)}
                  className="h-4 w-4 accent-purple-500"
                />
                Cargar otro
              </label>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-900"
              >
                {editingGasto ? 'Cancelar' : 'Cerrar'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="neon-glow rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
              >
                {saving ? 'Guardando...' : editingGasto ? 'Guardar cambios' : 'Guardar (Enter)'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
