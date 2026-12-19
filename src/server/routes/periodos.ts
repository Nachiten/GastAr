import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import {
  DEFAULT_PRESUPUESTO_SEMANAL_CENTAVOS,
  categorias,
  gastos,
  gastosFijosMaestro,
  periodos,
  saldosReales,
  suscripciones,
  tarjetas,
  templatesCargaRapida,
} from '../../db/schema';
import {
  calcularDashboard,
  hoyArgentina,
  periodoActualArgentina,
  siguientePeriodo,
} from '../../domain/presupuesto';
import { generarPendientesDelMes } from '../../domain/recurrencia';
import { montoCentavosSchema, periodoRegex, type AppEnv, type AppVariables } from '../types';
import { ensureFormasPago } from './config';

async function calcularPendientesFaltantes(
  db: AppVariables['db'],
  userEmail: string,
  periodo: string,
) {
  const [reglasActivas, existentes] = await Promise.all([
    db
      .select()
      .from(gastosFijosMaestro)
      .where(and(eq(gastosFijosMaestro.userEmail, userEmail), eq(gastosFijosMaestro.activo, true))),
    db
      .select({ reglaOrigenId: gastos.reglaOrigenId })
      .from(gastos)
      .where(and(eq(gastos.userEmail, userEmail), eq(gastos.periodo, periodo))),
  ]);

  const yaGeneradas = new Set(
    existentes.map((e) => e.reglaOrigenId).filter((id): id is number => id !== null),
  );
  const hoy = hoyArgentina();
  const totalItems = generarPendientesDelMes(periodo, reglasActivas);
  const reglasFaltantes = reglasActivas.filter((r) => !yaGeneradas.has(r.id));
  const faltantesTodos = generarPendientesDelMes(periodo, reglasFaltantes);
  const items = faltantesTodos.filter((item) => item.dia === null || item.dia >= hoy);

  return {
    totalCount: totalItems.length,
    aGenerarCount: items.length,
    yaExistentesCount: totalItems.length - faltantesTodos.length,
    omitidasCount: reglasActivas.length - reglasFaltantes.length,
    pasadosCount: faltantesTodos.length - items.length,
    items,
  };
}

const crearPeriodoSchema = z.object({
  periodo: z.string().regex(periodoRegex, 'Formato de período inválido (YYYY-MM)'),
  saldoInicialCentavos: montoCentavosSchema,
  sueldoCentavos: montoCentavosSchema,
  presupuestoSemanalCentavos: montoCentavosSchema.optional(),
});

const actualizarPeriodoSchema = z.object({
  saldoInicialCentavos: montoCentavosSchema.optional(),
  sueldoCentavos: montoCentavosSchema.optional(),
  presupuestoSemanalCentavos: montoCentavosSchema.optional(),
  cerrado: z.boolean().optional(),
});

const saldoRealSchema = z.object({
  cuenta: z.string().trim().min(1).max(60),
  montoCentavos: montoCentavosSchema,
});

const iniciarSiguienteSchema = z.object({
  saldoInicialCentavos: montoCentavosSchema,
  sueldoCentavos: montoCentavosSchema,
  presupuestoSemanalCentavos: montoCentavosSchema.optional(),
  cerrarAnterior: z.boolean().optional().default(true),
  triage: z
    .array(
      z.object({
        gastoId: z.number().int().positive(),
        accion: z.enum(['arrastrar', 'descartar']),
      }),
    )
    .max(500)
    .default([]),
  ajustesMaestro: z
    .array(
      z.object({
        reglaId: z.number().int().positive(),
        montoCentavos: montoCentavosSchema,
      }),
    )
    .max(200)
    .default([]),
});

function isUniqueConstraintError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /UNIQUE constraint failed|PRIMARY KEY constraint failed/i.test(err.message);
}

