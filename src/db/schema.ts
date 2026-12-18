import { sql } from 'drizzle-orm';
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const TIPO_GASTO = [
  'fijo',
  'unico',
  'variable',
  'servicio',
  'tarjeta',
  'tarjeta_usd',
] as const;
export type TipoGasto = (typeof TIPO_GASTO)[number];

export const ESTADO_GASTO = ['pendiente', 'ejecutado'] as const;
export type EstadoGasto = (typeof ESTADO_GASTO)[number];

export const TIPO_MAESTRO = ['fijo', 'servicio'] as const;
export type TipoMaestro = (typeof TIPO_MAESTRO)[number];

export const FRECUENCIA_MAESTRO = ['semanal', 'mensual', 'cantidad_fija'] as const;
export type FrecuenciaMaestro = (typeof FRECUENCIA_MAESTRO)[number];

export const MONEDA_SUSCRIPCION = ['ARS', 'USD'] as const;
export type MonedaSuscripcion = (typeof MONEDA_SUSCRIPCION)[number];

export const ESTADO_SUSCRIPCION = ['activa', 'cancelada'] as const;
export type EstadoSuscripcion = (typeof ESTADO_SUSCRIPCION)[number];

export const FRECUENCIA_SUSCRIPCION = ['mensual', 'anual'] as const;
export type FrecuenciaSuscripcion = (typeof FRECUENCIA_SUSCRIPCION)[number];

export const DEFAULT_PRESUPUESTO_SEMANAL_CENTAVOS = 20_000_000;
export const DEFAULT_FORMAS_PAGO = ['Efectivo', 'Santander', 'MP', 'PP'] as const;

export const periodos = sqliteTable(
  'periodos',
  {
    userEmail: text('user_email').notNull(),
    periodo: text('periodo').notNull(),
    saldoInicialCentavos: integer('saldo_inicial_centavos').notNull(),
    sueldoCentavos: integer('sueldo_centavos').notNull(),
    presupuestoSemanalCentavos: integer('presupuesto_semanal_centavos')
      .notNull()
      .default(DEFAULT_PRESUPUESTO_SEMANAL_CENTAVOS),
    cerrado: integer('cerrado', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [primaryKey({ columns: [t.userEmail, t.periodo] })],
);

export const tarjetas = sqliteTable(
  'tarjetas',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    nombre: text('nombre').notNull(),
    esTercero: integer('es_tercero', { mode: 'boolean' }).notNull().default(false),
    activa: integer('activa', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [uniqueIndex('tarjetas_user_nombre_uidx').on(t.userEmail, t.nombre)],
);

export const gastos = sqliteTable(
  'gastos',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    periodo: text('periodo').notNull(),
    precioCentavos: integer('precio_centavos').notNull(),
    dia: text('dia'),
    descripcion: text('descripcion').notNull(),
    categoria: text('categoria').notNull().default(''),
    formaPago: text('forma_pago').notNull().default('MP'),
    tipo: text('tipo').$type<TipoGasto>().notNull(),
    tarjetaId: integer('tarjeta_id').references(() => tarjetas.id),
    estado: text('estado').$type<EstadoGasto>().notNull(),
    esEstimado: integer('es_estimado', { mode: 'boolean' }).notNull().default(false),
    cuotaActual: integer('cuota_actual'),
    cuotaTotal: integer('cuota_total'),
    reglaOrigenId: integer('regla_origen_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [
    foreignKey({
      columns: [t.userEmail, t.periodo],
      foreignColumns: [periodos.userEmail, periodos.periodo],
      name: 'gastos_periodo_fk',
    }).onDelete('cascade'),
    index('gastos_user_periodo_idx').on(t.userEmail, t.periodo),
  ],
);

export const saldosReales = sqliteTable(
  'saldos_reales',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    periodo: text('periodo').notNull(),
    cuenta: text('cuenta').notNull(),
    montoCentavos: integer('monto_centavos').notNull(),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (t) => [
    foreignKey({
      columns: [t.userEmail, t.periodo],
      foreignColumns: [periodos.userEmail, periodos.periodo],
      name: 'saldos_reales_periodo_fk',
    }).onDelete('cascade'),
    uniqueIndex('saldos_reales_user_periodo_cuenta_uidx').on(t.userEmail, t.periodo, t.cuenta),
  ],
);

export const gastosFijosMaestro = sqliteTable(
  'gastos_fijos_maestro',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    nombre: text('nombre').notNull(),
    montoCentavos: integer('monto_centavos').notNull(),
    categoria: text('categoria').notNull().default(''),
    tipo: text('tipo').$type<TipoMaestro>().notNull(),
    frecuencia: text('frecuencia').$type<FrecuenciaMaestro>().notNull(),
    diaSemana: integer('dia_semana'),
    diaMes: integer('dia_mes'),
    cantidadMensual: integer('cantidad_mensual'),
    activo: integer('activo', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [index('gastos_fijos_maestro_user_idx').on(t.userEmail)],
);

export const suscripciones = sqliteTable(
  'suscripciones',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    nombre: text('nombre').notNull(),
    montoCentavos: integer('monto_centavos').notNull(),
    moneda: text('moneda').$type<MonedaSuscripcion>().notNull(),
    estado: text('estado').$type<EstadoSuscripcion>().notNull().default('activa'),
    frecuencia: text('frecuencia').$type<FrecuenciaSuscripcion>().notNull(),
    diaRenovacion: integer('dia_renovacion').notNull(),
    mesRenovacion: integer('mes_renovacion'),
  },
  (t) => [index('suscripciones_user_idx').on(t.userEmail)],
);

export const categorias = sqliteTable(
  'categorias',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    nombre: text('nombre').notNull(),
  },
  (t) => [uniqueIndex('categorias_user_nombre_uidx').on(t.userEmail, t.nombre)],
);

export const formasPago = sqliteTable(
  'formas_pago',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    nombre: text('nombre').notNull(),
  },
  (t) => [uniqueIndex('formas_pago_user_nombre_uidx').on(t.userEmail, t.nombre)],
);

export const templatesCargaRapida = sqliteTable(
  'templates_carga_rapida',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userEmail: text('user_email').notNull(),
    label: text('label').notNull(),
    descripcion: text('descripcion').notNull(),
    categoria: text('categoria').notNull().default(''),
    formaPago: text('forma_pago').notNull().default('MP'),
    tipo: text('tipo').$type<TipoGasto>().notNull().default('variable'),
    esNegativo: integer('es_negativo', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [uniqueIndex('templates_carga_rapida_user_label_uidx').on(t.userEmail, t.label)],
);
