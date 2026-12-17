import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/server/index';
import type { Env } from '../../src/server/types';
import { createTestD1 } from '../server/d1-shim';

/**
 * Test E2E de paridad contra `inbox/gastos modified.xlsx` (hoja Diciembre 2026)
 * usando el snapshot local `.wrangler/backups/gastar-e2e-ref-2026-12-17.json`.
 * Se omite automáticamente en clones limpios donde no existe el backup local.
 */
const BACKUP_PATH = join(
  process.cwd(),
  '.wrangler',
  'backups',
  'gastar-e2e-ref-2026-12-17.json',
);

interface BackupDump {
  periodos: Array<{
    user_email: string;
    periodo: string;
    saldo_inicial_centavos: number;
    sueldo_centavos: number;
    presupuesto_semanal_centavos: number;
  }>;
  tarjetas: Array<{ id: number; nombre: string; es_tercero: number }>;
  categorias: Array<{ nombre: string }>;
  templates_carga_rapida: Array<{
    label: string;
    descripcion: string;
    categoria: string;
    forma_pago: string;
    tipo: string;
    es_negativo: number;
  }>;
  gastos_fijos_maestro: Array<{
    id: number;
    nombre: string;
    monto_centavos: number;
    categoria: string;
    tipo: string;
    frecuencia: string;
    dia_semana: number | null;
    dia_mes: number | null;
    cantidad_mensual: number | null;
    activo: number;
  }>;
  suscripciones: Array<{
    nombre: string;
    monto_centavos: number;
    moneda: string;
    estado: string;
    frecuencia: string;
    dia_renovacion: number;
    mes_renovacion: number | null;
  }>;
  gastos: Array<{
    periodo: string;
    precio_centavos: number;
    dia: string | null;
    descripcion: string;
    categoria: string;
    forma_pago: string;
    tipo: string;
    tarjeta_id: number | null;
    estado: string;
    es_estimado: number;
    cuota_actual: number | null;
    cuota_total: number | null;
    regla_origen_id: number | null;
  }>;
  saldos_reales: Array<{ periodo: string; cuenta: string; monto_centavos: number }>;
}

