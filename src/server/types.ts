import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { z } from 'zod';
import type * as schema from '../db/schema';
import { MAX_MONTO_CENTAVOS } from '../domain/presupuesto';

export const periodoRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

export const montoCentavosSchema = z
  .number()
  .int()
  .min(-MAX_MONTO_CENTAVOS, 'Monto fuera de rango')
  .max(MAX_MONTO_CENTAVOS, 'Monto fuera de rango');

export interface Env {
  DB: D1Database;
  ALLOWED_EMAILS?: string;
  DEV_USER_EMAIL?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
}

export interface AppVariables {
  userEmail: string;
  db: DrizzleD1Database<typeof schema>;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
