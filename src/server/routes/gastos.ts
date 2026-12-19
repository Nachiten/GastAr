import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { ESTADO_GASTO, TIPO_GASTO, gastos, periodos, tarjetas, type TipoGasto } from '../../db/schema';
import { hoyArgentina } from '../../domain/presupuesto';
import { montoCentavosSchema, periodoRegex, type AppEnv } from '../types';

const fechaRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function esTipoTarjeta(tipo: TipoGasto): boolean {
  return tipo === 'tarjeta' || tipo === 'tarjeta_usd';
}

function validarInvariantesTarjeta(data: {
  tipo: TipoGasto;
  tarjetaId: number | null;
  cuotaActual: number | null;
  cuotaTotal: number | null;
}): string | null {
  if (esTipoTarjeta(data.tipo)) {
    if (data.tarjetaId === null) {
      return 'tarjetaId es obligatorio para gastos de tipo tarjeta o tarjeta_usd';
    }
    if (
      data.cuotaActual !== null &&
      data.cuotaTotal !== null &&
      data.cuotaActual > data.cuotaTotal
    ) {
      return 'cuotaActual no puede ser mayor a cuotaTotal';
    }
  } else {
    if (data.tarjetaId !== null) {
      return 'tarjetaId solo está permitido para gastos de tipo tarjeta o tarjeta_usd';
    }
    if (data.cuotaActual !== null || data.cuotaTotal !== null) {
      return 'cuotaActual y cuotaTotal solo están permitidos para gastos de tipo tarjeta o tarjeta_usd';
    }
  }
  return null;
}

const crearGastoSchema = z.object({
  periodo: z.string().regex(periodoRegex),
  precioCentavos: montoCentavosSchema,
  dia: z.string().regex(fechaRegex).nullable().optional(),
  descripcion: z.string().trim().min(1).max(200),
  categoria: z.string().trim().max(80).optional().default(''),
  formaPago: z.string().trim().min(1).max(40).optional().default('MP'),
  tipo: z.enum(TIPO_GASTO).default('variable'),
  tarjetaId: z.number().int().positive().nullable().optional().default(null),
  estado: z.enum(ESTADO_GASTO).default('ejecutado'),
  esEstimado: z.boolean().optional().default(false),
  cuotaActual: z.number().int().positive().nullable().optional().default(null),
  cuotaTotal: z.number().int().positive().nullable().optional().default(null),
  reglaOrigenId: z.number().int().positive().nullable().optional().default(null),
});

const actualizarGastoSchema = z.object({
  periodo: z.string().regex(periodoRegex).optional(),
  precioCentavos: montoCentavosSchema.optional(),
  dia: z.string().regex(fechaRegex).nullable().optional(),
  descripcion: z.string().trim().min(1).max(200).optional(),
  categoria: z.string().trim().max(80).optional(),
  formaPago: z.string().trim().min(1).max(40).optional(),
  tipo: z.enum(TIPO_GASTO).optional(),
  tarjetaId: z.number().int().positive().nullable().optional(),
  estado: z.enum(ESTADO_GASTO).optional(),
  esEstimado: z.boolean().optional(),
  cuotaActual: z.number().int().positive().nullable().optional(),
  cuotaTotal: z.number().int().positive().nullable().optional(),
});

const pagarGastoSchema = z.object({
  precioCentavos: montoCentavosSchema.optional(),
  formaPago: z.string().trim().min(1).max(40).optional(),
  dia: z.string().regex(fechaRegex).optional(),
});

const pagarTarjetasLoteSchema = z.object({
  periodo: z.string().regex(periodoRegex),
  tarjetaId: z.number().int().positive().optional(),
  formaPago: z.string().trim().min(1).max(40).optional(),
  dia: z.string().regex(fechaRegex).optional(),
});

