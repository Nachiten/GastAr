import type { FrecuenciaMaestro, TipoMaestro } from '../db/schema';
import { parsePeriodo } from './presupuesto';

export interface ReglaMaestroInput {
  id: number;
  nombre: string;
  montoCentavos: number;
  categoria: string;
  tipo: TipoMaestro;
  frecuencia: FrecuenciaMaestro;
  diaSemana: number | null; // 0 = domingo .. 6 = sábado
  diaMes: number | null; // 1..31
  cantidadMensual: number | null;
  activo: boolean;
}

export interface GastoPendienteGenerado {
  periodo: string;
  precioCentavos: number;
  dia: string | null;
  descripcion: string;
  categoria: string;
  formaPago: 'MP';
  tipo: TipoMaestro;
  tarjetaId: null;
  estado: 'pendiente';
  esEstimado: boolean;
  cuotaActual: null;
  cuotaTotal: null;
  reglaOrigenId: number;
}

export function diasEnMes(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatFecha(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Genera los gastos pendientes de un período a partir del maestro de fijos y servicios.
 * Para `servicio`, usa `ultimosMontosServicios.get(regla.id)` si existe; si no, `regla.montoCentavos`.
 */
export function generarPendientesDelMes(
  periodo: string,
  reglas: ReglaMaestroInput[],
  ultimosMontosServicios: Map<number, number> = new Map(),
): GastoPendienteGenerado[] {
  const { year, month } = parsePeriodo(periodo);
  const totalDias = diasEnMes(year, month);
  const generados: GastoPendienteGenerado[] = [];

  for (const regla of reglas) {
    if (!regla.activo) continue;

    const esServicio = regla.tipo === 'servicio';
    const precioCentavos = esServicio
      ? (ultimosMontosServicios.get(regla.id) ?? regla.montoCentavos)
      : regla.montoCentavos;

    const base = {
      periodo,
      precioCentavos,
      categoria: regla.categoria,
      formaPago: 'MP' as const,
      tipo: regla.tipo,
      tarjetaId: null,
      estado: 'pendiente' as const,
      esEstimado: esServicio,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: regla.id,
    };

    if (regla.frecuencia === 'semanal') {
      const targetDow = regla.diaSemana;
      if (targetDow === null || targetDow < 0 || targetDow > 6) continue;
      for (let day = 1; day <= totalDias; day++) {
        const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
        if (dow === targetDow) {
          generados.push({
            ...base,
            dia: formatFecha(year, month, day),
            descripcion: `${regla.nombre} ${day}/${month}`,
          });
        }
      }
    } else if (regla.frecuencia === 'mensual') {
      const day = Math.min(Math.max(regla.diaMes ?? 1, 1), totalDias);
      generados.push({
        ...base,
        dia: formatFecha(year, month, day),
        descripcion: regla.nombre,
      });
    } else if (regla.frecuencia === 'cantidad_fija') {
      const count = Math.max(regla.cantidadMensual ?? 0, 0);
      for (let i = 0; i < count; i++) {
        generados.push({
          ...base,
          dia: null,
          descripcion: regla.nombre,
        });
      }
    }
  }

  return generados;
}
