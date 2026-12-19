import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarPlus, X } from 'lucide-react';
import type { GastoInput } from '../../domain/presupuesto';
import type { ReglaMaestroInput } from '../../domain/recurrencia';
import { client, readJsonOrThrow } from '../api';
import {
  centavosAInput,
  DIAS_SEMANA_ES,
  formatArs,
  formatFechaCorta,
  formatMontoInput,
  formatPeriodoLabel,
  formatTipoGasto,
  formatUsd,
  parseMontoACentavos,
} from '../format';
import { useModalA11y } from './useModalA11y';

interface ReglaPreview extends ReglaMaestroInput {
  montoSugeridoCentavos: number;
}

interface PreviewSiguiente {
  periodoAnterior: string;
  periodoSiguiente: string;
  existeSiguiente: boolean;
  pendientesAnteriores: GastoInput[];
  tieneSaldosReales: boolean;
  saldosRealesTotalCentavos: number;
  sueldoSugeridoCentavos: number;
  presupuestoSemanalSugeridoCentavos: number;
  cantidadGenerados: number;
  reglasActivas: ReglaPreview[];
}

interface NewMonthModalProps {
  open: boolean;
  periodoActual: string;
  periodoActualCerrado?: boolean;
  onClose: () => void;
  onCreated: (nuevoPeriodo: string) => void;
}

