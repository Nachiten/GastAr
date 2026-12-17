import { describe, expect, it } from 'vitest';
import {
  anteriorPeriodo,
  calcularCuartosRestantes,
  calcularDashboard,
  cuartoDelDia,
  hoyArgentina,
  periodoActualArgentina,
  siguientePeriodo,
  suscripcionesDelMes,
  type GastoInput,
  type PeriodoInput,
  type SuscripcionInput,
  type TarjetaInput,
} from '../../src/domain/presupuesto';

describe('fechas y timezone Argentina', () => {
  it('convierte UTC de madrugada al día anterior en America/Argentina/Buenos_Aires', () => {
    // 2026-12-01 01:30 UTC es 2026-11-30 22:30 en Buenos Aires (UTC-3)
    const utcMidnightBoundary = new Date('2026-12-01T01:30:00Z');
    expect(hoyArgentina(utcMidnightBoundary)).toBe('2026-11-30');
    expect(periodoActualArgentina(utcMidnightBoundary)).toBe('2026-11');

    // 2026-12-01 03:00 UTC ya es 2026-12-01 00:00 en Buenos Aires
    const baMidnight = new Date('2026-12-01T03:00:00Z');
    expect(hoyArgentina(baMidnight)).toBe('2026-12-01');
    expect(periodoActualArgentina(baMidnight)).toBe('2026-12');
  });

  it('navega correctamente entre períodos incluyendo cambio de año', () => {
    expect(siguientePeriodo('2026-12')).toBe('2027-01');
    expect(siguientePeriodo('2026-06')).toBe('2026-07');
    expect(anteriorPeriodo('2026-01')).toBe('2025-12');
    expect(anteriorPeriodo('2026-06')).toBe('2026-05');
  });
});

describe('cuartos fijos Q1–Q4 y cuartos restantes', () => {
  it('asigna días a Q1 (1-8), Q2 (9-16), Q3 (17-24), Q4 (25-31)', () => {
    expect(cuartoDelDia(1)).toBe(1);
    expect(cuartoDelDia(8)).toBe(1);
    expect(cuartoDelDia(9)).toBe(2);
    expect(cuartoDelDia(16)).toBe(2);
    expect(cuartoDelDia(17)).toBe(3);
    expect(cuartoDelDia(24)).toBe(3);
    expect(cuartoDelDia(25)).toBe(4);
    expect(cuartoDelDia(31)).toBe(4);
  });

  it('calcula cuartos restantes para mes actual, pasado, cerrado y futuro', () => {
    expect(calcularCuartosRestantes('2026-12', '2026-12-01')).toBe(4);
    expect(calcularCuartosRestantes('2026-12', '2026-12-08')).toBe(4);
    expect(calcularCuartosRestantes('2026-12', '2026-12-09')).toBe(3);
    expect(calcularCuartosRestantes('2026-12', '2026-12-17')).toBe(2);
    expect(calcularCuartosRestantes('2026-12', '2026-12-25')).toBe(1);
    expect(calcularCuartosRestantes('2026-12', '2026-12-31')).toBe(1);

    // Mes pasado -> 1
    expect(calcularCuartosRestantes('2026-11', '2026-12-05')).toBe(1);
    // Mes cerrado -> 1 aunque sea actual o futuro
    expect(calcularCuartosRestantes('2026-12', '2026-12-05', true)).toBe(1);
    // Mes futuro -> 4
    expect(calcularCuartosRestantes('2027-01', '2026-12-28')).toBe(4);
  });
});

