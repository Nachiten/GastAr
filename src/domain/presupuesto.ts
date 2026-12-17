import type {
  EstadoGasto,
  EstadoSuscripcion,
  FrecuenciaSuscripcion,
  MonedaSuscripcion,
  TipoGasto,
} from '../db/schema';

export const TZ_ARGENTINA = 'America/Argentina/Buenos_Aires';

export interface PeriodoInput {
  periodo: string; // YYYY-MM
  saldoInicialCentavos: number;
  sueldoCentavos: number;
  presupuestoSemanalCentavos: number;
  cerrado?: boolean;
}

export interface GastoInput {
  id: number;
  periodo: string;
  precioCentavos: number;
  dia: string | null;
  descripcion: string;
  categoria: string;
  formaPago: string;
  tipo: TipoGasto;
  tarjetaId: number | null;
  estado: EstadoGasto;
  esEstimado: boolean;
  cuotaActual: number | null;
  cuotaTotal: number | null;
  reglaOrigenId: number | null;
}

export interface TarjetaInput {
  id: number;
  nombre: string;
  esTercero: boolean;
  activa: boolean;
}

export interface SaldoRealInput {
  cuenta: string;
  montoCentavos: number;
}

export interface SuscripcionInput {
  id: number;
  nombre: string;
  montoCentavos: number;
  moneda: MonedaSuscripcion;
  estado: EstadoSuscripcion;
  frecuencia: FrecuenciaSuscripcion;
  diaRenovacion: number;
  mesRenovacion: number | null;
}

export interface CuartoVariables {
  cuarto: 1 | 2 | 3 | 4;
  label: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  rango: string;
  gastadoCentavos: number;
  presupuestoCentavos: number;
  diferenciaCentavos: number;
}

export interface DesgloseTarjeta {
  tarjetaId: number | null;
  nombre: string;
  esTercero: boolean;
  totalCentavos: number;
  gastos: GastoInput[];
}

export interface DashboardCalculado {
  periodo: string;
  cuartosRestantes: 1 | 2 | 3 | 4;
  ejecutadosArsCentavos: number;
  pendientesArsCentavos: number;
  saldoTeoricoCentavos: number;
  saldoUtilizableTotalCentavos: number;
  saldoPorCuartoRestanteCentavos: number;
  saldosRealesTotalCentavos: number;
  errorCalculoCentavos: number;
  variablesPorCuarto: CuartoVariables[];
  bloques: {
    variables: { totalCentavos: number; gastos: GastoInput[] };
    fijosImpactados: { totalCentavos: number; gastos: GastoInput[] };
    unicos: { totalCentavos: number; gastos: GastoInput[] };
    pendientes: { totalCentavos: number; gastos: GastoInput[] };
    servicios: { totalCentavos: number; gastos: GastoInput[] };
    tarjetasTerceros: { totalCentavos: number; porTarjeta: DesgloseTarjeta[] };
    tarjetasPropias: { totalCentavos: number; porTarjeta: DesgloseTarjeta[] };
    gastosUsdTarjeta: { totalUsdCentavos: number; porTarjeta: DesgloseTarjeta[] };
  };
  suscripcionesMes: {
    items: SuscripcionInput[];
    totalArsCentavos: number;
    totalUsdCentavos: number;
  };
}

const dateFormatterAr = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ_ARGENTINA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Devuelve la fecha actual en Argentina como 'YYYY-MM-DD'. */
export function hoyArgentina(now: Date = new Date()): string {
  return dateFormatterAr.format(now);
}

/** Devuelve el período actual en Argentina como 'YYYY-MM'. */
export function periodoActualArgentina(now: Date = new Date()): string {
  return hoyArgentina(now).slice(0, 7);
}

