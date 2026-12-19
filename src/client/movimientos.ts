import {
  cuartoDelDia,
  type CuartoVariables,
  type DashboardCalculado,
  type DesgloseTarjeta,
  type GastoInput,
} from '../domain/presupuesto';

export type CuartoNum = 1 | 2 | 3 | 4;
export type FiltroCuarto = CuartoNum | 'all';
export const ALL_CUARTOS: readonly CuartoNum[] = [1, 2, 3, 4];

export type BloqueKey =
  | 'variables'
  | 'pendientes'
  | 'fijosImpactados'
  | 'unicos'
  | 'servicios'
  | 'tarjetasPropias'
  | 'tarjetasTerceros'
  | 'gastosUsdTarjeta';

export type BloqueKind = 'variables' | 'simple' | 'tarjetas';

export interface BloqueMeta {
  key: BloqueKey;
  label: string;
  shortLabel: string;
  kind: BloqueKind;
  esUsd?: boolean;
}

export const BLOQUES_META: readonly BloqueMeta[] = [
  { key: 'variables', label: 'Variables', shortLabel: 'Variables', kind: 'variables' },
  { key: 'pendientes', label: 'Pendientes (no impactados)', shortLabel: 'Pendientes', kind: 'simple' },
  { key: 'fijosImpactados', label: 'Fijos impactados', shortLabel: 'Fijos', kind: 'simple' },
  { key: 'unicos', label: 'Únicos', shortLabel: 'Únicos', kind: 'simple' },
  { key: 'servicios', label: 'Servicios', shortLabel: 'Servicios', kind: 'simple' },
  { key: 'tarjetasPropias', label: 'Tarjetas propias', shortLabel: 'T. Propias', kind: 'tarjetas' },
  { key: 'tarjetasTerceros', label: 'Tarjetas de terceros', shortLabel: 'T. Terceros', kind: 'tarjetas' },
  { key: 'gastosUsdTarjeta', label: 'Gastos USD tarjeta', shortLabel: 'USD', kind: 'tarjetas', esUsd: true },
];

export type BloqueVista =
  | {
      key: 'variables';
      label: string;
      shortLabel: string;
      kind: 'variables';
      esUsd: false;
      count: number;
      totalCentavos: number;
      gastos: GastoInput[];
      selectedQ: FiltroCuarto;
      presupuestoCentavos: number;
      cuartoMeta: CuartoVariables | null;
    }
  | {
      key: 'pendientes' | 'fijosImpactados' | 'unicos' | 'servicios';
      label: string;
      shortLabel: string;
      kind: 'simple';
      esUsd: false;
      count: number;
      totalCentavos: number;
      gastos: GastoInput[];
    }
  | {
      key: 'tarjetasPropias' | 'tarjetasTerceros' | 'gastosUsdTarjeta';
      label: string;
      shortLabel: string;
      kind: 'tarjetas';
      esUsd: boolean;
      count: number;
      totalCentavos: number;
      porTarjeta: DesgloseTarjeta[];
    };

export interface CuartoComparacion {
  meta: CuartoVariables;
  todos: GastoInput[];
  gastos: GastoInput[];
  totalCentavos: number;
}

export function cuartoDeGasto(g: GastoInput): CuartoNum {
  const diaNum = g.dia ? Number(g.dia.slice(8, 10)) : 1;
  return cuartoDelDia(diaNum);
}

export function matchesFiltroGasto(g: GastoInput, filtroLower: string): boolean {
  if (!filtroLower) return true;
  return (
    g.descripcion.toLowerCase().includes(filtroLower) ||
    g.categoria.toLowerCase().includes(filtroLower) ||
    g.formaPago.toLowerCase().includes(filtroLower)
  );
}

function matchesCuarto(g: GastoInput, selectedQ: FiltroCuarto): boolean {
  return selectedQ === 'all' || cuartoDeGasto(g) === selectedQ;
}

function sumCentavos(gastos: GastoInput[]): number {
  return gastos.reduce((acc, g) => acc + g.precioCentavos, 0);
}

export function getBloqueCount(
  dashboard: DashboardCalculado,
  key: BloqueKey,
  selectedQ: FiltroCuarto = 'all',
): number {
  const bloque = dashboard.bloques[key];
  if ('gastos' in bloque) {
    return selectedQ === 'all'
      ? bloque.gastos.length
      : bloque.gastos.filter((g) => matchesCuarto(g, selectedQ)).length;
  }
  return bloque.porTarjeta.reduce(
    (acc, t) =>
      acc +
      (selectedQ === 'all'
        ? t.gastos.length
        : t.gastos.filter((g) => matchesCuarto(g, selectedQ)).length),
    0,
  );
}

export function defaultBloquesActivos(
  dashboard: DashboardCalculado,
  selectedQ: FiltroCuarto = 'all',
): BloqueKey[] {
  const conMov = BLOQUES_META.filter((m) => getBloqueCount(dashboard, m.key, selectedQ) > 0).map(
    (m) => m.key,
  );
  return conMov.length > 0 ? conMov : BLOQUES_META.map((m) => m.key);
}

