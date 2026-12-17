import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { client, readJsonOrThrow } from '../../api';
import {
  centavosAInput,
  formatMontoInput,
  formatPeriodoLabel,
  parseMontoACentavos,
} from '../../format';
import type { PeriodoRow } from '../Dashboard';

interface PeriodoExportTabProps {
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
  periodoActual,
  onRefreshDashboard,
  onPeriodoDeleted,
  onError,
  onNotice,
  onAskDelete,
}: PeriodoExportTabProps) {
  const [saldoInicial, setSaldoInicial] = useState('');
  const [sueldo, setSueldo] = useState('');
  const [presupuesto, setPresupuesto] = useState('');
  const [cerrado, setCerrado] = useState(false);

  useEffect(() => {
    if (!periodoActual) return;
    setSaldoInicial(centavosAInput(periodoActual.saldoInicialCentavos));
    setSueldo(centavosAInput(periodoActual.sueldoCentavos));
    setPresupuesto(centavosAInput(periodoActual.presupuestoSemanalCentavos));
    setCerrado(periodoActual.cerrado);
  }, [periodoActual]);

  async function savePeriodo(e: React.FormEvent) {
    e.preventDefault();
    if (!periodoActual) return;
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
        param: { periodo: periodoActual.periodo },
        json: {
          saldoInicialCentavos,
          sueldoCentavos,
          presupuestoSemanalCentavos,
          cerrado,
        },
      });
      await readJsonOrThrow(res);
      onRefreshDashboard();
      onNotice('Período actualizado');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error actualizando período');
    }
  }

  return (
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
                onAskDelete({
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
  );
}
