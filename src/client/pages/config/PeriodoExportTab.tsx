import { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Trash2 } from 'lucide-react';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  formatArs,
  formatMontoInput,
  formatPeriodoLabel,
  parseMontoACentavos,
} from '../../format';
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
    setEditPeriodo(p.periodo);
    setSaldoInicial(centavosAInput(p.saldoInicialCentavos));
    setSueldo(centavosAInput(p.sueldoCentavos));
    setPresupuesto(centavosAInput(p.presupuestoSemanalCentavos));
    setCerrado(p.cerrado);
  }

  async function savePeriodo(e: React.FormEvent) {
    e.preventDefault();
    if (!editPeriodo) return;
    onError(null);
    const saldoInicialCentavos = parseMontoACentavos(saldoInicial);
    const sueldoCentavos = parseMontoACentavos(sueldo);
    const presupuestoSemanalCentavos = parseMontoACentavos(presupuesto);
    if (
      saldoInicialCentavos === null ||
      sueldoCentavos === null ||
      presupuestoSemanalCentavos === null
    ) {
      onError('Revisá los montos del período');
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
      onRefreshDashboard();
      onNotice(`Período ${editPeriodo} actualizado`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error actualizando período');
    }
  }

  return (
    <div className="space-y-4">
      {/* Formulario de edición del período seleccionado */}
      {editPeriodo && (
        <form
          onSubmit={savePeriodo}
          className="space-y-4 rounded-2xl border-2 border-amber-500/35 bg-amber-500/[0.06] p-4"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-100">
              Editar {formatPeriodoLabel(editPeriodo)} ({editPeriodo})
            </h2>
            <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Editando
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Saldo inicial (ARS)</label>
              <input
                type="text"
                inputMode="decimal"
                value={saldoInicial}
                onChange={(e) => setSaldoInicial(formatMontoInput(e.target.value))}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Sueldo (ARS)</label>
              <input
                type="text"
                inputMode="decimal"
                value={sueldo}
                onChange={(e) => setSueldo(formatMontoInput(e.target.value))}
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
                value={presupuesto}
                onChange={(e) => setPresupuesto(formatMontoInput(e.target.value))}
                className="w-full rounded-xl border border-zinc-800 bg-[#09090b] px-3 py-2 text-sm text-zinc-100 focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={cerrado}
              onChange={(e) => setCerrado(e.target.checked)}
              className="h-4 w-4 accent-purple-500"
            />
            Período cerrado (muestra saldo final sin dividir por cuartos)
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditPeriodo(null)}
              className="rounded-xl border border-zinc-800 px-3.5 py-2 text-xs text-zinc-400 hover:bg-zinc-900"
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
      )}

      {/* Listado de todos los períodos agrupados por año (más nuevo a más viejo) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            Períodos ({periodos.length})
          </h2>
          {anios.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {anios.map((anio) => (
                <button
                  key={anio}
                  type="button"
                  onClick={() => setAnioSeleccionado(anio)}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                    anioSeleccionado === anio
                      ? 'border-purple-500/60 bg-purple-500/15 text-purple-200'
                      : 'border-zinc-800 bg-[#0d0d12] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {anio}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          {periodosDelAnio.map((p) => {
            const isEditing = editPeriodo === p.periodo;
            const isSelected = periodoActual?.periodo === p.periodo;
            return (
              <div
                key={p.periodo}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 transition ${
                  isEditing
                    ? 'border-2 border-amber-500/35 bg-amber-500/[0.06]'
                    : 'border border-zinc-800/80 bg-[#0d0d12]'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100">
                      {formatPeriodoLabel(p.periodo)}
                    </span>
                    <span className="text-xs text-zinc-500">{p.periodo}</span>
                    {isSelected && (
                      <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                        En vista
                      </span>
                    )}
                    {p.cerrado && (
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                        Cerrado
                      </span>
                    )}
                    {isEditing && (
                      <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        Editando
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Inicial: {formatArs(p.saldoInicialCentavos)} · Sueldo:{' '}
                    {formatArs(p.sueldoCentavos)} · Presup./Q:{' '}
                    {formatArs(p.presupuestoSemanalCentavos)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`/api/config/export?format=csv&periodo=${p.periodo}`}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-1.5 text-xs text-zinc-300 hover:border-purple-500/40"
                    title={`Exportar ${p.periodo} a CSV`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </a>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    title="Editar período"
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
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                    title="Eliminar período"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Exportación global */}
      <div className="rounded-2xl border border-zinc-800/80 bg-[#0d0d12] p-4">
        <h2 className="text-sm font-semibold text-zinc-100">Exportación completa y backup</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Descargá todos tus datos en formato JSON completo o el historial de gastos en CSV.
        </p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <a
            href="/api/config/export?format=json"
            download
            className="inline-flex items-center gap-2 rounded-xl border border-purple-600/40 bg-purple-600/10 px-4 py-2 text-sm font-medium text-purple-200 transition hover:border-purple-600/65 hover:bg-purple-600/20"
          >
            <Download className="h-4 w-4" />
            Backup completo (.json)
          </a>
          <a
            href="/api/config/export?format=csv"
            download
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#09090b] px-4 py-2 text-sm font-medium text-zinc-300 hover:border-purple-500/40"
          >
            <Download className="h-4 w-4" />
            Todos los gastos (.csv)
          </a>
        </div>
      </div>
    </div>
  );
}