export function parsePeriodo(periodo: string): { year: number; month: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodo);
  if (!match) {
    throw new Error(`Período inválido: ${periodo}`);
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function siguientePeriodo(periodo: string): string {
  const { year, month } = parsePeriodo(periodo);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
}

export function anteriorPeriodo(periodo: string): string {
  const { year, month } = parsePeriodo(periodo);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
}

/** Cuarto fijo del mes: Q1 (1–8), Q2 (9–16), Q3 (17–24), Q4 (25–fin). */
export function cuartoDelDia(diaNumero: number): 1 | 2 | 3 | 4 {
  if (diaNumero <= 8) return 1;
  if (diaNumero <= 16) return 2;
  if (diaNumero <= 24) return 3;
  return 4;
}

/**
 * Cantidad de cuartos restantes para un período:
 * - Mes cerrado o pasado: 1
 * - Mes futuro: 4
 * - Mes actual: cuartos desde el cuarto actual inclusive hasta Q4 (1..4)
 */
export function calcularCuartosRestantes(
  periodo: string,
  hoyIso: string = hoyArgentina(),
  cerrado = false,
): 1 | 2 | 3 | 4 {
  if (cerrado) return 1;
  const periodoHoy = hoyIso.slice(0, 7);
  if (periodo < periodoHoy) return 1;
  if (periodo > periodoHoy) return 4;
  const diaHoy = Number(hoyIso.slice(8, 10));
  const cuartoActual = cuartoDelDia(diaHoy);
  return (5 - cuartoActual) as 1 | 2 | 3 | 4;
}

export function suscripcionesDelMes(
  suscripciones: SuscripcionInput[],
  periodo: string,
): { items: SuscripcionInput[]; totalArsCentavos: number; totalUsdCentavos: number } {
  const { month } = parsePeriodo(periodo);
  const items = suscripciones
    .filter((s) => {
      if (s.estado !== 'activa') return false;
      if (s.frecuencia === 'mensual') return true;
      return s.mesRenovacion === month;
    })
    .sort((a, b) => a.diaRenovacion - b.diaRenovacion || a.nombre.localeCompare(b.nombre));

  let totalArsCentavos = 0;
  let totalUsdCentavos = 0;
  for (const s of items) {
    if (s.moneda === 'ARS') totalArsCentavos += s.montoCentavos;
    else totalUsdCentavos += s.montoCentavos;
  }
  return { items, totalArsCentavos, totalUsdCentavos };
}

function agruparPorTarjeta(
  gastos: GastoInput[],
  tarjetasMap: Map<number, TarjetaInput>,
): DesgloseTarjeta[] {
  const grupos = new Map<number | null, GastoInput[]>();
  for (const g of gastos) {
    const list = grupos.get(g.tarjetaId) ?? [];
    list.push(g);
    grupos.set(g.tarjetaId, list);
  }
  const resultado: DesgloseTarjeta[] = [];
  for (const [tarjetaId, list] of grupos.entries()) {
    const tarjeta = tarjetaId !== null ? tarjetasMap.get(tarjetaId) : undefined;
    resultado.push({
      tarjetaId,
      nombre: tarjeta?.nombre ?? 'Sin tarjeta',
      esTercero: tarjeta?.esTercero ?? false,
      totalCentavos: list.reduce((acc, g) => acc + g.precioCentavos, 0),
      gastos: list,
    });
  }
  return resultado.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function calcularDashboard(params: {
  periodo: PeriodoInput;
  gastos: GastoInput[];
  tarjetas: TarjetaInput[];
  saldosReales: SaldoRealInput[];
  suscripciones: SuscripcionInput[];
  hoyIso?: string;
}): DashboardCalculado {
  const { periodo, gastos, tarjetas, saldosReales, suscripciones, hoyIso } = params;
  const tarjetasMap = new Map(tarjetas.map((t) => [t.id, t]));

  let ejecutadosArsCentavos = 0;
  let pendientesArsCentavos = 0;

  const variables: GastoInput[] = [];
  const fijosImpactados: GastoInput[] = [];
  const unicos: GastoInput[] = [];
  const pendientes: GastoInput[] = [];
  const servicios: GastoInput[] = [];
  const tarjetasTercerosGastos: GastoInput[] = [];
  const tarjetasPropiasGastos: GastoInput[] = [];
  const gastosUsdGastos: GastoInput[] = [];

  const variablesPorCuartoSum: [number, number, number, number] = [0, 0, 0, 0];

  for (const g of gastos) {
    if (g.tipo === 'tarjeta_usd') {
      gastosUsdGastos.push(g);
      continue;
    }

    if (g.estado === 'ejecutado') {
      ejecutadosArsCentavos += g.precioCentavos;
      if (g.tipo === 'variable') {
        variables.push(g);
        const diaNum = g.dia ? Number(g.dia.slice(8, 10)) : 1;
        const idx = cuartoDelDia(diaNum) - 1;
        variablesPorCuartoSum[idx] = (variablesPorCuartoSum[idx] ?? 0) + g.precioCentavos;
      } else if (g.tipo === 'fijo') {
        fijosImpactados.push(g);
      } else if (g.tipo === 'unico') {
        unicos.push(g);
      } else if (g.tipo === 'servicio') {
        servicios.push(g);
      }
    } else {
      pendientesArsCentavos += g.precioCentavos;
      pendientes.push(g);
    }

    if (g.tipo === 'tarjeta') {
      const tarjeta = g.tarjetaId !== null ? tarjetasMap.get(g.tarjetaId) : undefined;
      if (tarjeta?.esTercero) {
        tarjetasTercerosGastos.push(g);
      } else {
        tarjetasPropiasGastos.push(g);
      }
    }
  }

  const basePatrimonio = periodo.saldoInicialCentavos + periodo.sueldoCentavos;
  const saldoTeoricoCentavos = basePatrimonio - ejecutadosArsCentavos;
  const saldoUtilizableTotalCentavos = saldoTeoricoCentavos - pendientesArsCentavos;
  const cuartosRestantes = calcularCuartosRestantes(
    periodo.periodo,
    hoyIso ?? hoyArgentina(),
    periodo.cerrado ?? false,
  );
  const saldoPorCuartoRestanteCentavos = Math.round(
    saldoUtilizableTotalCentavos / cuartosRestantes,
  );

  const saldosRealesTotalCentavos = saldosReales.reduce((acc, s) => acc + s.montoCentavos, 0);
  const errorCalculoCentavos = saldosRealesTotalCentavos - saldoTeoricoCentavos;

  const rangos: Array<{ cuarto: 1 | 2 | 3 | 4; label: 'Q1' | 'Q2' | 'Q3' | 'Q4'; rango: string }> = [
    { cuarto: 1, label: 'Q1', rango: '1–8' },
    { cuarto: 2, label: 'Q2', rango: '9–16' },
    { cuarto: 3, label: 'Q3', rango: '17–24' },
    { cuarto: 4, label: 'Q4', rango: '25–fin' },
  ];

  const variablesPorCuarto: CuartoVariables[] = rangos.map((r, i) => {
    const gastado = variablesPorCuartoSum[i] ?? 0;
    return {
      ...r,
      gastadoCentavos: gastado,
      presupuestoCentavos: periodo.presupuestoSemanalCentavos,
      diferenciaCentavos: periodo.presupuestoSemanalCentavos - gastado,
    };
  });

  const sum = (arr: GastoInput[]) => arr.reduce((acc, g) => acc + g.precioCentavos, 0);

  return {
    periodo: periodo.periodo,
    cuartosRestantes,
    ejecutadosArsCentavos,
    pendientesArsCentavos,
    saldoTeoricoCentavos,
    saldoUtilizableTotalCentavos,
    saldoPorCuartoRestanteCentavos,
    saldosRealesTotalCentavos,
    errorCalculoCentavos,
    variablesPorCuarto,
    bloques: {
      variables: { totalCentavos: sum(variables), gastos: variables },
      fijosImpactados: { totalCentavos: sum(fijosImpactados), gastos: fijosImpactados },
      unicos: { totalCentavos: sum(unicos), gastos: unicos },
      pendientes: { totalCentavos: sum(pendientes), gastos: pendientes },
      servicios: { totalCentavos: sum(servicios), gastos: servicios },
      tarjetasTerceros: {
        totalCentavos: sum(tarjetasTercerosGastos),
        porTarjeta: agruparPorTarjeta(tarjetasTercerosGastos, tarjetasMap),
      },
      tarjetasPropias: {
        totalCentavos: sum(tarjetasPropiasGastos),
        porTarjeta: agruparPorTarjeta(tarjetasPropiasGastos, tarjetasMap),
      },
      gastosUsdTarjeta: {
        totalUsdCentavos: sum(gastosUsdGastos),
        porTarjeta: agruparPorTarjeta(gastosUsdGastos, tarjetasMap),
      },
    },
    suscripcionesMes: suscripcionesDelMes(suscripciones, periodo.periodo),
  };
}
