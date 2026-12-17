# GastAr

PWA mobile-first de finanzas personales en ARS (patrimonio consolidado, cuartos fijos Q1–Q4, conciliación real vs teórico, tarjetas propias y de terceros, y apertura atómica de mes). Corre en **un único Cloudflare Worker** (Vite + React + Tailwind + Hono + D1 + Drizzle ORM) protegido por **Cloudflare Access**.

## Correr en local

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Copiar las variables locales de desarrollo (nunca commitear `.dev.vars`):
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   Editá `DEV_USER_EMAIL` y `ALLOWED_EMAILS` en `.dev.vars` con tu email. El bypass local solo funciona en `localhost`/`127.0.0.1` cuando `CF_ACCESS_AUD` no está definido.
3. Aplicar las migraciones D1 locales:
   ```bash
   npm run db:migrate:local
   ```
4. Levantar frontend, API Hono y D1 local en un solo proceso:
   ```bash
   npm run dev
   ```
5. Verificar tipos, tests y build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Primer deploy manual a Cloudflare + Access

1. Autenticarte en Wrangler y crear la base D1:
   ```bash
   npx wrangler login
   npx wrangler d1 create gastar-db
   ```
2. Pegar el `database_id` devuelto en `wrangler.jsonc` (reemplazando `00000000-0000-0000-0000-000000000000`).
3. Aplicar las migraciones en D1 remoto:
   ```bash
   npx wrangler d1 migrations apply gastar-db --remote
   ```
4. Configurar Cloudflare Zero Trust → Access → Applications (Self-hosted) sobre tu dominio (`gastar.<tu-subdominio>.workers.dev` o dominio propio) con una política Allow por emails (Google u OTP). Copiar el **Application Audience (AUD) Tag** y tu **Team Domain** (`<equipo>.cloudflareaccess.com`).
5. Cargar los secrets en el Worker (no definir `DEV_USER_EMAIL` en producción):
   ```bash
   npx wrangler secret put ALLOWED_EMAILS
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
   npx wrangler secret put CF_ACCESS_AUD
   ```
6. Desplegar:
   ```bash
   npm run deploy
   ```