export const periodosRoute = new Hono<AppEnv>()
  .get('/', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(periodos)
      .where(eq(periodos.userEmail, userEmail))
      .orderBy(desc(periodos.periodo));

    return c.json({
      periodos: list,
      hoy: hoyArgentina(),
      periodoActual: periodoActualArgentina(),
      userEmail,
    });
  })
  .post('/', zValidator('json', crearPeriodoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');

    const existente = await db
      .select()
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, body.periodo)))
      .get();
    if (existente) {
      return c.json({ error: `El período ${body.periodo} ya existe` }, 409);
    }

    try {
      const [creado] = await db
        .insert(periodos)
        .values({
          userEmail,
          periodo: body.periodo,
          saldoInicialCentavos: body.saldoInicialCentavos,
          sueldoCentavos: body.sueldoCentavos,
          presupuestoSemanalCentavos:
            body.presupuestoSemanalCentavos ?? DEFAULT_PRESUPUESTO_SEMANAL_CENTAVOS,
          cerrado: false,
        })
        .returning();

      return c.json({ periodo: creado }, 201);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `El período ${body.periodo} ya existe` }, 409);
      }
      throw err;
    }
  })
  .get('/:periodo/dashboard', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    if (!periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido' }, 400);
    }

    const periodoRow = await db
      .select()
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoRow) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }

    const [
      gastosList,
      tarjetasList,
      saldosList,
      suscripcionesList,
      categoriasList,
      formasPagoList,
      templatesList,
      historialCats,
    ] = await Promise.all([
      db
        .select()
        .from(gastos)
        .where(and(eq(gastos.userEmail, userEmail), eq(gastos.periodo, periodoParam)))
        .orderBy(sql`${gastos.dia} IS NULL`, asc(gastos.dia), desc(gastos.id)),
      db
        .select()
        .from(tarjetas)
        .where(eq(tarjetas.userEmail, userEmail))
        .orderBy(desc(tarjetas.activa), asc(tarjetas.esTercero), asc(tarjetas.nombre)),
      db
        .select()
        .from(saldosReales)
        .where(and(eq(saldosReales.userEmail, userEmail), eq(saldosReales.periodo, periodoParam)))
        .orderBy(asc(saldosReales.cuenta)),
      db
        .select()
        .from(suscripciones)
        .where(eq(suscripciones.userEmail, userEmail)),
      db
        .select()
        .from(categorias)
        .where(eq(categorias.userEmail, userEmail))
        .orderBy(asc(categorias.nombre)),
      ensureFormasPago(db, userEmail),
      db
        .select()
        .from(templatesCargaRapida)
        .where(eq(templatesCargaRapida.userEmail, userEmail))
        .orderBy(asc(templatesCargaRapida.id)),
      db
        .select({
          descripcion: gastos.descripcion,
          categoria: gastos.categoria,
        })
        .from(gastos)
        .where(eq(gastos.userEmail, userEmail))
        .orderBy(desc(gastos.id))
        .limit(300),
    ]);

    // Mapa descripcion (normalizada) -> última categoría usada para autocompletado
    const categoriasSugeridas: Record<string, string> = {};
    for (const row of historialCats) {
      const key = row.descripcion.trim().toLowerCase();
      if (key && row.categoria.trim() && !(key in categoriasSugeridas)) {
        categoriasSugeridas[key] = row.categoria.trim();
      }
    }

    const dashboard = calcularDashboard({
      periodo: periodoRow,
      gastos: gastosList,
      tarjetas: tarjetasList,
      saldosReales: saldosList,
      suscripciones: suscripcionesList,
    });

    return c.json({
      periodo: periodoRow,
      dashboard,
      saldosReales: saldosList,
      tarjetas: tarjetasList,
      categorias: categoriasList,
      formasPago: formasPagoList,
      templates: templatesList,
      categoriasSugeridas,
      hoy: hoyArgentina(),
    });
  })
  .patch('/:periodo', zValidator('json', actualizarPeriodoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }

    const [updated] = await db
      .update(periodos)
      .set(body)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .returning();

    if (!updated) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }
    return c.json({ periodo: updated });
  })
  .delete('/:periodo', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');

    const [deleted] = await db
      .delete(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .returning();

    if (!deleted) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }
    return c.json({ deleted: periodoParam });
  })
  .put('/:periodo/saldos-reales', zValidator('json', saldoRealSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    const body = c.req.valid('json');

    const periodoRow = await db
      .select({ periodo: periodos.periodo, cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoRow) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }
    if (periodoRow.cerrado) {
      return c.json({ error: `El período ${periodoParam} está cerrado` }, 409);
    }

    const [upserted] = await db
      .insert(saldosReales)
      .values({
        userEmail,
        periodo: periodoParam,
        cuenta: body.cuenta,
        montoCentavos: body.montoCentavos,
      })
      .onConflictDoUpdate({
        target: [saldosReales.userEmail, saldosReales.periodo, saldosReales.cuenta],
        set: {
          montoCentavos: body.montoCentavos,
          updatedAt: sql`(CURRENT_TIMESTAMP)`,
        },
      })
      .returning();

    return c.json({ saldoReal: upserted });
  })
  .delete('/:periodo/saldos-reales/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'ID inválido' }, 400);
    }

    const periodoRow = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (periodoRow?.cerrado) {
      return c.json({ error: `El período ${periodoParam} está cerrado` }, 409);
    }

    const [deleted] = await db
      .delete(saldosReales)
      .where(
        and(
          eq(saldosReales.id, id),
          eq(saldosReales.userEmail, userEmail),
          eq(saldosReales.periodo, periodoParam),
        ),
      )
      .returning();

    if (!deleted) {
      return c.json({ error: 'Saldo real no encontrado' }, 404);
    }
    return c.json({ deletedId: id });
  })
  .get('/:periodo/preview-siguiente', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    if (!periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido' }, 400);
    }

    const periodoActual = await db
      .select()
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoActual) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }

    const periodoSig = siguientePeriodo(periodoParam);
    const [existeSig, pendientesAnt, saldosAnt, reglasActivas, serviciosEjecutados] =
      await Promise.all([
        db
          .select({ periodo: periodos.periodo })
          .from(periodos)
          .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoSig)))
          .get(),
        db
          .select()
          .from(gastos)
          .where(
            and(
              eq(gastos.userEmail, userEmail),
              eq(gastos.periodo, periodoParam),
              eq(gastos.estado, 'pendiente'),
            ),
          )
          .orderBy(sql`${gastos.dia} IS NULL`, asc(gastos.dia), asc(gastos.id)),
        db
          .select()
          .from(saldosReales)
          .where(and(eq(saldosReales.userEmail, userEmail), eq(saldosReales.periodo, periodoParam))),
        db
          .select()
          .from(gastosFijosMaestro)
          .where(
            and(eq(gastosFijosMaestro.userEmail, userEmail), eq(gastosFijosMaestro.activo, true)),
          )
          .orderBy(asc(gastosFijosMaestro.tipo), asc(gastosFijosMaestro.nombre)),
        db
          .select({
            reglaOrigenId: gastos.reglaOrigenId,
            precioCentavos: gastos.precioCentavos,
          })
          .from(gastos)
          .where(
            and(
              eq(gastos.userEmail, userEmail),
              eq(gastos.periodo, periodoParam),
              eq(gastos.tipo, 'servicio'),
              eq(gastos.estado, 'ejecutado'),
            ),
          )
          .orderBy(desc(gastos.id)),
      ]);

    const ultimosMontosServicios = new Map<number, number>();
    for (const s of serviciosEjecutados) {
      if (s.reglaOrigenId !== null && !ultimosMontosServicios.has(s.reglaOrigenId)) {
        ultimosMontosServicios.set(s.reglaOrigenId, s.precioCentavos);
      }
    }

    const saldosRealesTotalCentavos = saldosAnt.reduce((acc, s) => acc + s.montoCentavos, 0);
    const generadosPreview = generarPendientesDelMes(
      periodoSig,
      reglasActivas,
      ultimosMontosServicios,
    );

    return c.json({
      periodoAnterior: periodoParam,
      periodoSiguiente: periodoSig,
      existeSiguiente: Boolean(existeSig),
      pendientesAnteriores: pendientesAnt,
      tieneSaldosReales: saldosAnt.length > 0,
      saldosRealesTotalCentavos,
      sueldoSugeridoCentavos: periodoActual.sueldoCentavos,
      presupuestoSemanalSugeridoCentavos: periodoActual.presupuestoSemanalCentavos,
      cantidadGenerados: generadosPreview.length,
      reglasActivas: reglasActivas.map((r) => ({
        ...r,
        montoSugeridoCentavos:
          r.tipo === 'servicio'
            ? (ultimosMontosServicios.get(r.id) ?? r.montoCentavos)
            : r.montoCentavos,
      })),
    });
  })
  .post('/:periodo/iniciar-siguiente', zValidator('json', iniciarSiguienteSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    if (!periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido' }, 400);
    }
    const body = c.req.valid('json');

    const periodoActual = await db
      .select()
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoActual) {
      return c.json({ error: 'Período origen no encontrado' }, 404);
    }

    const periodoSig = siguientePeriodo(periodoParam);
    const existeSig = await db
      .select({ periodo: periodos.periodo })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoSig)))
      .get();
    if (existeSig) {
      return c.json({ error: `El período ${periodoSig} ya existe` }, 409);
    }

    // Validar que todos los IDs de triage pertenezcan al usuario y estén pendientes en periodoParam
    if (body.triage.length > 0) {
      const pendientesReales = await db
        .select({ id: gastos.id })
        .from(gastos)
        .where(
          and(
            eq(gastos.userEmail, userEmail),
            eq(gastos.periodo, periodoParam),
            eq(gastos.estado, 'pendiente'),
          ),
        );
      const validIds = new Set(pendientesReales.map((p) => p.id));
      const seenIds = new Set<number>();
      for (const item of body.triage) {
        if (seenIds.has(item.gastoId)) {
          return c.json(
            { error: `El gasto pendiente #${item.gastoId} está duplicado en triage` },
            400,
          );
        }
        seenIds.add(item.gastoId);
        if (!validIds.has(item.gastoId)) {
          return c.json(
            { error: `El gasto pendiente #${item.gastoId} no pertenece al período ${periodoParam}` },
            400,
          );
        }
      }
    }

    // Buscar últimos montos reales de servicios ejecutados del mes anterior para estimar
    const [reglasActivas, serviciosEjecutados] = await Promise.all([
      db
        .select()
        .from(gastosFijosMaestro)
        .where(and(eq(gastosFijosMaestro.userEmail, userEmail), eq(gastosFijosMaestro.activo, true))),
      db
        .select({
          reglaOrigenId: gastos.reglaOrigenId,
          precioCentavos: gastos.precioCentavos,
        })
        .from(gastos)
        .where(
          and(
            eq(gastos.userEmail, userEmail),
            eq(gastos.periodo, periodoParam),
            eq(gastos.tipo, 'servicio'),
            eq(gastos.estado, 'ejecutado'),
          ),
        )
        .orderBy(desc(gastos.id)),
    ]);

    const ultimosMontosServicios = new Map<number, number>();
    for (const s of serviciosEjecutados) {
      if (s.reglaOrigenId !== null && !ultimosMontosServicios.has(s.reglaOrigenId)) {
        ultimosMontosServicios.set(s.reglaOrigenId, s.precioCentavos);
      }
    }

    // Validar y aplicar ajustes de montos sobre el maestro (se impactan atómicamente en el batch)
    const reglasActivasMap = new Map(reglasActivas.map((r) => [r.id, r]));
    const ajustesMap = new Map<number, number>();
    for (const aj of body.ajustesMaestro) {
      if (!reglasActivasMap.has(aj.reglaId)) {
        return c.json({ error: `La regla #${aj.reglaId} no pertenece al maestro activo` }, 400);
      }
      ajustesMap.set(aj.reglaId, aj.montoCentavos);
    }

    const reglasConAjustes = reglasActivas.map((r) => {
      const ajustado = ajustesMap.get(r.id);
      if (ajustado === undefined) return r;
      if (r.tipo === 'servicio') ultimosMontosServicios.set(r.id, ajustado);
      return { ...r, montoCentavos: ajustado };
    });

    const generados = generarPendientesDelMes(periodoSig, reglasConAjustes, ultimosMontosServicios);

    const statements: BatchItem<'sqlite'>[] = [
      db.insert(periodos).values({
        userEmail,
        periodo: periodoSig,
        saldoInicialCentavos: body.saldoInicialCentavos,
        sueldoCentavos: body.sueldoCentavos,
        presupuestoSemanalCentavos:
          body.presupuestoSemanalCentavos ?? periodoActual.presupuestoSemanalCentavos,
        cerrado: false,
      }),
    ];

    for (const [reglaId, montoCentavos] of ajustesMap.entries()) {
      statements.push(
        db
          .update(gastosFijosMaestro)
          .set({ montoCentavos })
          .where(and(eq(gastosFijosMaestro.id, reglaId), eq(gastosFijosMaestro.userEmail, userEmail))),
      );
    }

    if (body.cerrarAnterior) {
      statements.push(
        db
          .update(periodos)
          .set({ cerrado: true })
          .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam))),
      );
    }

    for (const item of body.triage) {
      if (item.accion === 'arrastrar') {
        statements.push(
          db
            .update(gastos)
            .set({ periodo: periodoSig })
            .where(
              and(
                eq(gastos.id, item.gastoId),
                eq(gastos.userEmail, userEmail),
                eq(gastos.periodo, periodoParam),
              ),
            ),
        );
      } else {
        statements.push(
          db
            .delete(gastos)
            .where(
              and(
                eq(gastos.id, item.gastoId),
                eq(gastos.userEmail, userEmail),
                eq(gastos.periodo, periodoParam),
              ),
            ),
        );
      }
    }

    // Insertar de a uno en el mismo batch atómico para respetar el límite de 100 parámetros por query de D1
    for (const g of generados) {
      statements.push(
        db.insert(gastos).values({
          userEmail,
          ...g,
        }),
      );
    }

    try {
      await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `El período ${periodoSig} ya existe` }, 409);
      }
      throw err;
    }

    return c.json(
      {
        periodo: periodoSig,
        generadosCount: generados.length,
        arrastradosCount: body.triage.filter((t) => t.accion === 'arrastrar').length,
        descartadosCount: body.triage.filter((t) => t.accion === 'descartar').length,
      },
      201,
    );
  })
  .get('/:periodo/preview-generar-pendientes', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    if (!periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido' }, 400);
    }

    const periodoRow = await db
      .select({ periodo: periodos.periodo })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoRow) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }

    const resultado = await calcularPendientesFaltantes(db, userEmail, periodoParam);

    return c.json({
      totalCount: resultado.totalCount,
      aGenerarCount: resultado.aGenerarCount,
      yaExistentesCount: resultado.yaExistentesCount,
      pasadosCount: resultado.pasadosCount,
      items: resultado.items,
    });
  })
  .post('/:periodo/generar-pendientes', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.param('periodo');
    if (!periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido' }, 400);
    }

    const periodoRow = await db
      .select({ periodo: periodos.periodo, cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (!periodoRow) {
      return c.json({ error: 'Período no encontrado' }, 404);
    }
    if (periodoRow.cerrado) {
      return c.json({ error: `El período ${periodoParam} está cerrado` }, 409);
    }

    const resultado = await calcularPendientesFaltantes(db, userEmail, periodoParam);

    if (resultado.items.length > 0) {
      const statements: BatchItem<'sqlite'>[] = resultado.items.map((g) =>
        db.insert(gastos).values({ userEmail, ...g }),
      );
      await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
    }

    return c.json({
      generadosCount: resultado.aGenerarCount,
      omitidasCount: resultado.omitidasCount,
      pasadosCount: resultado.pasadosCount,
    });
  });
