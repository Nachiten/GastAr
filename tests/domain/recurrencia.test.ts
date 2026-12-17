import { describe, expect, it } from 'vitest';
import {
  diasEnMes,
  generarPendientesDelMes,
  type ReglaMaestroInput,
} from '../../src/domain/recurrencia';

describe('generarPendientesDelMes', () => {
  it('calcula días en mes incluyendo años bisiestos', () => {
    expect(diasEnMes(2024, 2)).toBe(29);
    expect(diasEnMes(2026, 2)).toBe(28);
    expect(diasEnMes(2026, 12)).toBe(31);
  });

  it('genera ocurrencias semanales (todos los viernes del mes)', () => {
    const reglas: ReglaMaestroInput[] = [
      {
        id: 1,
        nombre: 'Psico',
        montoCentavos: 30_000_00,
        categoria: 'Salud',
        tipo: 'fijo',
        frecuencia: 'semanal',
        diaSemana: 5, // viernes
        diaMes: null,
        cantidadMensual: null,
        activo: true,
      },
    ];

    // Diciembre 2026: viernes son 4, 11, 18, 25
    const dic = generarPendientesDelMes('2026-12', reglas);
    expect(dic).toHaveLength(4);
    expect(dic.map((g) => g.dia)).toEqual([
      '2026-12-04',
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
    ]);
    expect(dic.map((g) => g.descripcion)).toEqual([
      'Psico 4/12',
      'Psico 11/12',
      'Psico 18/12',
      'Psico 25/12',
    ]);
    expect(dic.every((g) => g.formaPago === 'MP' && g.estado === 'pendiente' && !g.esEstimado)).toBe(
      true,
    );

    // Enero 2027: viernes son 1, 8, 15, 22, 29 (5 viernes)
    const ene = generarPendientesDelMes('2027-01', reglas);
    expect(ene).toHaveLength(5);
  });

  it('genera mensuales ajustando al último día si diaMes excede el mes', () => {
    const reglas: ReglaMaestroInput[] = [
      {
        id: 2,
        nombre: 'Alquiler',
        montoCentavos: 500_000_00,
        categoria: 'Vivienda',
        tipo: 'fijo',
        frecuencia: 'mensual',
        diaSemana: null,
        diaMes: 31,
        cantidadMensual: null,
        activo: true,
      },
    ];

    const feb = generarPendientesDelMes('2026-02', reglas);
    expect(feb).toHaveLength(1);
    expect(feb[0]?.dia).toBe('2026-02-28');
    expect(feb[0]?.descripcion).toBe('Alquiler');
  });

  it('genera cantidad_fija sin fecha fija obligatoria e ignora inactivos', () => {
    const reglas: ReglaMaestroInput[] = [
      {
        id: 3,
        nombre: 'Limpieza',
        montoCentavos: 25_000_00,
        categoria: 'Hogar',
        tipo: 'fijo',
        frecuencia: 'cantidad_fija',
        diaSemana: null,
        diaMes: null,
        cantidadMensual: 2,
        activo: true,
      },
      {
        id: 4,
        nombre: 'Gimnasio viejo',
        montoCentavos: 20_000_00,
        categoria: 'Salud',
        tipo: 'fijo',
        frecuencia: 'mensual',
        diaSemana: null,
        diaMes: 5,
        cantidadMensual: null,
        activo: false,
      },
    ];

    const res = generarPendientesDelMes('2026-12', reglas);
    expect(res).toHaveLength(2);
    expect(res.every((g) => g.dia === null && g.descripcion === 'Limpieza')).toBe(true);
  });

  it('genera servicios estimados usando el último monto real del mes anterior o el monto base', () => {
    const reglas: ReglaMaestroInput[] = [
      {
        id: 10,
        nombre: 'Luz Edenor',
        montoCentavos: 40_000_00,
        categoria: 'Servicios',
        tipo: 'servicio',
        frecuencia: 'mensual',
        diaSemana: null,
        diaMes: 15,
        cantidadMensual: null,
        activo: true,
      },
      {
        id: 11,
        nombre: 'Gas Metrogas',
        montoCentavos: 18_000_00,
        categoria: 'Servicios',
        tipo: 'servicio',
        frecuencia: 'mensual',
        diaSemana: null,
        diaMes: 20,
        cantidadMensual: null,
        activo: true,
      },
    ];

    const ultimos = new Map<number, number>([[10, 52_300_00]]);
    const res = generarPendientesDelMes('2026-12', reglas, ultimos);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({
      descripcion: 'Luz Edenor',
      precioCentavos: 52_300_00,
      esEstimado: true,
      reglaOrigenId: 10,
    });
    expect(res[1]).toMatchObject({
      descripcion: 'Gas Metrogas',
      precioCentavos: 18_000_00,
      esEstimado: true,
      reglaOrigenId: 11,
    });
  });
});
