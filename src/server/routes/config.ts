import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  DEFAULT_FORMAS_PAGO,
  ESTADO_SUSCRIPCION,
  FRECUENCIA_MAESTRO,
  FRECUENCIA_SUSCRIPCION,
  MONEDA_SUSCRIPCION,
  TIPO_GASTO,
  TIPO_MAESTRO,
  categorias,
  formasPago,
  gastos,
  gastosFijosMaestro,
  periodos,
  saldosReales,
  suscripciones,
  tarjetas,
  templatesCargaRapida,
} from '../../db/schema';
import { MAX_MONTO_CENTAVOS } from '../../domain/presupuesto';
import type { AppEnv, AppVariables } from '../types';

export async function ensureFormasPago(db: AppVariables['db'], userEmail: string) {
  const existing = await db
    .select()
    .from(formasPago)
    .where(eq(formasPago.userEmail, userEmail))
    .orderBy(asc(formasPago.nombre));
  if (existing.length > 0) return existing;

  await db
    .insert(formasPago)
    .values(DEFAULT_FORMAS_PAGO.map((nombre) => ({ userEmail, nombre })))
    .onConflictDoNothing();

  return db
    .select()
    .from(formasPago)
    .where(eq(formasPago.userEmail, userEmail))
    .orderBy(asc(formasPago.nombre));
}

const montoCentavosSchema = z
  .number()
  .int()
  .min(-MAX_MONTO_CENTAVOS, 'Monto fuera de rango')
  .max(MAX_MONTO_CENTAVOS, 'Monto fuera de rango');

const categoriaSchema = z.object({
  nombre: z.string().trim().min(1).max(80),
});

const formaPagoSchema = z.object({
  nombre: z.string().trim().min(1).max(40),
});

const crearTemplateSchema = z.object({
  label: z.string().trim().min(1).max(40),
  descripcion: z.string().trim().min(1).max(200),
  categoria: z.string().trim().max(80).optional().default(''),
  formaPago: z.string().trim().min(1).max(40).optional().default('MP'),
  tipo: z.enum(TIPO_GASTO).optional().default('variable'),
  esNegativo: z.boolean().optional().default(false),
});

const actualizarTemplateSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  descripcion: z.string().trim().min(1).max(200).optional(),
  categoria: z.string().trim().max(80).optional(),
  formaPago: z.string().trim().min(1).max(40).optional(),
  tipo: z.enum(TIPO_GASTO).optional(),
  esNegativo: z.boolean().optional(),
});

const crearTarjetaSchema = z.object({
  nombre: z.string().trim().min(1).max(80),
  esTercero: z.boolean().optional().default(false),
});

const actualizarTarjetaSchema = z.object({
  nombre: z.string().trim().min(1).max(80).optional(),
  esTercero: z.boolean().optional(),
  activa: z.boolean().optional(),
});

const crearMaestroSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    montoCentavos: montoCentavosSchema,
    categoria: z.string().trim().max(80).optional().default(''),
    tipo: z.enum(TIPO_MAESTRO),
    frecuencia: z.enum(FRECUENCIA_MAESTRO),
    diaSemana: z.number().int().min(0).max(6).nullable().optional().default(null),
    diaMes: z.number().int().min(1).max(31).nullable().optional().default(null),
    cantidadMensual: z.number().int().min(1).max(31).nullable().optional().default(null),
    activo: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.frecuencia === 'semanal' && data.diaSemana === null) {
      ctx.addIssue({ code: 'custom', message: 'diaSemana es obligatorio para frecuencia semanal' });
    }
    if (data.frecuencia === 'mensual' && data.diaMes === null) {
      ctx.addIssue({ code: 'custom', message: 'diaMes es obligatorio para frecuencia mensual' });
    }
    if (data.frecuencia === 'cantidad_fija' && data.cantidadMensual === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'cantidadMensual es obligatorio para frecuencia cantidad_fija',
      });
    }
  });

