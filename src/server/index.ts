import { Hono } from 'hono';
import { authMiddleware } from './auth';
import { periodosRoute } from './routes/periodos';
import { gastosRoute } from './routes/gastos';
import { configRoute } from './routes/config';
import type { AppEnv } from './types';

const api = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  })
  .use('*', authMiddleware)
  .get('/health', (c) => c.json({ ok: true, userEmail: c.get('userEmail') }))
  .route('/periodos', periodosRoute)
  .route('/gastos', gastosRoute)
  .route('/config', configRoute);

export const app = new Hono<AppEnv>().route('/api', api);

export type AppType = typeof app;

export default app;