describe.skipIf(!existsSync(BACKUP_PATH))('E2E paridad Excel (gastos modified.xlsx vs API)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reproduce al centavo los 20 KPIs y bloques de Diciembre 2026 pasando por la API completa', async () => {
    // Fijar fecha de negocio al 17/12/2026 en Argentina (Q3 -> 2 cuartos restantes)
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T21:00:00Z'));

    const dump = JSON.parse(readFileSync(BACKUP_PATH, 'utf-8')) as BackupDump;
    const { db } = createTestD1();
    const email = dump.periodos[0]?.user_email ?? 'nacho@example.com';
    const env: Env = { DB: db, DEV_USER_EMAIL: email, ALLOWED_EMAILS: email };

    async function post(path: string, body: unknown, method = 'POST') {
      const res = await app.request(
        `http://localhost:5173${path}`,
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        env,
      );
      expect(res.status, `${method} ${path} falló`).toBeLessThan(300);
      return (await res.json()) as Record<string, unknown>;
    }

    // 1. Período
    for (const p of dump.periodos) {
      await post('/api/periodos', {
        periodo: p.periodo,
        saldoInicialCentavos: p.saldo_inicial_centavos,
        sueldoCentavos: p.sueldo_centavos,
        presupuestoSemanalCentavos: p.presupuesto_semanal_centavos,
      });
    }

    // 2. Tarjetas (mapear IDs)
    const tarjetaIdMap = new Map<number, number>();
    for (const t of dump.tarjetas) {
      const res = (await post('/api/config/tarjetas', {
        nombre: t.nombre,
        esTercero: Boolean(t.es_tercero),
      })) as { tarjeta: { id: number } };
      tarjetaIdMap.set(t.id, res.tarjeta.id);
    }

    // 3. Categorías y Templates
    for (const c of dump.categorias) {
      await post('/api/config/categorias', { nombre: c.nombre });
    }
    for (const tpl of dump.templates_carga_rapida) {
      await post('/api/config/templates', {
        label: tpl.label,
        descripcion: tpl.descripcion,
        categoria: tpl.categoria,
        formaPago: tpl.forma_pago,
        tipo: tpl.tipo,
        esNegativo: Boolean(tpl.es_negativo),
      });
    }

    // 4. Maestro y Suscripciones
    const reglaIdMap = new Map<number, number>();
    for (const m of dump.gastos_fijos_maestro) {
      const res = (await post('/api/config/maestro', {
        nombre: m.nombre,
        montoCentavos: m.monto_centavos,
        categoria: m.categoria,
        tipo: m.tipo,
        frecuencia: m.frecuencia,
        diaSemana: m.dia_semana,
        diaMes: m.dia_mes,
        cantidadMensual: m.cantidad_mensual,
        activo: Boolean(m.activo),
      })) as { item: { id: number } };
      reglaIdMap.set(m.id, res.item.id);
    }
    for (const s of dump.suscripciones) {
      await post('/api/config/suscripciones', {
        nombre: s.nombre,
        montoCentavos: s.monto_centavos,
        moneda: s.moneda,
        estado: s.estado,
        frecuencia: s.frecuencia,
        diaRenovacion: s.dia_renovacion,
        mesRenovacion: s.mes_renovacion,
      });
    }

    // 5. Gastos y Saldos Reales
    for (const g of dump.gastos) {
      await post('/api/gastos', {
        periodo: g.periodo,
        precioCentavos: g.precio_centavos,
        dia: g.dia,
        descripcion: g.descripcion,
        categoria: g.categoria,
        formaPago: g.forma_pago,
        tipo: g.tipo,
        tarjetaId: g.tarjeta_id !== null ? (tarjetaIdMap.get(g.tarjeta_id) ?? null) : null,
        estado: g.estado,
        esEstimado: Boolean(g.es_estimado),
        cuotaActual: g.cuota_actual,
        cuotaTotal: g.cuota_total,
        reglaOrigenId:
          g.regla_origen_id !== null ? (reglaIdMap.get(g.regla_origen_id) ?? null) : null,
      });
    }
    for (const sr of dump.saldos_reales) {
      await post(
        `/api/periodos/${sr.periodo}/saldos-reales`,
        { cuenta: sr.cuenta, montoCentavos: sr.monto_centavos },
        'PUT',
      );
    }

    // 6. Contrastar respuesta real del Dashboard contra los totales de `gastos modified.xlsx`
    const dashRes = await app.request('http://localhost:5173/api/periodos/2026-12/dashboard', {}, env);
    expect(dashRes.status).toBe(200);
    const { dashboard, categorias, templates } = (await dashRes.json()) as {
      dashboard: {
        ejecutadosArsCentavos: number;
        pendientesArsCentavos: number;
        saldoTeoricoCentavos: number;
        saldosRealesTotalCentavos: number;
        errorCalculoCentavos: number;
        saldoUtilizableTotalCentavos: number;
        cuartosRestantes: number;
        saldoPorCuartoRestanteCentavos: number;
        variablesPorCuarto: Array<{ gastadoCentavos: number }>;
        bloques: {
          variables: { totalCentavos: number };
          fijosImpactados: { totalCentavos: number };
          unicos: { totalCentavos: number };
          servicios: { totalCentavos: number };
          tarjetasPropias: { totalCentavos: number };
          tarjetasTerceros: { totalCentavos: number };
          gastosUsdTarjeta: { totalUsdCentavos: number };
        };
        suscripcionesMes: { totalUsdCentavos: number; totalArsCentavos: number };
      };
      categorias: unknown[];
      templates: unknown[];
    };

    expect(categorias).toHaveLength(9);
    expect(templates).toHaveLength(8);
    expect(dashboard.ejecutadosArsCentavos).toBe(192_816_184); // U14 = $ 1.928.161,84
    expect(dashboard.pendientesArsCentavos).toBe(75_000_000); // U24 = $ 750.000
    expect(dashboard.saldoTeoricoCentavos).toBe(132_183_816); // U17 = $ 1.321.838,16
    expect(dashboard.saldosRealesTotalCentavos).toBe(132_183_816); // U20+U32+U33+U34
    expect(dashboard.errorCalculoCentavos).toBe(0); // U35 = $ 0
    expect(dashboard.saldoUtilizableTotalCentavos).toBe(57_183_816); // U27 = $ 571.838,16
    expect(dashboard.cuartosRestantes).toBe(2); // U29 = 2
    expect(dashboard.saldoPorCuartoRestanteCentavos).toBe(28_591_908); // U30 = $ 285.919,08
    expect(dashboard.bloques.variables.totalCentavos).toBe(1_365_154); // U6
    expect(dashboard.bloques.fijosImpactados.totalCentavos).toBe(50_000_000); // U7
    expect(dashboard.bloques.unicos.totalCentavos).toBe(75_525_640); // U8
    expect(dashboard.bloques.servicios.totalCentavos).toBe(25_000_000); // U9
    expect(dashboard.bloques.tarjetasPropias.totalCentavos).toBe(28_105_390); // U10
    expect(dashboard.bloques.tarjetasTerceros.totalCentavos).toBe(12_820_000); // U11
    expect(dashboard.bloques.gastosUsdTarjeta.totalUsdCentavos).toBe(299); // U13 = U$S 2,99
    expect(dashboard.suscripcionesMes.totalUsdCentavos).toBe(1_616); // Z20 = U$S 16,16
    expect(dashboard.suscripcionesMes.totalArsCentavos).toBe(0); // Z21 = $ 0
    expect(dashboard.variablesPorCuarto.map((q) => q.gastadoCentavos)).toEqual([
      -383_450, // Z25 (Q1)
      1_962_808, // Z26 (Q2)
      -214_204, // Z27 (Q3)
      0, // Z28 (Q4)
    ]);
  });
});
