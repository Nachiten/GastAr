import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { app } from '../../src/server/index';
import type { Env } from '../../src/server/types';
import { createTestD1 } from './d1-shim';

describe('API Hono + D1 (integración)', () => {
  let db: D1Database;
  let sqlite: DatabaseSync;

  beforeEach(() => {
    const created = createTestD1();
    db = created.db;
    sqlite = created.sqlite;
  });

  function envFor(
    email: string,
    overrides: Partial<Env> = {},
  ): Env {
    return {
      DB: db,
      DEV_USER_EMAIL: email,
      ALLOWED_EMAILS: 'nacho@test.com,ary@test.com',
      ...overrides,
    };
  }

  async function req(
    path: string,
    opts: {
      method?: string;
      body?: unknown;
      env?: Env;
      urlBase?: string;
      headers?: Record<string, string>;
    } = {},
  ) {
    const url = `${opts.urlBase ?? 'http://localhost:5173'}${path}`;
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    let bodyStr: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyStr = JSON.stringify(opts.body);
    }
    return app.request(
      url,
      { method: opts.method ?? 'GET', headers, body: bodyStr },
      opts.env ?? envFor('nacho@test.com'),
    );
  }

  describe('autenticación y allowlist', () => {
    it('rechaza con 403 si el email no está en ALLOWED_EMAILS', async () => {
      const res = await req('/api/health', {
        env: envFor('intruso@test.com'),
      });
      expect(res.status).toBe(403);
    });

    it('bloquea bypass DEV_USER_EMAIL si CF_ACCESS_AUD está configurado', async () => {
      const res = await req('/api/health', {
        env: envFor('nacho@test.com', {
          CF_ACCESS_AUD: 'aud-prod-123',
          CF_ACCESS_TEAM_DOMAIN: 'equipo.cloudflareaccess.com',
        }),
      });
      expect(res.status).toBe(401);
    });

    it('bloquea bypass DEV_USER_EMAIL si el host no es localhost ni 127.0.0.1', async () => {
      const res = await req('/api/health', {
        urlBase: 'https://gastar.workers.dev',
        env: envFor('nacho@test.com'),
      });
      expect(res.status).toBe(401);
    });

    it('permite 127.0.0.1 en desarrollo local sin CF_ACCESS_AUD', async () => {
      const res = await req('/api/health', {
        urlBase: 'http://127.0.0.1:5173',
        env: envFor('nacho@test.com'),
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, userEmail: 'nacho@test.com' });
    });
  });

  describe('aislamiento multi-usuario', () => {
    it('aísla períodos, tarjetas y gastos entre dos user_email', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      // Usuario A crea período, tarjeta y gasto
      const pA = await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 100_000_00, sueldoCentavos: 500_000_00 },
      });
      expect(pA.status).toBe(201);

      const tA = await req('/api/config/tarjetas', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Visa Nacho', esTercero: false },
      });
      const { tarjeta: tarjetaA } = (await tA.json()) as { tarjeta: { id: number } };

      const gA = await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 25_000_00,
          descripcion: 'Café Nacho',
          tipo: 'variable',
          estado: 'ejecutado',
        },
      });
      const { gasto: gastoA } = (await gA.json()) as { gasto: { id: number } };

      // Usuario B no ve los períodos ni gastos de A
      const listPeriodosB = await req('/api/periodos', { env: envB });
      expect(((await listPeriodosB.json()) as { periodos: unknown[] }).periodos).toHaveLength(0);

      const dashB = await req('/api/periodos/2026-12/dashboard', { env: envB });
      expect(dashB.status).toBe(404);

      // Usuario B no puede editar ni borrar el gasto de A
      const patchGastoA = await req(`/api/gastos/${gastoA.id}`, {
        method: 'PATCH',
        env: envB,
        body: { descripcion: 'Hackeado' },
      });
      expect(patchGastoA.status).toBe(404);

      const delGastoA = await req(`/api/gastos/${gastoA.id}`, {
        method: 'DELETE',
        env: envB,
      });
      expect(delGastoA.status).toBe(404);

      // Usuario B crea su propio 2026-12 y no puede usar la tarjeta de A
      await req('/api/periodos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 300_000_00 },
      });
      const crossCard = await req('/api/gastos', {
        method: 'POST',
        env: envB,
        body: {
          periodo: '2026-12',
          precioCentavos: 10_000_00,
          descripcion: 'Intento tarjeta ajena',
          tipo: 'tarjeta',
          tarjetaId: tarjetaA.id,
          estado: 'ejecutado',
        },
      });
      expect(crossCard.status).toBe(404);
    });
  });

  describe('invariantes de gastos (cuotas y tarjetas)', () => {
    beforeEach(async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 1_000_000_00 },
      });
    });

    it('rechaza cuota_actual, cuota_total o tarjetaId en gastos no-tarjeta (POST y PATCH)', async () => {
      const conCuota = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 15_000_00,
          descripcion: 'Súper',
          tipo: 'variable',
          estado: 'ejecutado',
          cuotaActual: 1,
          cuotaTotal: 3,
        },
      });
      expect(conCuota.status).toBe(400);

      const conTarjeta = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 15_000_00,
          descripcion: 'Súper',
          tipo: 'unico',
          estado: 'ejecutado',
          tarjetaId: 1,
        },
      });
      expect(conTarjeta.status).toBe(400);

      const tarjetaSinId = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 15_000_00,
          descripcion: 'Resumen',
          tipo: 'tarjeta',
          estado: 'ejecutado',
        },
      });
      expect(tarjetaSinId.status).toBe(400);

      // Crear variable válido e intentar agregarle cuota vía PATCH
      const ok = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 5_000_00,
          descripcion: 'Café',
          tipo: 'variable',
          estado: 'ejecutado',
        },
      });
      expect(ok.status).toBe(201);
      const { gasto } = (await ok.json()) as { gasto: { id: number } };

      const patchInvalido = await req(`/api/gastos/${gasto.id}`, {
        method: 'PATCH',
        body: { cuotaActual: 1, cuotaTotal: 6 },
      });
      expect(patchInvalido.status).toBe(400);
    });
  });

  describe('saldos_reales UNIQUE(user_email, periodo, cuenta)', () => {
    it('actualiza sin duplicar al hacer upsert y respeta constraint UNIQUE en DB', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const r1 = await req('/api/periodos/2026-12/saldos-reales', {
        method: 'PUT',
        body: { cuenta: 'MP', montoCentavos: 100_000_00 },
      });
      expect(r1.status).toBe(200);

      const r2 = await req('/api/periodos/2026-12/saldos-reales', {
        method: 'PUT',
        body: { cuenta: 'MP', montoCentavos: 125_000_00 },
      });
      expect(r2.status).toBe(200);

      const dashRes = await req('/api/periodos/2026-12/dashboard');
      const dashData = (await dashRes.json()) as {
        saldosReales: Array<{ cuenta: string; montoCentavos: number }>;
      };
      expect(dashData.saldosReales).toHaveLength(1);
      expect(dashData.saldosReales[0]?.montoCentavos).toBe(125_000_00);

      // Verificar que el constraint UNIQUE existe a nivel SQLite
      expect(() => {
        sqlite
          .prepare(
            "INSERT INTO saldos_reales (user_email, periodo, cuenta, monto_centavos) VALUES ('nacho@test.com', '2026-12', 'MP', 999)",
          )
          .run();
      }).toThrow(/UNIQUE constraint failed/i);
    });
  });

  describe('soft-delete de tarjetas con historial', () => {
    it('desactiva tarjeta si tiene gastos y la borra si no tiene historial', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const t1Res = await req('/api/config/tarjetas', {
        method: 'POST',
        body: { nombre: 'Visa Nacho', esTercero: false },
      });
      const { tarjeta: t1 } = (await t1Res.json()) as { tarjeta: { id: number } };

      const t2Res = await req('/api/config/tarjetas', {
        method: 'POST',
        body: { nombre: 'Amex Sin Uso', esTercero: false },
      });
      const { tarjeta: t2 } = (await t2Res.json()) as { tarjeta: { id: number } };

      // Asociar un gasto a t1
      const gRes = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 50_000_00,
          descripcion: 'Resumen Visa',
          tipo: 'tarjeta',
          tarjetaId: t1.id,
          estado: 'ejecutado',
        },
      });
      expect(gRes.status).toBe(201);

      // Borrar t1 -> soft-delete (activa = false)
      const del1 = await req(`/api/config/tarjetas/${t1.id}`, { method: 'DELETE' });
      expect(del1.status).toBe(200);
      const del1Json = (await del1.json()) as {
        softDeleted: boolean;
        tarjeta: { activa: boolean };
      };
      expect(del1Json.softDeleted).toBe(true);
      expect(del1Json.tarjeta.activa).toBe(false);

      // Borrar t2 -> hard-delete
      const del2 = await req(`/api/config/tarjetas/${t2.id}`, { method: 'DELETE' });
      expect(del2.status).toBe(200);
      const del2Json = (await del2.json()) as { softDeleted: boolean };
      expect(del2Json.softDeleted).toBe(false);

      const listRes = await req('/api/config/tarjetas');
      const { tarjetas } = (await listRes.json()) as {
        tarjetas: Array<{ id: number; activa: boolean }>;
      };
      expect(tarjetas).toHaveLength(1);
      expect(tarjetas[0]?.id).toBe(t1.id);
      expect(tarjetas[0]?.activa).toBe(false);
    });
  });

  describe('Iniciar nuevo mes atómico (triage + generación + servicios estimados)', () => {
    it('ejecuta triage, cierra mes anterior y genera fijos/servicios estimados atómicamente', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 100_000_00, sueldoCentavos: 800_000_00 },
      });

      // Crear reglas en maestro: 1 fijo mensual y 1 servicio mensual
      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Alquiler',
          montoCentavos: 400_000_00,
          categoria: 'Vivienda',
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 5,
        },
      });
      const servRes = await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Luz Edenor',
          montoCentavos: 30_000_00,
          categoria: 'Servicios',
          tipo: 'servicio',
          frecuencia: 'mensual',
          diaMes: 15,
        },
      });
      const { item: reglaLuz } = (await servRes.json()) as { item: { id: number } };

      // En dic 2026, Luz Edenor se pagó a $48.500 (debe usarse como estimado en ene 2027)
      await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 48_500_00,
          descripcion: 'Luz Edenor',
          categoria: 'Servicios',
          tipo: 'servicio',
          estado: 'ejecutado',
          reglaOrigenId: reglaLuz.id,
        },
      });

      // Dos pendientes en 2026-12: uno para arrastrar y otro para descartar
      const p1Res = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 20_000_00,
          descripcion: 'Pendiente a arrastrar',
          tipo: 'unico',
          estado: 'pendiente',
        },
      });
      const { gasto: pArrastrar } = (await p1Res.json()) as { gasto: { id: number } };

      const p2Res = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 10_000_00,
          descripcion: 'Pendiente a descartar',
          tipo: 'unico',
          estado: 'pendiente',
        },
      });
      const { gasto: pDescartar } = (await p2Res.json()) as { gasto: { id: number } };

      // Iniciar 2027-01
      const initRes = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        body: {
          saldoInicialCentavos: 250_000_00,
          sueldoCentavos: 850_000_00,
          cerrarAnterior: true,
          triage: [
            { gastoId: pArrastrar.id, accion: 'arrastrar' },
            { gastoId: pDescartar.id, accion: 'descartar' },
          ],
        },
      });
      expect(initRes.status).toBe(201);
      expect(await initRes.json()).toEqual({
        periodo: '2027-01',
        generadosCount: 2,
        arrastradosCount: 1,
        descartadosCount: 1,
      });

      // Verificar 2026-12 cerrado y sin pendientes
      const dashDic = (await (
        await req('/api/periodos/2026-12/dashboard')
      ).json()) as { periodo: { cerrado: boolean }; dashboard: { bloques: { pendientes: { gastos: unknown[] } } } };
      expect(dashDic.periodo.cerrado).toBe(true);
      expect(dashDic.dashboard.bloques.pendientes.gastos).toHaveLength(0);

      // Verificar 2027-01 tiene 3 pendientes: arrastrado + Alquiler + Luz Edenor ($48.500 estimado)
      const gastosEne = (await (await req('/api/gastos?periodo=2027-01')).json()) as {
        gastos: Array<{ descripcion: string; precioCentavos: number; esEstimado: boolean }>;
      };
      expect(gastosEne.gastos).toHaveLength(3);
      const luzEne = gastosEne.gastos.find((g) => g.descripcion === 'Luz Edenor');
      expect(luzEne).toMatchObject({ precioCentavos: 48_500_00, esEstimado: true });
      expect(gastosEne.gastos.some((g) => g.descripcion === 'Pendiente a arrastrar')).toBe(true);
      expect(gastosEne.gastos.some((g) => g.descripcion === 'Pendiente a descartar')).toBe(false);
    });

    it('revierte todo el batch si falla una operación dentro de iniciar-siguiente', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      // Inyectar trigger que aborta el insert en gastos para simular fallo a mitad del batch
      sqlite.exec(`
        CREATE TRIGGER fail_gasto_insert BEFORE INSERT ON gastos
        WHEN NEW.periodo = '2027-01'
        BEGIN
          SELECT RAISE(ABORT, 'simulated batch failure');
        END;
      `);

      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Alquiler',
          montoCentavos: 400_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 5,
        },
      });

      const failRes = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        body: {
          saldoInicialCentavos: 100_000_00,
          sueldoCentavos: 500_000_00,
          cerrarAnterior: true,
          triage: [],
        },
      });
      expect(failRes.status).toBe(500);

      // Ni se creó 2027-01 ni se cerró 2026-12 (rollback atómico)
      const dashEne = await req('/api/periodos/2027-01/dashboard');
      expect(dashEne.status).toBe(404);
      const dashDic = (await (
        await req('/api/periodos/2026-12/dashboard')
      ).json()) as { periodo: { cerrado: boolean } };
      expect(dashDic.periodo.cerrado).toBe(false);
    });
  });

  describe('regresiones PATCH y exportación CSV', () => {
    it('rechaza PATCH vacío con 400, limpia esEstimado al pasar a ejecutado y exporta negativos numéricos en CSV', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const emptyPatchPeriodo = await req('/api/periodos/2026-12', {
        method: 'PATCH',
        body: {},
      });
      expect(emptyPatchPeriodo.status).toBe(400);

      // Servicio estimado pasa a ejecutado vía PATCH -> esEstimado pasa a false
      const gServRes = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 30_000_00,
          descripcion: 'Luz',
          tipo: 'servicio',
          estado: 'pendiente',
          esEstimado: true,
        },
      });
      const { gasto: gServ } = (await gServRes.json()) as { gasto: { id: number } };

      const patchExec = await req(`/api/gastos/${gServ.id}`, {
        method: 'PATCH',
        body: { estado: 'ejecutado', precioCentavos: 32_000_00 },
      });
      expect(patchExec.status).toBe(200);
      const { gasto: updatedServ } = (await patchExec.json()) as {
        gasto: { esEstimado: boolean; estado: string };
      };
      expect(updatedServ.estado).toBe('ejecutado');
      expect(updatedServ.esEstimado).toBe(false);

      // Gasto negativo (rendimiento) + fórmula maliciosa en descripción para CSV
      await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: -10_000_00,
          descripcion: '=HYPERLINK("bad")',
          tipo: 'variable',
          estado: 'ejecutado',
        },
      });

      const badExport = await req('/api/config/export?format=csv&periodo=2026-12"evil');
      expect(badExport.status).toBe(400);

      const csvRes = await req('/api/config/export?format=csv&periodo=2026-12');
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).toContain(',-10000.00,ARS,');
      expect(csvText).toContain('"\'=HYPERLINK(""bad"")"');
    });

    it('marca en lote solo tarjetas pendientes de la tarjeta y usuario indicados', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });
      await req('/api/periodos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const t1 = ((await (await req('/api/config/tarjetas', { method: 'POST', env: envA, body: { nombre: 'Visa A' } })).json()) as { tarjeta: { id: number } }).tarjeta;
      const t2 = ((await (await req('/api/config/tarjetas', { method: 'POST', env: envA, body: { nombre: 'Amex A' } })).json()) as { tarjeta: { id: number } }).tarjeta;
      const tB = ((await (await req('/api/config/tarjetas', { method: 'POST', env: envB, body: { nombre: 'Visa B' } })).json()) as { tarjeta: { id: number } }).tarjeta;

      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', precioCentavos: 10_000_00, descripcion: 'Consumo Visa A', tipo: 'tarjeta', tarjetaId: t1.id, estado: 'pendiente' },
      });
      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', precioCentavos: 20_000_00, descripcion: 'Consumo Amex A', tipo: 'tarjeta', tarjetaId: t2.id, estado: 'pendiente' },
      });
      await req('/api/gastos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', precioCentavos: 30_000_00, descripcion: 'Consumo Visa B', tipo: 'tarjeta', tarjetaId: tB.id, estado: 'pendiente' },
      });

      const batchRes = await req('/api/gastos/pagar-tarjetas-lote', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', tarjetaId: t1.id, formaPago: 'Santander' },
      });
      expect(batchRes.status).toBe(200);
      expect(await batchRes.json()).toEqual({ actualizadosCount: 1 });

      const pendA = (await (await req('/api/gastos?periodo=2026-12&estado=pendiente', { env: envA })).json()) as { gastos: Array<{ descripcion: string }> };
      expect(pendA.gastos.map((g) => g.descripcion)).toEqual(['Consumo Amex A']);

      const pendB = (await (await req('/api/gastos?periodo=2026-12&estado=pendiente', { env: envB })).json()) as { gastos: Array<{ descripcion: string }> };
      expect(pendB.gastos.map((g) => g.descripcion)).toEqual(['Consumo Visa B']);
    });

    it('rechaza en triage de iniciar-siguiente un gasto ya ejecutado o de otro usuario con 400', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });
      await req('/api/periodos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const execA = ((await (await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', precioCentavos: 5_000_00, descripcion: 'Ya pagado', tipo: 'variable', estado: 'ejecutado' },
      })).json()) as { gasto: { id: number } }).gasto;

      const pendB = ((await (await req('/api/gastos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', precioCentavos: 5_000_00, descripcion: 'Ajeno', tipo: 'unico', estado: 'pendiente' },
      })).json()) as { gasto: { id: number } }).gasto;

      const badExec = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        env: envA,
        body: { saldoInicialCentavos: 0, sueldoCentavos: 500_000_00, triage: [{ gastoId: execA.id, accion: 'descartar' }] },
      });
      expect(badExec.status).toBe(400);

      const badForeign = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        env: envA,
        body: { saldoInicialCentavos: 0, sueldoCentavos: 500_000_00, triage: [{ gastoId: pendB.id, accion: 'descartar' }] },
      });
      expect(badForeign.status).toBe(400);
    });

    it('POST /api/gastos/:id/pagar paga servicio estimado sin fecha, bloquea a otro usuario y POST ejecutado autocompleta fecha', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      // POST ejecutado con dia: null y esEstimado: true -> autocompleta dia y limpia esEstimado
      const execRes = await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 4_500_00,
          dia: null,
          descripcion: 'Café',
          tipo: 'variable',
          estado: 'ejecutado',
          esEstimado: true,
        },
      });
      expect(execRes.status).toBe(201);
      const { gasto: execGasto } = (await execRes.json()) as {
        gasto: { dia: string | null; esEstimado: boolean };
      };
      expect(execGasto.dia).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(execGasto.esEstimado).toBe(false);

      // Servicio pendiente sin fecha -> pagar con nuevo monto y verificar aislamiento
      const pendRes = await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 20_000_00,
          dia: null,
          descripcion: 'Gas estimado',
          tipo: 'servicio',
          estado: 'pendiente',
          esEstimado: true,
        },
      });
      const { gasto: pend } = (await pendRes.json()) as { gasto: { id: number } };

      const crossPay = await req(`/api/gastos/${pend.id}/pagar`, {
        method: 'POST',
        env: envB,
        body: {},
      });
      expect(crossPay.status).toBe(404);

      const payRes = await req(`/api/gastos/${pend.id}/pagar`, {
        method: 'POST',
        env: envA,
        body: { precioCentavos: 24_500_00, formaPago: 'Santander' },
      });
      expect(payRes.status).toBe(200);
      const { gasto: paid } = (await payRes.json()) as {
        gasto: { estado: string; esEstimado: boolean; precioCentavos: number; formaPago: string; dia: string | null };
      };
      expect(paid.estado).toBe('ejecutado');
      expect(paid.esEstimado).toBe(false);
      expect(paid.precioCentavos).toBe(24_500_00);
      expect(paid.formaPago).toBe('Santander');
      expect(paid.dia).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('POST /api/periodos/:periodo/generar-pendientes genera reglas faltantes sin duplicar y omite fechas pasadas', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      // Día 28 (futuro respecto al 17/12) -> se genera
      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Alquiler',
          montoCentavos: 400_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 28,
        },
      });
      // Día 2 (pasado respecto al 17/12) -> se omite como pasado
      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Calistenia pasada',
          montoCentavos: 75_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 2,
        },
      });
      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Pausado',
          montoCentavos: 10_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 25,
          activo: false,
        },
      });

      // Preview antes de generar -> total 2, aGenerar 1 (día 28), yaExistentes 0, pasados 1 (día 2)
      const prev1 = await req('/api/periodos/2026-12/preview-generar-pendientes');
      expect(prev1.status).toBe(200);
      expect(await prev1.json()).toMatchObject({
        totalCount: 2,
        aGenerarCount: 1,
        yaExistentesCount: 0,
        pasadosCount: 1,
      });

      // Primera ejecución -> genera solo Alquiler (1)
      const first = await req('/api/periodos/2026-12/generar-pendientes', { method: 'POST' });
      expect(first.status).toBe(200);
      expect(await first.json()).toEqual({ generadosCount: 1, omitidasCount: 0, pasadosCount: 1 });

      // Preview después de generar -> total 2, aGenerar 0, yaExistentes 1, pasados 1
      const prev2 = await req('/api/periodos/2026-12/preview-generar-pendientes');
      expect(prev2.status).toBe(200);
      expect(await prev2.json()).toMatchObject({
        totalCount: 2,
        aGenerarCount: 0,
        yaExistentesCount: 1,
        pasadosCount: 1,
      });

      // Segunda ejecución -> idempotente, no duplica
      const second = await req('/api/periodos/2026-12/generar-pendientes', { method: 'POST' });
      expect(second.status).toBe(200);
      expect(await second.json()).toEqual({ generadosCount: 0, omitidasCount: 1, pasadosCount: 1 });

      // Agregar nueva regla futura y volver a generar -> solo genera la nueva
      await req('/api/config/maestro', {
        method: 'POST',
        body: {
          nombre: 'Luz',
          montoCentavos: 35_000_00,
          tipo: 'servicio',
          frecuencia: 'mensual',
          diaMes: 29,
        },
      });
      const third = await req('/api/periodos/2026-12/generar-pendientes', { method: 'POST' });
      expect(third.status).toBe(200);
      expect(await third.json()).toEqual({ generadosCount: 1, omitidasCount: 1, pasadosCount: 1 });
    });

    it('ABM de categorías con unicidad y aislamiento entre usuarios', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      const c1 = await req('/api/config/categorias', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Super' },
      });
      expect(c1.status).toBe(201);
      const { categoria } = (await c1.json()) as { categoria: { id: number; nombre: string } };

      // Duplicado -> 409
      const dup = await req('/api/config/categorias', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Super' },
      });
      expect(dup.status).toBe(409);

      // Otro usuario no puede renombrar ni borrar
      const crossPatch = await req(`/api/config/categorias/${categoria.id}`, {
        method: 'PATCH',
        env: envB,
        body: { nombre: 'Hack' },
      });
      expect(crossPatch.status).toBe(404);

      const rename = await req(`/api/config/categorias/${categoria.id}`, {
        method: 'PATCH',
        env: envA,
        body: { nombre: 'Supermercado' },
      });
      expect(rename.status).toBe(200);

      const del = await req(`/api/config/categorias/${categoria.id}`, {
        method: 'DELETE',
        env: envA,
      });
      expect(del.status).toBe(200);
    });

    it('rechaza montos fuera de rango con 400', async () => {
      await req('/api/periodos', {
        method: 'POST',
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const elon = await req('/api/gastos', {
        method: 'POST',
        body: {
          periodo: '2026-12',
          precioCentavos: 99_999_999_999_999,
          descripcion: 'Compra Marte',
          tipo: 'unico',
          estado: 'ejecutado',
        },
      });
      expect(elon.status).toBe(400);
    });

    it('ABM de templates de carga rápida con unicidad y aislamiento', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      const created = await req('/api/config/templates', {
        method: 'POST',
        env: envA,
        body: {
          label: 'Rend MP',
          descripcion: 'Rendimientos MP',
          categoria: 'Rendimientos',
          formaPago: 'MP',
          tipo: 'variable',
          esNegativo: true,
        },
      });
      expect(created.status).toBe(201);
      const { template } = (await created.json()) as { template: { id: number } };

      const dup = await req('/api/config/templates', {
        method: 'POST',
        env: envA,
        body: { label: 'Rend MP', descripcion: 'Otro' },
      });
      expect(dup.status).toBe(409);

      const crossDel = await req(`/api/config/templates/${template.id}`, {
        method: 'DELETE',
        env: envB,
      });
      expect(crossDel.status).toBe(404);

      const patch = await req(`/api/config/templates/${template.id}`, {
        method: 'PATCH',
        env: envA,
        body: { formaPago: 'PP', label: 'Rend PP' },
      });
      expect(patch.status).toBe(200);

      const del = await req(`/api/config/templates/${template.id}`, {
        method: 'DELETE',
        env: envA,
      });
      expect(del.status).toBe(200);
    });

    it('iniciar-siguiente aplica ajustesMaestro al maestro y a los pendientes generados, y rechaza reglas ajenas', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });

      const rA = ((await (await req('/api/config/maestro', {
        method: 'POST',
        env: envA,
        body: {
          nombre: 'Psicologo',
          montoCentavos: 45_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 10,
        },
      })).json()) as { item: { id: number } }).item;

      const rB = ((await (await req('/api/config/maestro', {
        method: 'POST',
        env: envB,
        body: {
          nombre: 'Regla Ajena',
          montoCentavos: 10_000_00,
          tipo: 'fijo',
          frecuencia: 'mensual',
          diaMes: 10,
        },
      })).json()) as { item: { id: number } }).item;

      // Rechaza regla de otro usuario
      const bad = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        env: envA,
        body: {
          saldoInicialCentavos: 0,
          sueldoCentavos: 500_000_00,
          ajustesMaestro: [{ reglaId: rB.id, montoCentavos: 50_000_00 }],
        },
      });
      expect(bad.status).toBe(400);

      // Ajusta Psicologo de 45.000 a 52.000
      const ok = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        env: envA,
        body: {
          saldoInicialCentavos: 100_000_00,
          sueldoCentavos: 600_000_00,
          ajustesMaestro: [{ reglaId: rA.id, montoCentavos: 52_000_00 }],
        },
      });
      expect(ok.status).toBe(201);

      // El maestro quedó actualizado a 52.000
      const maestroA = (await (await req('/api/config/maestro', { env: envA })).json()) as {
        maestro: Array<{ id: number; montoCentavos: number }>;
      };
      expect(maestroA.maestro.find((m) => m.id === rA.id)?.montoCentavos).toBe(52_000_00);

      // El pendiente generado en 2027-01 nació con 52.000
      const gastosEne = (await (await req('/api/gastos?periodo=2027-01', { env: envA })).json()) as {
        gastos: Array<{ descripcion: string; precioCentavos: number }>;
      };
      expect(gastosEne.gastos).toHaveLength(1);
      expect(gastosEne.gastos[0]?.precioCentavos).toBe(52_000_00);
    });
  });

  describe('ABM de formas de pago y precarga por defecto', () => {
    it('precarga Efectivo, MP, PP y Santander y permite ABM aislado por usuario', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      // Dashboard precarga automáticamente los 4 valores por defecto
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 500_000_00 },
      });
      const dashRes = await req('/api/periodos/2026-12/dashboard', { env: envA });
      expect(dashRes.status).toBe(200);
      const dashJson = (await dashRes.json()) as {
        formasPago: Array<{ id: number; nombre: string }>;
      };
      expect(dashJson.formasPago.map((f) => f.nombre)).toEqual([
        'Efectivo',
        'MP',
        'PP',
        'Santander',
      ]);

      // Crear una nueva forma de pago y rechazar duplicado
      const postRes = await req('/api/config/formas-pago', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Galicia' },
      });
      expect(postRes.status).toBe(201);
      const { formaPago: galicia } = (await postRes.json()) as {
        formaPago: { id: number; nombre: string };
      };

      const dupRes = await req('/api/config/formas-pago', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Galicia' },
      });
      expect(dupRes.status).toBe(409);

      // Renombrar
      const patchRes = await req(`/api/config/formas-pago/${galicia.id}`, {
        method: 'PATCH',
        env: envA,
        body: { nombre: 'Banco Galicia' },
      });
      expect(patchRes.status).toBe(200);

      // Otro usuario no puede editar ni borrar la forma de pago de A
      const crossDel = await req(`/api/config/formas-pago/${galicia.id}`, {
        method: 'DELETE',
        env: envB,
      });
      expect(crossDel.status).toBe(404);

      // Eliminar la propia
      const delRes = await req(`/api/config/formas-pago/${galicia.id}`, {
        method: 'DELETE',
        env: envA,
      });
      expect(delRes.status).toBe(200);

      // Usuario B tiene sus propios 4 defaults intactos
      const listB = (await (await req('/api/config/formas-pago', { env: envB })).json()) as {
        formasPago: Array<{ id: number; nombre: string }>;
      };
      expect(listB.formasPago.map((f) => f.nombre)).toEqual([
        'Efectivo',
        'MP',
        'PP',
        'Santander',
      ]);
    });
  });

  describe('Eliminación masiva de pendientes (DELETE /api/gastos/pendientes)', () => {
    it('elimina únicamente pendientes del usuario y período indicado sin afectar ejecutados ni otros períodos/usuarios', async () => {
      const envA = envFor('nacho@test.com');
      const envB = envFor('ary@test.com');

      // Períodos de Alice y Bob
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 100_000_00 },
      });
      await req('/api/periodos', {
        method: 'POST',
        env: envA,
        body: { periodo: '2027-01', saldoInicialCentavos: 0, sueldoCentavos: 100_000_00 },
      });
      await req('/api/periodos', {
        method: 'POST',
        env: envB,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 100_000_00 },
      });

      const tRes = await req('/api/config/tarjetas', {
        method: 'POST',
        env: envA,
        body: { nombre: 'Visa', esTercero: false },
      });
      const { tarjeta } = (await tRes.json()) as { tarjeta: { id: number } };

      // Alice 2026-12: 2 pendientes (1 ARS + 1 tarjeta_usd) y 1 ejecutado
      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 10_000_00,
          descripcion: 'Pendiente ARS',
          tipo: 'fijo',
          estado: 'pendiente',
        },
      });
      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 15_00,
          descripcion: 'Pendiente USD',
          tipo: 'tarjeta_usd',
          tarjetaId: tarjeta.id,
          estado: 'pendiente',
        },
      });
      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2026-12',
          precioCentavos: 5_000_00,
          descripcion: 'Ejecutado',
          tipo: 'variable',
          estado: 'ejecutado',
        },
      });

      // Alice 2027-01: 1 pendiente (no debe tocarse)
      await req('/api/gastos', {
        method: 'POST',
        env: envA,
        body: {
          periodo: '2027-01',
          precioCentavos: 20_000_00,
          descripcion: 'Pendiente Enero',
          tipo: 'fijo',
          estado: 'pendiente',
        },
      });

      // Bob 2026-12: 1 pendiente (no debe tocarse)
      await req('/api/gastos', {
        method: 'POST',
        env: envB,
        body: {
          periodo: '2026-12',
          precioCentavos: 30_000_00,
          descripcion: 'Pendiente Bob',
          tipo: 'fijo',
          estado: 'pendiente',
        },
      });

      // Período inválido → 400
      const badRes = await req('/api/gastos/pendientes?periodo=invalido', {
        method: 'DELETE',
        env: envA,
      });
      expect(badRes.status).toBe(400);

      // Eliminar pendientes de Alice 2026-12
      const delRes = await req('/api/gastos/pendientes?periodo=2026-12', {
        method: 'DELETE',
        env: envA,
      });
      expect(delRes.status).toBe(200);
      expect(await delRes.json()).toEqual({ deletedCount: 2 });

      // Alice 2026-12 conserva su ejecutado
      const aliceDic = (await (
        await req('/api/gastos?periodo=2026-12', { env: envA })
      ).json()) as { gastos: Array<{ descripcion: string; estado: string }> };
      expect(aliceDic.gastos).toHaveLength(1);
      expect(aliceDic.gastos[0]?.descripcion).toBe('Ejecutado');

      // Alice 2027-01 intacto
      const aliceEne = (await (
        await req('/api/gastos?periodo=2027-01', { env: envA })
      ).json()) as { gastos: Array<{ descripcion: string }> };
      expect(aliceEne.gastos).toHaveLength(1);

      // Bob 2026-12 intacto
      const bobDic = (await (
        await req('/api/gastos?periodo=2026-12', { env: envB })
      ).json()) as { gastos: Array<{ descripcion: string }> };
      expect(bobDic.gastos).toHaveLength(1);
    });
  });

  describe('Hardening de seguridad (CSRF, headers, períodos cerrados y triage)', () => {
    it('bloquea mutaciones cross-site (CSRF) y envía security headers', async () => {
      const env = envFor('nacho@test.com');

      const healthRes = await req('/api/health', { env });
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(healthRes.headers.get('X-Frame-Options')).toBe('DENY');
      expect(healthRes.headers.get('Referrer-Policy')).toBe('no-referrer');

      const crossSiteRes = await app.request(
        'http://localhost/api/periodos',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Sec-Fetch-Site': 'cross-site',
          },
          body: JSON.stringify({ periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 0 }),
        },
        env,
      );
      expect(crossSiteRes.status).toBe(403);

      const badOriginRes = await app.request(
        'http://localhost/api/periodos',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({ periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 0 }),
        },
        env,
      );
      expect(badOriginRes.status).toBe(403);
    });

    it('rechaza con 409 escrituras sobre un período cerrado y permite reabrirlo', async () => {
      const env = envFor('nacho@test.com');
      await req('/api/periodos', {
        method: 'POST',
        env,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 100_000_00 },
      });

      const creado = (
        (await (
          await req('/api/gastos', {
            method: 'POST',
            env,
            body: {
              periodo: '2026-12',
              precioCentavos: 5_000_00,
              descripcion: 'Café',
              tipo: 'variable',
              estado: 'pendiente',
            },
          })
        ).json()) as { gasto: { id: number } }
      ).gasto;

      // Cerrar período
      const closeRes = await req('/api/periodos/2026-12', {
        method: 'PATCH',
        env,
        body: { cerrado: true },
      });
      expect(closeRes.status).toBe(200);

      // Todas las escrituras deben responder 409
      expect(
        (
          await req('/api/gastos', {
            method: 'POST',
            env,
            body: { periodo: '2026-12', precioCentavos: 1_000_00, descripcion: 'Bloqueado' },
          })
        ).status,
      ).toBe(409);

      expect(
        (
          await req(`/api/gastos/${creado.id}/pagar`, {
            method: 'POST',
            env,
            body: {},
          })
        ).status,
      ).toBe(409);

      expect(
        (
          await req('/api/periodos/2026-12/saldos-reales', {
            method: 'PUT',
            env,
            body: { cuenta: 'MP', montoCentavos: 10_000_00 },
          })
        ).status,
      ).toBe(409);

      expect(
        (
          await req('/api/periodos/2026-12/generar-pendientes', {
            method: 'POST',
            env,
          })
        ).status,
      ).toBe(409);

      // Reabrir permite volver a escribir
      const reopenRes = await req('/api/periodos/2026-12', {
        method: 'PATCH',
        env,
        body: { cerrado: false },
      });
      expect(reopenRes.status).toBe(200);
      expect(
        (
          await req(`/api/gastos/${creado.id}/pagar`, {
            method: 'POST',
            env,
            body: {},
          })
        ).status,
      ).toBe(200);
    });

    it('rechaza gastoId duplicado en triage de iniciar-siguiente con 400', async () => {
      const env = envFor('nacho@test.com');
      await req('/api/periodos', {
        method: 'POST',
        env,
        body: { periodo: '2026-12', saldoInicialCentavos: 0, sueldoCentavos: 100_000_00 },
      });
      const pend = (
        (await (
          await req('/api/gastos', {
            method: 'POST',
            env,
            body: {
              periodo: '2026-12',
              precioCentavos: 5_000_00,
              descripcion: 'Pendiente dup',
              tipo: 'unico',
              estado: 'pendiente',
            },
          })
        ).json()) as { gasto: { id: number } }
      ).gasto;

      const res = await req('/api/periodos/2026-12/iniciar-siguiente', {
        method: 'POST',
        env,
        body: {
          saldoInicialCentavos: 0,
          sueldoCentavos: 100_000_00,
          triage: [
            { gastoId: pend.id, accion: 'arrastrar' },
            { gastoId: pend.id, accion: 'descartar' },
          ],
        },
      });
      expect(res.status).toBe(400);
    });
  });
});
