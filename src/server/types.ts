import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type * as schema from '../db/schema';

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
