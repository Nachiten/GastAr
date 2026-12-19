import { describe, expect, it } from 'vitest';
import {
  calcularDashboard,
  type GastoInput,
  type PeriodoInput,
  type TarjetaInput,
} from '../../src/domain/presupuesto';
import {
  ALL_CUARTOS,
  BLOQUES_META,
  buildBloquesPorVista,
  buildCuartosComparacion,
  defaultBloquesActivos,
  getBloqueCount,
} from '../../src/client/movimientos';

const PERIODO: PeriodoInput = {
  periodo: '2026-03',
  saldoInicialCentavos: 100_000_00,
  sueldoCentavos: 500_000_00,
  presupuestoSemanalCentavos: 200_000_00,
};

const TARJETAS: TarjetaInput[] = [
  { id: 1, nombre: 'Visa Nacho', esTercero: false, activa: true },
  { id: 2, nombre: 'Amex Nacho', esTercero: false, activa: true },
  { id: 3, nombre: 'Visa Ary', esTercero: true, activa: true },
];

function makeGasto(overrides: Partial<GastoInput> & { id: number }): GastoInput {
  return {
    periodo: '2026-03',
    precioCentavos: 10_000_00,
    dia: '2026-03-05',
    descripcion: 'Gasto',
    categoria: 'General',
    formaPago: 'MP',
    tipo: 'variable',
    tarjetaId: null,
    estado: 'ejecutado',
    esEstimado: false,
    cuotaActual: null,
    cuotaTotal: null,
    reglaOrigenId: null,
    ...overrides,
  };
}

function makeDashboard(gastos: GastoInput[]) {
  return calcularDashboard({
    periodo: PERIODO,
    gastos,
    tarjetas: TARJETAS,
    saldosReales: [],
    suscripciones: [],
    hoyIso: '2026-03-10',
  });
}