const actualizarMaestroSchema = z.object({
  nombre: z.string().trim().min(1).max(120).optional(),
  montoCentavos: montoCentavosSchema.optional(),
  categoria: z.string().trim().max(80).optional(),
  tipo: z.enum(TIPO_MAESTRO).optional(),
  frecuencia: z.enum(FRECUENCIA_MAESTRO).optional(),
  diaSemana: z.number().int().min(0).max(6).nullable().optional(),
  diaMes: z.number().int().min(1).max(31).nullable().optional(),
  cantidadMensual: z.number().int().min(1).max(31).nullable().optional(),
  activo: z.boolean().optional(),
});

const crearSuscripcionSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    montoCentavos: montoCentavosSchema,
    moneda: z.enum(MONEDA_SUSCRIPCION),
    estado: z.enum(ESTADO_SUSCRIPCION).optional().default('activa'),
    frecuencia: z.enum(FRECUENCIA_SUSCRIPCION),
    diaRenovacion: z.number().int().min(1).max(31),
    mesRenovacion: z.number().int().min(1).max(12).nullable().optional().default(null),
  })
  .superRefine((data, ctx) => {
    if (data.frecuencia === 'anual' && data.mesRenovacion === null) {
      ctx.addIssue({ code: 'custom', message: 'mesRenovacion es obligatorio para suscripción anual' });
    }
  });

const actualizarSuscripcionSchema = z.object({
  nombre: z.string().trim().min(1).max(120).optional(),
  montoCentavos: montoCentavosSchema.optional(),
  moneda: z.enum(MONEDA_SUSCRIPCION).optional(),
  estado: z.enum(ESTADO_SUSCRIPCION).optional(),
  frecuencia: z.enum(FRECUENCIA_SUSCRIPCION).optional(),
  diaRenovacion: z.number().int().min(1).max(31).optional(),
  mesRenovacion: z.number().int().min(1).max(12).nullable().optional(),
});

const periodoRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

function csvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const isPlainNumber = /^-?\d+(\.\d+)?$/.test(str);
  const safe = !isPlainNumber && /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export const configRoute = new Hono<AppEnv>()
  // --- Tarjetas ---
  .get('/tarjetas', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(tarjetas)
      .where(eq(tarjetas.userEmail, userEmail))
      .orderBy(desc(tarjetas.activa), asc(tarjetas.esTercero), asc(tarjetas.nombre));
    return c.json({ tarjetas: list });
  })
  .post('/tarjetas', zValidator('json', crearTarjetaSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    try {
      const [creada] = await db
        .insert(tarjetas)
        .values({
          userEmail,
          nombre: body.nombre,
          esTercero: body.esTercero,
          activa: true,
        })
        .returning();
      return c.json({ tarjeta: creada }, 201);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe una tarjeta llamada "${body.nombre}"` }, 409);
      }
      throw err;
    }
  })
  .patch('/tarjetas/:id', zValidator('json', actualizarTarjetaSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }

    try {
      const [updated] = await db
        .update(tarjetas)
        .set(body)
        .where(and(eq(tarjetas.id, id), eq(tarjetas.userEmail, userEmail)))
        .returning();
      if (!updated) return c.json({ error: 'Tarjeta no encontrada' }, 404);
      return c.json({ tarjeta: updated });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: 'Ya existe otra tarjeta con ese nombre' }, 409);
      }
      throw err;
    }
  })
  .delete('/tarjetas/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const existente = await db
      .select()
      .from(tarjetas)
      .where(and(eq(tarjetas.id, id), eq(tarjetas.userEmail, userEmail)))
      .get();
    if (!existente) return c.json({ error: 'Tarjeta no encontrada' }, 404);

    const tieneGastos = await db
      .select({ id: gastos.id })
      .from(gastos)
      .where(and(eq(gastos.userEmail, userEmail), eq(gastos.tarjetaId, id)))
      .get();

    if (tieneGastos) {
      const [desactivada] = await db
        .update(tarjetas)
        .set({ activa: false })
        .where(and(eq(tarjetas.id, id), eq(tarjetas.userEmail, userEmail)))
        .returning();
      return c.json({ softDeleted: true, tarjeta: desactivada });
    }

    await db.delete(tarjetas).where(and(eq(tarjetas.id, id), eq(tarjetas.userEmail, userEmail)));
    return c.json({ softDeleted: false, deletedId: id });
  })

  // --- Maestro de Fijos y Servicios ---
  .get('/maestro', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(gastosFijosMaestro)
      .where(eq(gastosFijosMaestro.userEmail, userEmail))
      .orderBy(desc(gastosFijosMaestro.activo), asc(gastosFijosMaestro.tipo), asc(gastosFijosMaestro.nombre));
    return c.json({ maestro: list });
  })
  .post('/maestro', zValidator('json', crearMaestroSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    const [creado] = await db
      .insert(gastosFijosMaestro)
      .values({ userEmail, ...body })
      .returning();
    return c.json({ item: creado }, 201);
  })
  .patch('/maestro/:id', zValidator('json', actualizarMaestroSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }

    const existente = await db
      .select()
      .from(gastosFijosMaestro)
      .where(and(eq(gastosFijosMaestro.id, id), eq(gastosFijosMaestro.userEmail, userEmail)))
      .get();
    if (!existente) return c.json({ error: 'Regla no encontrada' }, 404);

    const mergedFrecuencia = body.frecuencia ?? existente.frecuencia;
    const mergedDiaSemana = body.diaSemana !== undefined ? body.diaSemana : existente.diaSemana;
    const mergedDiaMes = body.diaMes !== undefined ? body.diaMes : existente.diaMes;
    const mergedCantidad =
      body.cantidadMensual !== undefined ? body.cantidadMensual : existente.cantidadMensual;

    if (mergedFrecuencia === 'semanal' && mergedDiaSemana === null) {
      return c.json({ error: 'diaSemana es obligatorio para frecuencia semanal' }, 400);
    }
    if (mergedFrecuencia === 'mensual' && mergedDiaMes === null) {
      return c.json({ error: 'diaMes es obligatorio para frecuencia mensual' }, 400);
    }
    if (mergedFrecuencia === 'cantidad_fija' && mergedCantidad === null) {
      return c.json({ error: 'cantidadMensual es obligatorio para frecuencia cantidad_fija' }, 400);
    }

    const [updated] = await db
      .update(gastosFijosMaestro)
      .set(body)
      .where(and(eq(gastosFijosMaestro.id, id), eq(gastosFijosMaestro.userEmail, userEmail)))
      .returning();
    return c.json({ item: updated });
  })
  .delete('/maestro/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const [deleted] = await db
      .delete(gastosFijosMaestro)
      .where(and(eq(gastosFijosMaestro.id, id), eq(gastosFijosMaestro.userEmail, userEmail)))
      .returning();
    if (!deleted) return c.json({ error: 'Regla no encontrada' }, 404);
    return c.json({ deletedId: id });
  })

  // --- Suscripciones ---
  .get('/suscripciones', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(suscripciones)
      .where(eq(suscripciones.userEmail, userEmail))
      .orderBy(asc(suscripciones.estado), asc(suscripciones.diaRenovacion), asc(suscripciones.nombre));
    return c.json({ suscripciones: list });
  })
  .post('/suscripciones', zValidator('json', crearSuscripcionSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    const [creada] = await db
      .insert(suscripciones)
      .values({ userEmail, ...body })
      .returning();
    return c.json({ suscripcion: creada }, 201);
  })
  .patch('/suscripciones/:id', zValidator('json', actualizarSuscripcionSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }

    const existente = await db
      .select()
      .from(suscripciones)
      .where(and(eq(suscripciones.id, id), eq(suscripciones.userEmail, userEmail)))
      .get();
    if (!existente) return c.json({ error: 'Suscripción no encontrada' }, 404);

    const mergedFrecuencia = body.frecuencia ?? existente.frecuencia;
    const mergedMes =
      body.mesRenovacion !== undefined ? body.mesRenovacion : existente.mesRenovacion;
    if (mergedFrecuencia === 'anual' && mergedMes === null) {
      return c.json({ error: 'mesRenovacion es obligatorio para suscripción anual' }, 400);
    }

    const [updated] = await db
      .update(suscripciones)
      .set(body)
      .where(and(eq(suscripciones.id, id), eq(suscripciones.userEmail, userEmail)))
      .returning();
    return c.json({ suscripcion: updated });
  })
  .delete('/suscripciones/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const [deleted] = await db
      .delete(suscripciones)
      .where(and(eq(suscripciones.id, id), eq(suscripciones.userEmail, userEmail)))
      .returning();
    if (!deleted) return c.json({ error: 'Suscripción no encontrada' }, 404);
    return c.json({ deletedId: id });
  })

  // --- Categorías ---
  .get('/categorias', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(categorias)
      .where(eq(categorias.userEmail, userEmail))
      .orderBy(asc(categorias.nombre));
    return c.json({ categorias: list });
  })
  .post('/categorias', zValidator('json', categoriaSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    try {
      const [creada] = await db
        .insert(categorias)
        .values({ userEmail, nombre: body.nombre })
        .returning();
      return c.json({ categoria: creada }, 201);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe la categoría "${body.nombre}"` }, 409);
      }
      throw err;
    }
  })
  .patch('/categorias/:id', zValidator('json', categoriaSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    try {
      const [updated] = await db
        .update(categorias)
        .set({ nombre: body.nombre })
        .where(and(eq(categorias.id, id), eq(categorias.userEmail, userEmail)))
        .returning();
      if (!updated) return c.json({ error: 'Categoría no encontrada' }, 404);
      return c.json({ categoria: updated });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe la categoría "${body.nombre}"` }, 409);
      }
      throw err;
    }
  })
  .delete('/categorias/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const [deleted] = await db
      .delete(categorias)
      .where(and(eq(categorias.id, id), eq(categorias.userEmail, userEmail)))
      .returning();
    if (!deleted) return c.json({ error: 'Categoría no encontrada' }, 404);
    return c.json({ deletedId: id });
  })

  // --- Formas de pago (y cuentas para conciliación) ---
  .get('/formas-pago', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await ensureFormasPago(db, userEmail);
    return c.json({ formasPago: list });
  })
  .post('/formas-pago', zValidator('json', formaPagoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    try {
      const [creada] = await db
        .insert(formasPago)
        .values({ userEmail, nombre: body.nombre })
        .returning();
      return c.json({ formaPago: creada }, 201);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe la forma de pago "${body.nombre}"` }, 409);
      }
      throw err;
    }
  })
  .patch('/formas-pago/:id', zValidator('json', formaPagoSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    try {
      const [updated] = await db
        .update(formasPago)
        .set({ nombre: body.nombre })
        .where(and(eq(formasPago.id, id), eq(formasPago.userEmail, userEmail)))
        .returning();
      if (!updated) return c.json({ error: 'Forma de pago no encontrada' }, 404);
      return c.json({ formaPago: updated });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe la forma de pago "${body.nombre}"` }, 409);
      }
      throw err;
    }
  })
  .delete('/formas-pago/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const [deleted] = await db
      .delete(formasPago)
      .where(and(eq(formasPago.id, id), eq(formasPago.userEmail, userEmail)))
      .returning();
    if (!deleted) return c.json({ error: 'Forma de pago no encontrada' }, 404);
    return c.json({ deletedId: id });
  })

  // --- Templates de Carga Rápida ---
  .get('/templates', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const list = await db
      .select()
      .from(templatesCargaRapida)
      .where(eq(templatesCargaRapida.userEmail, userEmail))
      .orderBy(asc(templatesCargaRapida.id));
    return c.json({ templates: list });
  })
  .post('/templates', zValidator('json', crearTemplateSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const body = c.req.valid('json');
    try {
      const [creado] = await db
        .insert(templatesCargaRapida)
        .values({ userEmail, ...body })
        .returning();
      return c.json({ template: creado }, 201);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: `Ya existe un template llamado "${body.label}"` }, 409);
      }
      throw err;
    }
  })
  .patch('/templates/:id', zValidator('json', actualizarTemplateSchema), async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);
    const body = c.req.valid('json');
    if (Object.keys(body).length === 0) {
      return c.json({ error: 'No se enviaron campos para actualizar' }, 400);
    }
    try {
      const [updated] = await db
        .update(templatesCargaRapida)
        .set(body)
        .where(and(eq(templatesCargaRapida.id, id), eq(templatesCargaRapida.userEmail, userEmail)))
        .returning();
      if (!updated) return c.json({ error: 'Template no encontrado' }, 404);
      return c.json({ template: updated });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json({ error: 'Ya existe otro template con ese nombre' }, 409);
      }
      throw err;
    }
  })
  .delete('/templates/:id', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'ID inválido' }, 400);

    const [deleted] = await db
      .delete(templatesCargaRapida)
      .where(and(eq(templatesCargaRapida.id, id), eq(templatesCargaRapida.userEmail, userEmail)))
      .returning();
    if (!deleted) return c.json({ error: 'Template no encontrado' }, 404);
    return c.json({ deletedId: id });
  })

  // --- Exportación manual (.json / .csv) ---
  .get('/export', async (c) => {
    const db = c.get('db');
    const userEmail = c.get('userEmail');
    const format = c.req.query('format') === 'csv' ? 'csv' : 'json';
    const periodoParam = c.req.query('periodo');
    if (periodoParam !== undefined && !periodoRegex.test(periodoParam)) {
      return c.json({ error: 'Formato de período inválido (YYYY-MM)' }, 400);
    }

    const gastosQuery = db
      .select()
      .from(gastos)
      .where(
        periodoParam
          ? and(eq(gastos.userEmail, userEmail), eq(gastos.periodo, periodoParam))
          : eq(gastos.userEmail, userEmail),
      )
      .orderBy(desc(gastos.periodo), asc(gastos.dia), asc(gastos.id));

    const tarjetasQuery = db.select().from(tarjetas).where(eq(tarjetas.userEmail, userEmail));
    const suffix = periodoParam ? `-${periodoParam}` : '';

    if (format === 'csv') {
      const [tarjetasList, gastosList] = await Promise.all([tarjetasQuery, gastosQuery]);
      const tarjetasMap = new Map(tarjetasList.map((t) => [t.id, t.nombre]));
      const header = [
        'periodo',
        'dia',
        'descripcion',
        'categoria',
        'tipo',
        'estado',
        'forma_pago',
        'tarjeta',
        'monto',
        'moneda',
        'cuota_actual',
        'cuota_total',
        'es_estimado',
      ].join(',');

      const rows = gastosList.map((g) => {
        const moneda = g.tipo === 'tarjeta_usd' ? 'USD' : 'ARS';
        const monto = (g.precioCentavos / 100).toFixed(2);
        return [
          csvCell(g.periodo),
          csvCell(g.dia),
          csvCell(g.descripcion),
          csvCell(g.categoria),
          csvCell(g.tipo),
          csvCell(g.estado),
          csvCell(g.formaPago),
          csvCell(g.tarjetaId ? (tarjetasMap.get(g.tarjetaId) ?? '') : ''),
          csvCell(monto),
          csvCell(moneda),
          csvCell(g.cuotaActual),
          csvCell(g.cuotaTotal),
          csvCell(g.esEstimado ? 'si' : 'no'),
        ].join(',');
      });

      const csv = `\uFEFF${[header, ...rows].join('\n')}\n`;
      return new Response(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="gastar-gastos${suffix}.csv"`,
        },
      });
    }

    const [
      periodosList,
      tarjetasList,
      gastosList,
      saldosList,
      maestroList,
      suscripcionesList,
      categoriasList,
      formasPagoList,
      templatesList,
    ] = await Promise.all([
      db
        .select()
        .from(periodos)
        .where(eq(periodos.userEmail, userEmail))
        .orderBy(desc(periodos.periodo)),
      tarjetasQuery,
      gastosQuery,
      db
        .select()
        .from(saldosReales)
        .where(
          periodoParam
            ? and(eq(saldosReales.userEmail, userEmail), eq(saldosReales.periodo, periodoParam))
            : eq(saldosReales.userEmail, userEmail),
        ),
      db.select().from(gastosFijosMaestro).where(eq(gastosFijosMaestro.userEmail, userEmail)),
      db.select().from(suscripciones).where(eq(suscripciones.userEmail, userEmail)),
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
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      userEmail,
      periodos: periodosList,
      tarjetas: tarjetasList,
      categorias: categoriasList,
      formasPago: formasPagoList,
      templates: templatesList,
      gastos: gastosList,
      saldosReales: saldosList,
      maestro: maestroList,
      suscripciones: suscripcionesList,
    };
    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="gastar-backup${suffix}.json"`,
      },
    });
  });