describe('calcularDashboard', () => {
  const periodo: PeriodoInput = {
    periodo: '2026-12',
    saldoInicialCentavos: 100_000_00, // $100.000
    sueldoCentavos: 1_000_000_00, // $1.000.000
    presupuestoSemanalCentavos: 200_000_00, // $200.000
    cerrado: false,
  };

  const tarjetas: TarjetaInput[] = [
    { id: 1, nombre: 'Visa Nacho', esTercero: false, activa: true },
    { id: 2, nombre: 'Visa Ary', esTercero: true, activa: true },
  ];

  const gastos: GastoInput[] = [
    {
      id: 1,
      periodo: '2026-12',
      precioCentavos: 50_000_00,
      dia: '2026-12-03',
      descripcion: 'Súper',
      categoria: 'Comida',
      formaPago: 'MP',
      tipo: 'variable',
      tarjetaId: null,
      estado: 'ejecutado',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: null,
    },
    {
      id: 2,
      periodo: '2026-12',
      precioCentavos: -10_000_00, // Rendimiento MP (negativo)
      dia: '2026-12-10',
      descripcion: 'Rendimiento MP',
      categoria: 'Rendimiento',
      formaPago: 'MP',
      tipo: 'variable',
      tarjetaId: null,
      estado: 'ejecutado',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: null,
    },
    {
      id: 3,
      periodo: '2026-12',
      precioCentavos: 120_000_00,
      dia: '2026-12-15',
      descripcion: 'Alquiler',
      categoria: 'Vivienda',
      formaPago: 'Santander',
      tipo: 'fijo',
      tarjetaId: null,
      estado: 'pendiente',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: 10,
    },
    {
      id: 4,
      periodo: '2026-12',
      precioCentavos: 80_000_00,
      dia: '2026-12-05',
      descripcion: 'Resumen Visa Nacho',
      categoria: 'Tarjeta',
      formaPago: 'Santander',
      tipo: 'tarjeta',
      tarjetaId: 1,
      estado: 'ejecutado',
      esEstimado: false,
      cuotaActual: 2,
      cuotaTotal: 6,
      reglaOrigenId: null,
    },
    {
      id: 5,
      periodo: '2026-12',
      precioCentavos: 40_000_00,
      dia: '2026-12-06',
      descripcion: 'Consumo Ary',
      categoria: 'Terceros',
      formaPago: 'Santander',
      tipo: 'tarjeta',
      tarjetaId: 2,
      estado: 'ejecutado',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: null,
    },
    {
      id: 6,
      periodo: '2026-12',
      precioCentavos: 99_99, // U$S 99,99 — debe excluirse de TODO cálculo ARS
      dia: '2026-12-06',
      descripcion: 'Cloudflare',
      categoria: 'Tech',
      formaPago: 'Santander',
      tipo: 'tarjeta_usd',
      tarjetaId: 1,
      estado: 'ejecutado',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: null,
    },
    {
      id: 7,
      periodo: '2026-12',
      precioCentavos: 25_00, // U$S 25,00 pendiente — también excluido de ARS
      dia: '2026-12-20',
      descripcion: 'Cursor',
      categoria: 'Tech',
      formaPago: 'Santander',
      tipo: 'tarjeta_usd',
      tarjetaId: 1,
      estado: 'pendiente',
      esEstimado: false,
      cuotaActual: null,
      cuotaTotal: null,
      reglaOrigenId: null,
    },
  ];

  it('excluye tarjeta_usd de todos los cálculos ARS y calcula conciliación y cuartos', () => {
    const dash = calcularDashboard({
      periodo,
      gastos,
      tarjetas,
      saldosReales: [
        { cuenta: 'MP', montoCentavos: 440_000_00 },
        { cuenta: 'Santander', montoCentavos: 500_000_00 },
      ],
      suscripciones: [],
      hoyIso: '2026-12-17', // Q3 -> 2 cuartos restantes (Q3 y Q4)
    });

    // Ejecutados ARS = 50.000 - 10.000 + 80.000 + 40.000 = 160.000
    expect(dash.ejecutadosArsCentavos).toBe(160_000_00);
    // Pendientes ARS = 120.000 (excluye el tarjeta_usd pendiente)
    expect(dash.pendientesArsCentavos).toBe(120_000_00);

    // Saldo teórico = 100.000 + 1.000.000 - 160.000 = 940.000
    expect(dash.saldoTeoricoCentavos).toBe(940_000_00);
    // Saldo utilizable = 940.000 - 120.000 = 820.000
    expect(dash.saldoUtilizableTotalCentavos).toBe(820_000_00);
    // Cuartos restantes en 17/12 = 2 -> 410.000 por cuarto
    expect(dash.cuartosRestantes).toBe(2);
    expect(dash.saldoPorCuartoRestanteCentavos).toBe(410_000_00);

    // Saldos reales = 940.000 -> error = 0
    expect(dash.saldosRealesTotalCentavos).toBe(940_000_00);
    expect(dash.errorCalculoCentavos).toBe(0);

    // Variables por cuarto: Q1 = 50.000, Q2 = -10.000, Q3 = 0, Q4 = 0
    expect(dash.variablesPorCuarto[0]?.gastadoCentavos).toBe(50_000_00);
    expect(dash.variablesPorCuarto[1]?.gastadoCentavos).toBe(-10_000_00);
    expect(dash.variablesPorCuarto[2]?.gastadoCentavos).toBe(0);
    expect(dash.variablesPorCuarto[3]?.gastadoCentavos).toBe(0);

    // Bloques de tarjetas separados y bloque USD informativo
    expect(dash.bloques.tarjetasPropias.totalCentavos).toBe(80_000_00);
    expect(dash.bloques.tarjetasTerceros.totalCentavos).toBe(40_000_00);
    expect(dash.bloques.gastosUsdTarjeta.totalUsdCentavos).toBe(124_99);
    expect(dash.bloques.pendientes.gastos).toHaveLength(1);
  });

  it('detecta diferencia en error de cálculo', () => {
    const dash = calcularDashboard({
      periodo,
      gastos: [],
      tarjetas: [],
      saldosReales: [{ cuenta: 'MP', montoCentavos: 1_095_000_00 }],
      suscripciones: [],
      hoyIso: '2026-12-01',
    });
    // Teórico = 1.100.000, Real = 1.095.000 -> Error = -5.000
    expect(dash.errorCalculoCentavos).toBe(-5_000_00);
  });
});

describe('suscripcionesDelMes', () => {
  it('filtra activas mensuales y anuales del mes correspondiente', () => {
    const subs: SuscripcionInput[] = [
      {
        id: 1,
        nombre: 'Spotify',
        montoCentavos: 5_000_00,
        moneda: 'ARS',
        estado: 'activa',
        frecuencia: 'mensual',
        diaRenovacion: 15,
        mesRenovacion: null,
      },
      {
        id: 2,
        nombre: 'iCloud Anual',
        montoCentavos: 29_99,
        moneda: 'USD',
        estado: 'activa',
        frecuencia: 'anual',
        diaRenovacion: 5,
        mesRenovacion: 12,
      },
      {
        id: 3,
        nombre: 'Dominio Marzo',
        montoCentavos: 12_00,
        moneda: 'USD',
        estado: 'activa',
        frecuencia: 'anual',
        diaRenovacion: 10,
        mesRenovacion: 3,
      },
      {
        id: 4,
        nombre: 'Netflix Cancelado',
        montoCentavos: 8_000_00,
        moneda: 'ARS',
        estado: 'cancelada',
        frecuencia: 'mensual',
        diaRenovacion: 1,
        mesRenovacion: null,
      },
    ];

    const res = suscripcionesDelMes(subs, '2026-12');
    expect(res.items.map((s) => s.nombre)).toEqual(['iCloud Anual', 'Spotify']);
    expect(res.totalArsCentavos).toBe(5_000_00);
    expect(res.totalUsdCentavos).toBe(29_99);
  });
});
