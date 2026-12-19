import { useEffect, useMemo, useState } from 'react';
import { Download, Palette, Pencil, Trash2 } from 'lucide-react';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  formatArs,
  formatMontoInput,
  formatPeriodoLabel,
  parseMontoACentavos,
} from '../../format';
import { EditModal } from '../../components/EditModal';
import { ACCENT_OPTIONS, applyAccent, readSavedAccent, type AccentColor } from '../../theme';
import type { PeriodoRow } from '../Dashboard';

interface PeriodoExportTabProps {
  periodos: PeriodoRow[];
  periodoActual: PeriodoRow | null;
  onRefreshDashboard: () => void;
  onPeriodoDeleted: () => void;
  onError: (msg: string | null) => void;
  onNotice: (msg: string) => void;
  onAskDelete: (opts: {
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  }) => void;
}

export function PeriodoExportTab({
  periodos,
  periodoActual,
  onRefreshDashboard,
  onPeriodoDeleted,
  onError,
  onNotice,
  onAskDelete,
}: PeriodoExportTabProps) {
  const anios = useMemo(() => {
    const set = new Set(periodos.map((p) => p.periodo.slice(0, 4)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [periodos]);

  const [anioSeleccionado, setAnioSeleccionado] = useState<string>('');
  const [editPeriodo, setEditPeriodo] = useState<string | null>(null);
  const [saldoInicial, setSaldoInicial] = useState('');
  const [sueldo, setSueldo] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [cerrado, setCerrado] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [accent, setAccent] = useState<AccentColor>(readSavedAccent);

  useEffect(() => {
    if (anios.length === 0) {
      setAnioSeleccionado('');
      return;
    }
    if (!anioSeleccionado || !anios.includes(anioSeleccionado)) {
      const anioActual = periodoActual?.periodo.slice(0, 4);
      setAnioSeleccionado(anioActual && anios.includes(anioActual) ? anioActual : (anios[0] ?? ''));
    }
  }, [anios, anioSeleccionado, periodoActual]);

  const periodosDelAnio = useMemo(
    () => periodos.filter((p) => p.periodo.startsWith(`${anioSeleccionado}-`)),
    [periodos, anioSeleccionado],
  );

  function startEdit(p: PeriodoRow) {
    onError(null);
    setEditError(null);
    setEditPeriodo(p.periodo);
    setSaldoInicial(centavosAInput(p.saldoInicialCentavos));
    setSueldo(centavosAInput(p.sueldoCentavos));
    setPresupuesto(centavosAInput(p.presupuestoSemanalCentavos));
    setCerrado(p.cerrado);
  }

  async function savePeriodo(e: React.FormEvent) {
    e.preventDefault();
    if (!editPeriodo) return;
    setEditError(null);
    const saldoInicialCentavos = parseMontoACentavos(saldoInicial);
    const sueldoCentavos = parseMontoACentavos(sueldo);
    const presupuestoSemanalCentavos = parseMontoACentavos(presupuesto);
    if (
      saldoInicialCentavos === null ||
      sueldoCentavos === null ||
      presupuestoSemanalCentavos === null
    ) {
      setEditError('Revisá los montos del período');
      return;
    }
    try {
      const res = await client.api.periodos[':periodo'].$patch({
        param: { periodo: editPeriodo },
        json: {
          saldoInicialCentavos,
          sueldoCentavos,
          presupuestoSemanalCentavos,
          cerrado,
        },
      });
      await readJsonOrThrow(res);
      setEditPeriodo(null);
      setEditError(null);
      onRefreshDashboard();
      onNotice(`Período ${editPeriodo} actualizado`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error actualizando período');
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">Períodos ({periodos.length})</h2>
          {anios.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {anios.map((anio) => (
                <button
                  key={anio}
                  type="button"
                  onClick={() => setAnioSeleccionado(anio)}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                    anioSeleccionado === anio
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'app-surface text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {anio}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="app-surface divide-y divide-zinc-800/70 rounded-2xl border">
          {periodosDelAnio.map((p) => {
            const isSelected = periodoActual?.periodo === p.periodo;
            return (
              <div
                key={p.periodo}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100">
                      {formatPeriodoLabel(p.periodo)}
                    </span>
                    <span className="text-xs text-zinc-400 tabular-nums">{p.periodo}</span>
                    {isSelected && (
                      <span className="badge-accent rounded-full px-2 py-0.5 text-[10px] font-semibold">
                        En vista
                      </span>
                    )}
                    {p.cerrado && (
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                        Cerrado
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                    Inicial: {formatArs(p.saldoInicialCentavos)} · Sueldo:{' '}
                    {formatArs(p.sueldoCentavos)} · Presup./Q:{' '}
                    {formatArs(p.presupuestoSemanalCentavos)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`/api/config/export?format=csv&periodo=${p.periodo}`}
                    download
                    className="app-canvas inline-flex min-h-11 items-center gap-1 rounded-lg border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300 hover:border-[var(--accent-border)] sm:min-h-8 sm:px-2.5"
                    title={`Exportar ${p.periodo} a CSV`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </a>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-8 sm:min-w-8"
                    title="Editar período"
                    aria-label={`Editar período ${p.periodo}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAskDelete({
                        title: `Eliminar período ${p.periodo}`,
                        description:
                          'Se eliminará el período junto con todos sus gastos y saldos reales. Esta acción no se puede deshacer.',
                        onConfirm: async () => {
                          const res = await client.api.periodos[':periodo'].$delete({
                            param: { periodo: p.periodo },
                          });
                          await readJsonOrThrow(res);
                          if (editPeriodo === p.periodo) setEditPeriodo(null);
                          onPeriodoDeleted();
                        },
                      })
                    }
                    className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-400 sm:min-h-8 sm:min-w-8"
                    title="Eliminar período"
                    aria-label={`Eliminar período ${p.periodo}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="app-surface rounded-2xl border p-4">
        <div className="flex items-center gap-2">
          <Palette className="icon-section h-4 w-4" />
          <h2 className="text-sm font-semibold text-zinc-100">Apariencia — Color de acento</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Elegí el color de acento para botones, pestaña activa y detalles. Se guarda en este
          navegador.
        </p>
        <div
          role="group"
          aria-label="Color de acento"
          className="mt-3 flex flex-wrap gap-2"
        >
          {ACCENT_OPTIONS.map((opt) => {
            const active = accent === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setAccent(opt.id);
                  applyAccent(opt.id);
                }}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'app-canvas border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 rounded-full ring-1 ring-white/25"
                  style={{ backgroundColor: opt.swatch }}
                />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="app-surface rounded-2xl border p-4">
        <h2 className="text-sm font-semibold text-zinc-100">Exportación completa y backup</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Descargá todos tus datos en formato JSON completo o el historial de gastos en CSV.
        </p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <a
            href="/api/config/export?format=json"
            download
            className="btn-accent-soft inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition"
          >
            <Download className="h-4 w-4" />
            Backup completo (.json)
          </a>
          <a
            href="/api/config/export?format=csv"
            download
            className="app-canvas inline-flex items-center gap-2 rounded-xl border border-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 hover:border-[var(--accent-border)]"
          >
            <Download className="h-4 w-4" />
            Todos los gastos (.csv)
          </a>
        </div>
      </div>

      <EditModal
        open={Boolean(editPeriodo)}
        title={editPeriodo ? `${formatPeriodoLabel(editPeriodo)} (${editPeriodo})` : 'Editar período'}
        error={editError}
        onClose={() => {
          setEditError(null);
          setEditPeriodo(null);
        }}
      >
        <form onSubmit={savePeriodo} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="per-edit-saldo" className="mb-1 block text-xs text-zinc-400">
                Saldo inicial (ARS)
              </label>
              <input
                id="per-edit-saldo"
                type="text"
                inputMode="decimal"
                autoFocus
                value={saldoInicial}
                onChange={(e) => setSaldoInicial(formatMontoInput(e.target.value))}
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
            </div>
            <div>
              <label htmlFor="per-edit-sueldo" className="mb-1 block text-xs text-zinc-400">
                Sueldo (ARS)
              </label>
              <input
                id="per-edit-sueldo"
                type="text"
                inputMode="decimal"
                value={sueldo}
                onChange={(e) => setSueldo(formatMontoInput(e.target.value))}
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
            </div>
            <div>
              <label htmlFor="per-edit-presup" className="mb-1 block text-xs text-zinc-400">
                Presup. por cuarto
              </label>
              <input
                id="per-edit-presup"
                type="text"
                inputMode="decimal"
                value={presupuesto}
                onChange={(e) => setPresupuesto(formatMontoInput(e.target.value))}
                className="app-canvas w-full rounded-xl border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:border-[var(--accent-border)]"
              />
            </div>
          </div>

          <label
            htmlFor="per-edit-cerrado"
            className="flex items-center gap-2 text-xs text-zinc-400"
          >
            <input
              id="per-edit-cerrado"
              type="checkbox"
              checked={cerrado}
              onChange={(e) => setCerrado(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Período cerrado (muestra saldo final sin dividir por cuartos)
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditError(null);
                setEditPeriodo(null);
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