export function NewMonthModal({
  open,
  periodoActual,
  periodoActualCerrado = false,
  onClose,
  onCreated,
}: NewMonthModalProps) {
  const [preview, setPreview] = useState<PreviewSiguiente | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [saldoInicial, setSaldoInicial] = useState('');
  const [sueldo, setSueldo] = useState('');
  const [presupuestoSemanal, setPresupuestoSemanal] = useState('');
  const [cerrarAnterior, setCerrarAnterior] = useState(true);
  const [triageMap, setTriageMap] = useState<Record<number, 'arrastrar' | 'descartar'>>({});
  const [montosMaestro, setMontosMaestro] = useState<Record<number, string>>({});

  const { titleId, containerRef } = useModalA11y({
    open,
    onClose,
    disabled: loading || submitting,
  });

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setStep(1);
    setLoading(true);
    setError(null);
    client.api.periodos[':periodo']['preview-siguiente']
      .$get({ param: { periodo: periodoActual } })
      .then((res) => readJsonOrThrow<PreviewSiguiente>(res))
      .then((data) => {
        setPreview(data);
        setSaldoInicial(centavosAInput(data.saldosRealesTotalCentavos));
        setSueldo(centavosAInput(data.sueldoSugeridoCentavos));
        setPresupuestoSemanal(centavosAInput(data.presupuestoSemanalSugeridoCentavos));
        setCerrarAnterior(!periodoActualCerrado);

        const initialTriage: Record<number, 'arrastrar' | 'descartar'> = {};
        for (const p of data.pendientesAnteriores) {
          initialTriage[p.id] = 'arrastrar';
        }
        setTriageMap(initialTriage);

        const initialMontos: Record<number, string> = {};
        for (const r of data.reglasActivas) {
          initialMontos[r.id] = centavosAInput(r.montoSugeridoCentavos);
        }
        setMontosMaestro(initialMontos);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Error cargando preview'))
      .finally(() => setLoading(false));
  }, [open, periodoActual, periodoActualCerrado]);

  const triageCounts = useMemo(() => {
    if (!preview) return { arrastrar: 0, descartar: 0 };
    let arrastrar = 0;
    let descartar = 0;
    for (const p of preview.pendientesAnteriores) {
      if ((triageMap[p.id] ?? 'arrastrar') === 'descartar') descartar++;
      else arrastrar++;
    }
    return { arrastrar, descartar };
  }, [preview, triageMap]);

  if (!open) return null;

  const tienePaso2 = Boolean(preview && preview.reglasActivas.length > 0);

  function goToStep2() {
    setError(null);
    const saldoCent = parseMontoACentavos(saldoInicial);
    const sueldoCent = parseMontoACentavos(sueldo);
    const presCent = parseMontoACentavos(presupuestoSemanal);
    if (saldoCent === null || sueldoCent === null || presCent === null) {
      setError('Revisá que saldo inicial, sueldo y presupuesto sean montos válidos');
      return;
    }
    setStep(2);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    if (step === 1 && tienePaso2) {
      goToStep2();
      return;
    }
    setError(null);

    const saldoCent = parseMontoACentavos(saldoInicial);
    const sueldoCent = parseMontoACentavos(sueldo);
    const presCent = parseMontoACentavos(presupuestoSemanal);
    if (saldoCent === null || sueldoCent === null || presCent === null) {
      setError('Revisá que saldo inicial, sueldo y presupuesto sean montos válidos');
      return;
    }

    const ajustesMaestro: Array<{ reglaId: number; montoCentavos: number }> = [];
    for (const r of preview.reglasActivas) {
      const raw = montosMaestro[r.id] ?? centavosAInput(r.montoSugeridoCentavos);
      const parsed = parseMontoACentavos(raw);
      if (parsed === null) {
        setError(`Monto inválido en "${r.nombre}"`);
        return;
      }
      if (parsed !== r.montoSugeridoCentavos) {
        ajustesMaestro.push({ reglaId: r.id, montoCentavos: parsed });
      }
    }

    setSubmitting(true);
    try {
      const triage = preview.pendientesAnteriores.map((p) => ({
        gastoId: p.id,
        accion: triageMap[p.id] ?? 'arrastrar',
      }));
      const res = await client.api.periodos[':periodo']['iniciar-siguiente'].$post({
        param: { periodo: periodoActual },
        json: {
          saldoInicialCentavos: saldoCent,
          sueldoCentavos: sueldoCent,
          presupuestoSemanalCentavos: presCent,
          cerrarAnterior,
          triage,
          ajustesMaestro,
        },
      });
      const created = await readJsonOrThrow<{ periodo: string }>(res);
      onCreated(created.periodo);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar el nuevo mes');
    } finally {
      setSubmitting(false);
    }
  }

  const saldoParsed = parseMontoACentavos(saldoInicial);
  const sueldoParsed = parseMontoACentavos(sueldo);
  const presParsed = parseMontoACentavos(presupuestoSemanal);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading && !submitting) onClose();
      }}
    >
      <div
        ref={containerRef}
        className="app-surface max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border p-5 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <CalendarPlus className="text-accent h-5 w-5" />
              <h2 id={titleId} className="text-base font-semibold text-zinc-100">
                Iniciar nuevo mes
                {preview ? ` (${formatPeriodoLabel(preview.periodoSiguiente)})` : ''}
              </h2>
            </div>
            {preview && !preview.existeSiguiente && tienePaso2 && (
              <p className="mt-1 text-xs text-zinc-400">
                Paso {step} de 2 ·{' '}
                {step === 1 ? 'Saldos y triage de pendientes' : 'Revisión de fijos y servicios'}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={loading || submitting}
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50 sm:min-h-9 sm:min-w-9"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && <p className="py-8 text-center text-sm text-zinc-400">Preparando cierre...</p>}

        {!loading && !preview && error && (
          <div className="mt-4 space-y-4">
            <p
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {!loading && preview && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {preview.existeSiguiente ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-sm text-amber-300">
                El período <strong>{preview.periodoSiguiente}</strong> ya existe. Podés
                seleccionarlo desde el selector de períodos.
              </div>
            ) : step === 1 ? (
              <>
                {!preview.tieneSaldosReales && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <strong>Sin saldos reales cargados en {preview.periodoAnterior}:</strong> el
                      saldo inicial sugerido está en $ 0. Podés cargarlo manualmente acá o conciliar
                      el mes anterior primero.
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="nm-saldo-inicial" className="mb-1 block text-xs text-zinc-300">
                      Saldo inicial (ARS)
                    </label>
                    <input
                      id="nm-saldo-inicial"
                      type="text"
                      inputMode="decimal"
                      value={saldoInicial}
                      onChange={(e) => setSaldoInicial(formatMontoInput(e.target.value))}
                      className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="nm-sueldo" className="mb-1 block text-xs text-zinc-300">
                      Sueldo (ARS)
                    </label>
                    <input
                      id="nm-sueldo"
                      type="text"
                      inputMode="decimal"
                      value={sueldo}
                      onChange={(e) => setSueldo(formatMontoInput(e.target.value))}
                      className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="nm-presupuesto" className="mb-1 block text-xs text-zinc-300">
                      Presup. por cuarto
                    </label>
                    <input
                      id="nm-presupuesto"
                      type="text"
                      inputMode="decimal"
                      value={presupuestoSemanal}
                      onChange={(e) => setPresupuestoSemanal(formatMontoInput(e.target.value))}
                      className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
                    />
                  </div>
                </div>

                {/* Triage de pendientes del mes anterior */}
                {preview.pendientesAnteriores.length > 0 && (
                  <div className="app-canvas rounded-xl border border-zinc-800 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                          Triage de pendientes de {preview.periodoAnterior} (
                          {preview.pendientesAnteriores.length})
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                          Arrastrar: <strong className="text-zinc-200">{triageCounts.arrastrar}</strong> ·
                          Descartar: <strong className="text-zinc-200">{triageCounts.descartar}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setTriageMap(
                              Object.fromEntries(
                                preview.pendientesAnteriores.map((p) => [p.id, 'arrastrar' as const]),
                              ),
                            )
                          }
                          className="min-h-8 rounded-md border border-zinc-800 px-2.5 py-1 text-zinc-300 hover:border-[var(--accent-border)] hover:text-zinc-100"
                        >
                          Todos arrastrar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTriageMap(
                              Object.fromEntries(
                                preview.pendientesAnteriores.map((p) => [p.id, 'descartar' as const]),
                              ),
                            )
                          }
                          className="min-h-8 rounded-md border border-zinc-800 px-2.5 py-1 text-zinc-300 hover:border-red-500/50 hover:text-red-300"
                        >
                          Todos descartar
                        </button>
                      </div>
                    </div>
                    <div className="max-h-60 divide-y divide-zinc-800/70 overflow-y-auto pr-1">
                      {preview.pendientesAnteriores.map((p) => {
                        const accion = triageMap[p.id] ?? 'arrastrar';
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-zinc-200">
                                {p.descripcion}
                              </p>
                              <p className="text-xs text-zinc-400 tabular-nums">
                                {formatFechaCorta(p.dia)} ·{' '}
                                {p.tipo === 'tarjeta_usd'
                                  ? formatUsd(p.precioCentavos)
                                  : formatArs(p.precioCentavos)}
                              </p>
                            </div>
                            <div className="flex shrink-0 rounded-lg border border-zinc-800 p-0.5 text-xs">
                              <button
                                type="button"
                                onClick={() =>
                                  setTriageMap((prev) => ({ ...prev, [p.id]: 'arrastrar' }))
                                }
                                className={`min-h-9 rounded-md px-2.5 py-1 font-medium transition sm:min-h-8 ${
                                  accion === 'arrastrar'
                                    ? 'btn-primary'
                                    : 'text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                Arrastrar
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setTriageMap((prev) => ({ ...prev, [p.id]: 'descartar' }))
                                }
                                className={`min-h-9 rounded-md px-2.5 py-1 font-medium transition sm:min-h-8 ${
                                  accion === 'descartar'
                                    ? 'bg-red-600 text-white'
                                    : 'text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                Descartar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!periodoActualCerrado && (
                  <label
                    htmlFor="nm-cerrar-anterior"
                    className="flex items-center gap-2 text-xs text-zinc-300"
                  >
                    <input
                      id="nm-cerrar-anterior"
                      type="checkbox"
                      checked={cerrarAnterior}
                      onChange={(e) => setCerrarAnterior(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    Marcar {preview.periodoAnterior} como cerrado
                  </label>
                )}
              </>
            ) : (
              /* Paso 2: Resumen del Paso 1 (F10) + Revisión de Reglas de Fijos y Servicios */
              <div className="space-y-3">
                <div className="app-canvas rounded-xl border border-zinc-800 p-3 text-xs">
                  <p className="mb-1.5 font-semibold uppercase tracking-wider text-zinc-400">
                    Resumen del Paso 1
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-300 tabular-nums">
                    <span>
                      Inicial:{' '}
                      <strong className="text-zinc-100">
                        {saldoParsed !== null ? formatArs(saldoParsed) : '—'}
                      </strong>
                    </span>
                    <span>
                      Sueldo:{' '}
                      <strong className="text-zinc-100">
                        {sueldoParsed !== null ? formatArs(sueldoParsed) : '—'}
                      </strong>
                    </span>
                    <span>
                      Presup./cuarto:{' '}
                      <strong className="text-zinc-100">
                        {presParsed !== null ? formatArs(presParsed) : '—'}
                      </strong>
                    </span>
                    {preview.pendientesAnteriores.length > 0 && (
                      <span>
                        Pendientes:{' '}
                        <strong className="text-zinc-100">
                          {triageCounts.arrastrar} arrastrar / {triageCounts.descartar} descartar
                        </strong>
                      </span>
                    )}
                    {!periodoActualCerrado && (
                      <span>
                        {preview.periodoAnterior}:{' '}
                        <strong className={cerrarAnterior ? 'text-amber-300' : 'text-zinc-200'}>
                          {cerrarAnterior ? 'se cierra' : 'queda abierto'}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-zinc-400">
                  Revisá los valores de tus reglas de fijos y servicios antes de generar los{' '}
                  <strong className="text-accent tabular-nums">{preview.cantidadGenerados}</strong>{' '}
                  pendientes de {formatPeriodoLabel(preview.periodoSiguiente)}. Si modificás algún
                  monto, también se actualiza la regla para los próximos meses.
                </p>

                <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-[var(--bg-canvas)]">
                  {preview.reglasActivas.map((r) => {
                    const val = montosMaestro[r.id] ?? centavosAInput(r.montoSugeridoCentavos);
                    const parsed = parseMontoACentavos(val);
                    const modificado = parsed !== null && parsed !== r.montoSugeridoCentavos;
                    const freqLabel =
                      r.frecuencia === 'semanal'
                        ? `Semanal (${DIAS_SEMANA_ES[r.diaSemana ?? 0]})`
                        : r.frecuencia === 'mensual'
                          ? `Mensual (día ${r.diaMes})`
                          : `${r.cantidadMensual}× por mes`;

                    return (
                      <div
                        key={r.id}
                        className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                          modificado ? 'bg-amber-500/[0.06]' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-zinc-100">{r.nombre}</span>
                            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                              {formatTipoGasto(r.tipo)}
                            </span>
                            {modificado && (
                              <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                Actualiza regla
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400">{freqLabel}</p>
                        </div>

                        <div className="w-36 shrink-0">
                          <label
                            htmlFor={`nm-regla-${r.id}`}
                            className="mb-1 block text-xs text-zinc-400"
                          >
                            Monto (ARS)
                          </label>
                          <input
                            id={`nm-regla-${r.id}`}
                            type="text"
                            inputMode="decimal"
                            value={val}
                            onChange={(e) =>
                              setMontosMaestro((prev) => ({
                                ...prev,
                                [r.id]: formatMontoInput(e.target.value),
                              }))
                            }
                            className="app-surface w-full rounded-lg border border-zinc-800 px-2.5 py-1.5 text-right text-sm font-medium text-zinc-100 focus:border-[var(--accent-border)]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {error}
              </p>
            )}

            <div className="flex justify-between gap-2 pt-1">
              {step === 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep(1);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 sm:min-h-9"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Volver
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 sm:min-h-9"
                >
                  Cancelar
                </button>
              )}

              {!preview.existeSiguiente &&
                (step === 1 && tienePaso2 ? (
                  <button
                    type="submit"
                    className="btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold sm:min-h-9"
                  >
                    Siguiente
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 sm:min-h-9"
                  >
                    {submitting ? 'Iniciando...' : `Crear ${preview.periodoSiguiente}`}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ))}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