export const gastosRoute = new Hono<AppEnv>()
  .get('/', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.query('periodo');
    const estadoParam = c.req.query('estado');
    const tipoParam = c.req.query('tipo');

    const conditions = [eq(gastos.userEmail, userEmail)];
    if (periodoParam !== undefined) {
      if (!periodoRegex.test(periodoParam)) {
        return c.json({ error: 'Período inválido (YYYY-MM)' }, 400);
      }
      conditions.push(eq(gastos.periodo, periodoParam));
    }
    if (estadoParam === 'pendiente' || estadoParam === 'ejecutado') {
      conditions.push(eq(gastos.estado, estadoParam));
    }
    if (tipoParam && (TIPO_GASTO as readonly string[]).includes(tipoParam)) {
      conditions.push(eq(gastos.tipo, tipoParam as TipoGasto));
    }

    const list = await db
      .select()
      .from(gastos)
      .where(and(...conditions))
      .orderBy(sql`${gastos.dia} IS NULL`, asc(gastos.dia), desc(gastos.id));

    return c.json({ gastos: list });
  })
  .post('/', zValidator('json', crearGastoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');

    const errorInvariante = validarInvariantesTarjeta({
      tipo: body.tipo,
      tarjetaId: body.tarjetaId,
      cuotaActual: body.cuotaActual,
      cuotaTotal: body.cuotaTotal,
    });
    if (errorInvariante) {
      return c.json({ error: errorInvariante }, 400);
    }

    const periodoRow = await db
      .select({ periodo: periodos.periodo, cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, body.periodo)))
      .get();
    if (!periodoRow) {
      return c.json({ error: `El período ${body.periodo} no existe` }, 404);
    }
    if (periodoRow.cerrado) {
      return c.json({ error: `El período ${body.periodo} está cerrado` }, 409);
    }

    if (body.tarjetaId !== null) {
      const tarjetaRow = await db
        .select({ id: tarjetas.id })
        .from(tarjetas)
        .where(and(eq(tarjetas.id, body.tarjetaId), eq(tarjetas.userEmail, userEmail)))
        .get();
      if (!tarjetaRow) {
        return c.json({ error: 'Tarjeta no encontrada' }, 404);
      }
    }

    const diaFinal = body.dia ?? (body.estado === 'ejecutado' ? hoyArgentina() : null);
    const esEstimadoFinal = body.estado === 'ejecutado' ? false : body.esEstimado;

    const [creado] = await db
      .insert(gastos)
      .values({
        userEmail,
        periodo: body.periodo,
        precioCentavos: body.precioCentavos,
        dia: diaFinal,
        descripcion: body.descripcion,
        categoria: body.categoria,
        formaPago: body.formaPago,
        tipo: body.tipo,
        tarjetaId: body.tarjetaId,
        estado: body.estado,
        esEstimado: esEstimadoFinal,
        cuotaActual: body.cuotaActual,
        cuotaTotal: body.cuotaTotal,
        reglaOrigenId: body.reglaOrigenId,
      })
      .returning();

    return c.json({ gasto: creado }, 201);
  })
  .patch('/:id', zValidator('json', actualizarGastoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'ID inválido' }, 400);
    }
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }

    const existente = await db
      .select()
      .from(gastos)
      .where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)))
      .get();
    if (!existente) {
      return c.json({ error: 'Gasto no encontrado' }, 404);
    }

    const periodoOrigen = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, existente.periodo)))
      .get();
    if (periodoOrigen?.cerrado) {
      return c.json({ error: `El período ${existente.periodo} está cerrado` }, 409);
    }

    const mergedTipo = body.tipo ?? existente.tipo;
    const mergedTarjetaId = body.tarjetaId !== undefined ? body.tarjetaId : existente.tarjetaId;
    const mergedCuotaActual =
      body.cuotaActual !== undefined ? body.cuotaActual : existente.cuotaActual;
    const mergedCuotaTotal =
      body.cuotaTotal !== undefined ? body.cuotaTotal : existente.cuotaTotal;

    const errorInvariante = validarInvariantesTarjeta({
      tipo: mergedTipo,
      tarjetaId: mergedTarjetaId,
      cuotaActual: mergedCuotaActual,
      cuotaTotal: mergedCuotaTotal,
    });
    if (errorInvariante) {
      return c.json({ error: errorInvariante }, 400);
    }

    if (body.periodo && body.periodo !== existente.periodo) {
      const periodoRow = await db
        .select({ periodo: periodos.periodo, cerrado: periodos.cerrado })
        .from(periodos)
        .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, body.periodo)))
        .get();
      if (!periodoRow) {
        return c.json({ error: `El período ${body.periodo} no existe` }, 404);
      }
      if (periodoRow.cerrado) {
        return c.json({ error: `El período ${body.periodo} está cerrado` }, 409);
      }
    }

    if (mergedTarjetaId !== null && mergedTarjetaId !== existente.tarjetaId) {
      const tarjetaRow = await db
        .select({ id: tarjetas.id })
        .from(tarjetas)
        .where(and(eq(tarjetas.id, mergedTarjetaId), eq(tarjetas.userEmail, userEmail)))
        .get();
      if (!tarjetaRow) {
        return c.json({ error: 'Tarjeta no encontrada' }, 404);
      }
    }

    const updates: Partial<typeof gastos.$inferInsert> = { ...body };
    if (body.estado === 'ejecutado') {
      if (body.esEstimado === undefined) updates.esEstimado = false;
      const resultingDia = body.dia !== undefined ? body.dia : existente.dia;
      if (resultingDia === null) updates.dia = hoyArgentina();
    }

    const [actualizado] = await db
      .update(gastos)
      .set(updates)
      .where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)))
      .returning();

    return c.json({ gasto: actualizado });
  })
  .post('/:id/pagar', zValidator('json', pagarGastoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'ID inválido' }, 400);
    }
    const body = c.req.valid('json');

    const existente = await db
      .select()
      .from(gastos)
      .where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)))
      .get();
    if (!existente) {
      return c.json({ error: 'Gasto no encontrado' }, 404);
    }

    const periodoRow = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, existente.periodo)))
      .get();
    if (periodoRow?.cerrado) {
      return c.json({ error: `El período ${existente.periodo} está cerrado` }, 409);
    }

    const [actualizado] = await db
      .update(gastos)
      .set({
        estado: 'ejecutado',
        esEstimado: false,
        precioCentavos: body.precioCentavos ?? existente.precioCentavos,
        formaPago: body.formaPago ?? existente.formaPago,
        dia: body.dia ?? existente.dia ?? hoyArgentina(),
      })
      .where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)))
      .returning();

    return c.json({ gasto: actualizado });
  })
  .post('/pagar-tarjetas-lote', zValidator('json', pagarTarjetasLoteSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');

    const periodoRow = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, body.periodo)))
      .get();
    if (periodoRow?.cerrado) {
      return c.json({ error: `El período ${body.periodo} está cerrado` }, 409);
    }

    const conditions = [
      eq(gastos.userEmail, userEmail),
      eq(gastos.periodo, body.periodo),
      eq(gastos.estado, 'pendiente'),
      inArray(gastos.tipo, ['tarjeta', 'tarjeta_usd']),
    ];
    if (body.tarjetaId !== undefined) {
      conditions.push(eq(gastos.tarjetaId, body.tarjetaId));
    }

    const updates: Partial<typeof gastos.$inferInsert> = {
      estado: 'ejecutado',
      esEstimado: false,
      dia: body.dia ?? hoyArgentina(),
    };
    if (body.formaPago) {
      updates.formaPago = body.formaPago;
    }

    const actualizados = await db
      .update(gastos)
      .set(updates)
      .where(and(...conditions))
      .returning({ id: gastos.id });

    return c.json({ actualizadosCount: actualizados.length });
  })
  .delete('/pendientes', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const periodoParam = c.req.query('periodo');
    if (!periodoParam || !periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Período inválido (YYYY-MM)' }, 400);
    }

    const periodoRow = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, periodoParam)))
      .get();
    if (periodoRow?.cerrado) {
      return c.json({ error: `El período ${periodoParam} está cerrado` }, 409);
    }

    const deleted = await db
      .delete(gastos)
      .where(
        and(
          eq(gastos.userEmail, userEmail),
          eq(gastos.periodo, periodoParam),
          eq(gastos.estado, 'pendiente'),
        ),
      )
      .returning({ id: gastos.id });

    return c.json({ deletedCount: deleted.length });
  })
  .delete('/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'ID inválido' }, 400);
    }

    const existente = await db
      .select({ id: gastos.id, periodo: gastos.periodo })
      .from(gastos)
      .where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)))
      .get();
    if (!existente) {
      return c.json({ error: 'Gasto no encontrado' }, 404);
    }

    const periodoRow = await db
      .select({ cerrado: periodos.cerrado })
      .from(periodos)
      .where(and(eq(periodos.userEmail, userEmail), eq(periodos.periodo, existente.periodo)))
      .get();
    if (periodoRow?.cerrado) {
      return c.json({ error: `El período ${existente.periodo} está cerrado` }, 409);
    }

    await db.delete(gastos).where(and(eq(gastos.id, id), eq(gastos.userEmail, userEmail)));
    return c.json({ deletedId: id });
  });
