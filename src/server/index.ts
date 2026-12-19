import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { authMiddleware } from './auth';
import { periodosRoute } from './routes/periodos';
import { gastosRoute } from './routes/gastos';
import { configRoute } from './routes/config';
import type { AppEnv } from './types';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MAX_BODY_BYTES = 256 * 1024;

const api = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
  })
  .use('*', async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method)) {
      const secFetchSite = c.req.header('sec-fetch-site');
      if (secFetchSite && secFetchSite !== 'same-origin') {
        return c.json({ error: 'Solicitud cross-site bloqueada (CSRF)' }, 403);
      }
      const origin = c.req.header('origin');
      if (origin && origin !== new URL(c.req.url).origin) {
        return c.json({ error: 'Origen no permitido (CSRF)' }, 403);
      }
    }
    await next();
  })
  .use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: 'Payload demasiado grande (máx. 256 KB)' }, 413),
    }),
  )
  .use('*', authMiddleware)
  .get('/health', (c) => c.json({ ok: true, userEmail: c.get('userEmail') }))
  .route('/periodos', periodosRoute)
  .route('/gastos', gastosRoute)
  .route('/config', configRoute);

export const app = new Hono<AppEnv>().route('/api', api);

export type AppType = typeof app;

export default app;