export function buildBloquesPorVista(params: {
  dashboard: DashboardCalculado;
  selectedBloques: readonly BloqueKey[];
  selectedQ: FiltroCuarto;
  filtro: string;
}): BloqueVista[] {
  const { dashboard, selectedBloques, selectedQ, filtro } = params;
  const filtroLower = filtro.trim().toLowerCase();
  const hasFiltro = filtroLower.length > 0;
  const selectedSet = new Set(selectedBloques);

  const result: BloqueVista[] = [];

  const effectiveQ: FiltroCuarto = hasFiltro ? 'all' : selectedQ;

  for (const meta of BLOQUES_META) {
    if (!hasFiltro && !selectedSet.has(meta.key)) continue;

    if (meta.key === 'variables') {
      const base = dashboard.bloques.variables.gastos;
      const porQ = effectiveQ === 'all' ? base : base.filter((g) => matchesCuarto(g, effectiveQ));
      const gastos = hasFiltro ? porQ.filter((g) => matchesFiltroGasto(g, filtroLower)) : porQ;

      if (hasFiltro && gastos.length === 0) continue;

      const cuartoMeta =
        effectiveQ === 'all'
          ? null
          : (dashboard.variablesPorCuarto.find((c) => c.cuarto === effectiveQ) ?? null);
      const presupuestoCentavos =
        cuartoMeta !== null
          ? cuartoMeta.presupuestoCentavos
          : dashboard.variablesPorCuarto.reduce((acc, c) => acc + c.presupuestoCentavos, 0);

      result.push({
        key: 'variables',
        label: meta.label,
        shortLabel: meta.shortLabel,
        kind: 'variables',
        esUsd: false,
        count: gastos.length,
        totalCentavos: sumCentavos(gastos),
        gastos,
        selectedQ: effectiveQ,
        presupuestoCentavos,
        cuartoMeta,
      });
      continue;
    }

    if (
      meta.key === 'pendientes' ||
      meta.key === 'fijosImpactados' ||
      meta.key === 'unicos' ||
      meta.key === 'servicios'
    ) {
      const base = dashboard.bloques[meta.key].gastos;
      const porQ = effectiveQ === 'all' ? base : base.filter((g) => matchesCuarto(g, effectiveQ));
      const gastos = hasFiltro ? porQ.filter((g) => matchesFiltroGasto(g, filtroLower)) : porQ;

      if (hasFiltro && gastos.length === 0) continue;

      result.push({
        key: meta.key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        kind: 'simple',
        esUsd: false,
        count: gastos.length,
        totalCentavos: sumCentavos(gastos),
        gastos,
      });
      continue;
    }

    const basePorTarjeta = dashboard.bloques[meta.key].porTarjeta;
    const porTarjeta: DesgloseTarjeta[] =
      hasFiltro || effectiveQ !== 'all'
        ? basePorTarjeta
            .map((t) => {
              const gastos = t.gastos.filter(
                (g) =>
                  matchesCuarto(g, effectiveQ) &&
                  (!hasFiltro || matchesFiltroGasto(g, filtroLower)),
              );
              return { ...t, gastos, totalCentavos: sumCentavos(gastos) };
            })
            .filter((t) => t.gastos.length > 0)
        : basePorTarjeta;

    const count = porTarjeta.reduce((acc, t) => acc + t.gastos.length, 0);
    if (hasFiltro && count === 0) continue;

    result.push({
      key: meta.key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      kind: 'tarjetas',
      esUsd: Boolean(meta.esUsd),
      count,
      totalCentavos: porTarjeta.reduce((acc, t) => acc + t.totalCentavos, 0),
      porTarjeta,
    });
  }

  return result;
}

export function buildCuartosComparacion(params: {
  dashboard: DashboardCalculado;
  selectedQs: readonly CuartoNum[];
  filtro: string;
}): CuartoComparacion[] {
  const { dashboard, selectedQs, filtro } = params;
  const filtroLower = filtro.trim().toLowerCase();
  const hasFiltro = filtroLower.length > 0;
  const selectedSet = new Set(selectedQs);

  const porQ: Record<CuartoNum, GastoInput[]> = { 1: [], 2: [], 3: [], 4: [] };
  for (const g of dashboard.bloques.variables.gastos) {
    porQ[cuartoDeGasto(g)].push(g);
  }

  const result: CuartoComparacion[] = [];
  for (const meta of dashboard.variablesPorCuarto) {
    if (!hasFiltro && !selectedSet.has(meta.cuarto)) continue;
    const todos = porQ[meta.cuarto];
    const gastos = hasFiltro ? todos.filter((g) => matchesFiltroGasto(g, filtroLower)) : todos;
    if (hasFiltro && gastos.length === 0) continue;

    result.push({
      meta,
      todos,
      gastos,
      totalCentavos: hasFiltro ? sumCentavos(gastos) : meta.gastadoCentavos,
    });
  }

  return result;
}