describe('movimientos helpers', () => {
  const gastosEjemplo: GastoInput[] = [
    makeGasto({ id: 1, dia: '2026-03-03', descripcion: 'Café Q1', categoria: 'Salidas', precioCentavos: 5_000_00 }),
    makeGasto({ id: 2, dia: '2026-03-11', descripcion: 'Super Q2', categoria: 'Súper', precioCentavos: 30_000_00 }),
    makeGasto({ id: 3, dia: '2026-03-15', descripcion: 'Café Q2', categoria: 'Salidas', precioCentavos: 4_000_00 }),
    makeGasto({ id: 4, dia: '2026-03-26', descripcion: 'Farmacia Q4', categoria: 'Salud', precioCentavos: 12_000_00 }),
    makeGasto({ id: 5, dia: '2026-03-05', tipo: 'fijo', estado: 'pendiente', descripcion: 'Alquiler', precioCentavos: 150_000_00 }),
    makeGasto({ id: 6, dia: '2026-03-12', tipo: 'tarjeta', tarjetaId: 1, estado: 'pendiente', descripcion: 'Café tarjeta', precioCentavos: 8_000_00 }),
    makeGasto({ id: 7, dia: '2026-03-04', tipo: 'tarjeta', tarjetaId: 1, estado: 'ejecutado', descripcion: 'Ropa', precioCentavos: 25_000_00 }),
    makeGasto({ id: 8, dia: '2026-03-14', tipo: 'tarjeta', tarjetaId: 2, estado: 'ejecutado', descripcion: 'Librería', precioCentavos: 15_000_00 }),
    makeGasto({ id: 9, dia: '2026-03-20', tipo: 'tarjeta_usd', tarjetaId: 1, estado: 'ejecutado', descripcion: 'ChatGPT', precioCentavos: 20_00 }),
  ];

  it('defaultBloquesActivos devuelve solo bloques con movimientos y los 8 si el período está vacío', () => {
    const dash = makeDashboard(gastosEjemplo);
    expect(defaultBloquesActivos(dash)).toEqual([
      'variables',
      'pendientes',
      'tarjetasPropias',
      'gastosUsdTarjeta',
    ]);
    expect(getBloqueCount(dash, 'tarjetasPropias')).toBe(3);
    expect(getBloqueCount(dash, 'fijosImpactados')).toBe(0);

    const vacio = makeDashboard([]);
    expect(defaultBloquesActivos(vacio)).toEqual(BLOQUES_META.map((m) => m.key));
  });

  it('buildBloquesPorVista respeta orden, selectedQ mensual vs semanal, pendientes y tarjetas', () => {
    const dash = makeDashboard(gastosEjemplo);

    const vistaAll = buildBloquesPorVista({
      dashboard: dash,
      selectedBloques: ['tarjetasPropias', 'variables', 'pendientes'],
      selectedQ: 'all',
      filtro: '',
    });

    expect(vistaAll.map((b) => b.key)).toEqual(['variables', 'pendientes', 'tarjetasPropias']);

    const varsAll = vistaAll[0]!;
    expect(varsAll.kind).toBe('variables');
    if (varsAll.kind === 'variables') {
      expect(varsAll.selectedQ).toBe('all');
      expect(varsAll.count).toBe(4);
      expect(varsAll.totalCentavos).toBe(51_000_00);
      expect(varsAll.presupuestoCentavos).toBe(800_000_00); // 4 x 200.000
      expect(varsAll.cuartoMeta).toBeNull();
    }

    const pend = vistaAll[1]!;
    expect(pend.count).toBe(2); // Alquiler + Café tarjeta pendiente
    expect(pend.totalCentavos).toBe(158_000_00);

    const tPropias = vistaAll[2]!;
    expect(tPropias.kind).toBe('tarjetas');
    if (tPropias.kind === 'tarjetas') {
      expect(tPropias.count).toBe(3);
      expect(tPropias.totalCentavos).toBe(48_000_00);
      expect(tPropias.porTarjeta).toHaveLength(2);
    }

    const vistaQ2 = buildBloquesPorVista({
      dashboard: dash,
      selectedBloques: ['variables', 'pendientes', 'tarjetasPropias'],
      selectedQ: 2,
      filtro: '   ',
    });
    const varsQ2 = vistaQ2[0]!;
    if (varsQ2.kind === 'variables') {
      expect(varsQ2.selectedQ).toBe(2);
      expect(varsQ2.count).toBe(2);
      expect(varsQ2.totalCentavos).toBe(34_000_00);
      expect(varsQ2.presupuestoCentavos).toBe(200_000_00);
      expect(varsQ2.cuartoMeta?.label).toBe('Q2');
    }

    // Q2 también filtra pendientes y tarjetas
    const pendQ2 = vistaQ2[1]!;
    expect(pendQ2.count).toBe(1); // solo Café tarjeta (día 12), excluye Alquiler (día 5)
    expect(pendQ2.totalCentavos).toBe(8_000_00);

    const tPropiasQ2 = vistaQ2[2]!;
    expect(tPropiasQ2.kind).toBe('tarjetas');
    if (tPropiasQ2.kind === 'tarjetas') {
      expect(tPropiasQ2.count).toBe(2); // Café tarjeta (12) + Librería (14)
      expect(tPropiasQ2.totalCentavos).toBe(23_000_00);
      expect(tPropiasQ2.porTarjeta).toHaveLength(2);
    }

    expect(getBloqueCount(dash, 'pendientes', 2)).toBe(1);
    expect(getBloqueCount(dash, 'tarjetasPropias', 2)).toBe(2);
    expect(getBloqueCount(dash, 'gastosUsdTarjeta', 2)).toBe(0);
    expect(getBloqueCount(dash, 'gastosUsdTarjeta', 3)).toBe(1);
  });

  it('buildBloquesPorVista con filtro ignora selectedBloques y selectedQ y recalcula totales de tarjeta', () => {
    const dash = makeDashboard(gastosEjemplo);

    const vista = buildBloquesPorVista({
      dashboard: dash,
      selectedBloques: ['fijosImpactados'], // ignorado con filtro
      selectedQ: 4, // ignorado con filtro
      filtro: '  café ',
    });

    expect(vista.map((b) => b.key)).toEqual(['variables', 'pendientes', 'tarjetasPropias']);

    const vars = vista[0]!;
    if (vars.kind === 'variables') {
      expect(vars.selectedQ).toBe('all');
      expect(vars.count).toBe(2); // Q1 y Q2
      expect(vars.totalCentavos).toBe(9_000_00);
    }

    const tPropias = vista[2]!;
    if (tPropias.kind === 'tarjetas') {
      expect(tPropias.count).toBe(1);
      expect(tPropias.totalCentavos).toBe(8_000_00);
      expect(tPropias.porTarjeta).toHaveLength(1);
      expect(tPropias.porTarjeta[0]!.nombre).toBe('Visa Nacho');
      expect(tPropias.porTarjeta[0]!.totalCentavos).toBe(8_000_00);
    }
  });

  it('buildCuartosComparacion soporta todos los Q, subconjunto y filtro activo', () => {
    const dash = makeDashboard(gastosEjemplo);

    const todos = buildCuartosComparacion({
      dashboard: dash,
      selectedQs: ALL_CUARTOS,
      filtro: '',
    });
    expect(todos.map((c) => c.meta.cuarto)).toEqual([1, 2, 3, 4]);
    expect(todos.map((c) => c.gastos.length)).toEqual([1, 2, 0, 1]);

    const sub = buildCuartosComparacion({
      dashboard: dash,
      selectedQs: [4, 2],
      filtro: '',
    });
    expect(sub.map((c) => c.meta.cuarto)).toEqual([2, 4]);
    expect(sub[0]!.totalCentavos).toBe(34_000_00);

    const filtrado = buildCuartosComparacion({
      dashboard: dash,
      selectedQs: [3], // ignorado cuando hay filtro
      filtro: 'café',
    });
    expect(filtrado.map((c) => c.meta.cuarto)).toEqual([1, 2]);
    expect(filtrado[1]!.gastos).toHaveLength(1);
    expect(filtrado[1]!.totalCentavos).toBe(4_000_00);
  });
});
