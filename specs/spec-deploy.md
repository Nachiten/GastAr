---
status: draft
updated: 2026-12-19
code:
  - wrangler.jsonc
  - package.json
  - index.html
  - public/_headers
  - public/sw.js
  - src/client/App.tsx
  - src/server/auth.ts
  - src/server/index.ts
  - src/server/types.ts
  - src/server/routes/gastos.ts
  - src/server/routes/periodos.ts
  - tests/server/api.test.ts
---

# Spec: Deploy Multi-Ambiente (Test y Producción) con Google Auth y Seguridad

## Resumen
Define la estrategia de despliegue de **GastAr** en **dos ambientes completamente aislados** en Cloudflare (`test` y `prod`), cada uno con su propia URL, su propio Worker, su propia base D1 y su propia protección de **Cloudflare Access** conectada a **Google Auth real**, manteniendo costo $0/mes, cero mezcla de datos y hardening de seguridad verificado.

## Comportamiento

### 1. Dos Ambientes Separados (`test` vs `prod`)

| Concepto | Ambiente `test` (primero a desplegar) | Ambiente `prod` (futuro, al cerrar v1) |
|---|---|---|
| Worker (`wrangler.jsonc`) | `gastar-test` (`env.test`) | `gastar` (top-level / default) |
| URL | `https://gastar-test.<subdominio>.workers.dev` (o `test.<dominio>`) | `https://gastar.<subdominio>.workers.dev` (o `<dominio>`) |
| Base de datos D1 | `gastar-db-test` (`database_id` propio) | `gastar-db` (`database_id` propio) |
| App Cloudflare Access | `GastAr Test` (con su propio `CF_ACCESS_AUD`) | `GastAr` (con su propio `CF_ACCESS_AUD`) |
| Secrets del Worker | `ALLOWED_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` (`--env test`) | `ALLOWED_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` |
| `DEV_USER_EMAIL` | **No configurar nunca** | **No configurar nunca** |
| Preview URLs | `preview_urls: false` | `preview_urls: false` |

**Regla de aislamiento:** Un JWT emitido por Cloudflare Access para `test` nunca sirve en `prod` (y viceversa) porque cada ambiente valida su propio `CF_ACCESS_AUD` en `src/server/auth.ts`.

### 2. Seguridad que ya provee Cloudflare (Plan Free)
- **Zero Trust / Cloudflare Access en el borde (antes de tu Worker):** bloquea todo tráfico no autenticado antes de ejecutar el Worker o consultar D1 (nadie externo puede spamear la DB ni consumir los 100k requests/día). Funciona directamente sobre `*.workers.dev` sin necesidad de dominio propio.
- **Mitigación DDoS L3/L4/L7** automática y sin límite de tráfico.
- **Topes duros en Plan Free:** Workers Free `100.000 req/día`, D1 Free `5M lecturas/día`, `100k escrituras/día`, `500 MB/DB`, `10 DBs`, y **7 días de Time Travel** (backups point-in-time).
- **Cookies de Access (`CF_Authorization`):** `HttpOnly`, `SameSite=Lax` (o `Strict`), y **Binding Cookie (`CF_Binding`)** para impedir replay de JWT robados.

### 3. Hardening ya implementado en código
- **Auth JWT (`src/server/auth.ts`):** verifica firma RS256 (`header.alg === 'RS256'` explícito), `exp`, `nbf`, `aud`, `iss`, rotación de `kid` con cooldown de 30s al refrescar JWKS, allowlist `ALLOWED_EMAILS` (fail-closed `403`) y bypass `DEV_USER_EMAIL` bloqueado fuera de `localhost`/`127.0.0.1` o cuando `CF_ACCESS_AUD` está presente.
- **CSRF + Payload + Headers (`src/server/index.ts`, `public/_headers`):**
  - Middleware CSRF en `POST`/`PUT`/`PATCH`/`DELETE`: rechaza `Sec-Fetch-Site !== 'same-origin'` y `Origin` distinto al origen del Worker (`403`).
  - Límite de cuerpo `bodyLimit` de `256 KB` (`413`).
  - Headers en `/api/*` (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`) y en estáticos vía `public/_headers` (incluyendo `Content-Security-Policy` con `frame-ancestors 'none'`).
- **Integridad de dominio y DB (`src/server/routes/gastos.ts`, `src/server/routes/periodos.ts`):**
  - Períodos cerrados (`cerrado = true`) rechazados en el servidor con `409 Conflict` en toda escritura de gastos, saldos reales o generación de pendientes (reabrir sigue permitido vía `PATCH /api/periodos/:periodo`).
  - Topes `.max(500)` en `triage` y `.max(200)` en `ajustesMaestro`, deduplicación de `gastoId` en `triage` (`400`), validación estricta de `?periodo` en `GET /api/gastos` (`400`), y captura de `UNIQUE constraint` → `409` en creación concurrente de períodos.
- **PWA detrás de Cloudflare Access (`index.html`, `public/sw.js`, `src/client/App.tsx`):**
  - `<link rel="manifest" href="/manifest.json" crossorigin="use-credentials" />` para enviar `CF_Authorization`.
  - `public/sw.js` no intercepta `/api/`.
  - Banner de error con botón **`Recargar sesión`** cuando vence la sesión de Cloudflare Access en móvil standalone.
- **Config y privacidad (`wrangler.jsonc`, `package.json`, `.gitignore`):**
  - `preview_urls: false` y `env.test` configurados en `wrangler.jsonc`.
  - Scripts `db:migrate:test` y `deploy:test` (cross-platform con `CLOUDFLARE_ENV=test`).
  - `inbox/*.xlsx` en `.gitignore` y planilla personal removida del tracking de git.

### 4. Bloqueantes manuales obligatorios antes del primer deploy de `test`

#### A. Acciones manuales que necesitás hacer vos (Google Cloud + Cloudflare Dashboard)

Sin estos pasos no se puede habilitar Google Auth ni proteger la URL de `test` (el token OAuth de `wrangler` no tiene permisos sobre Zero Trust Access):

- [ ] **1. Confirmar Plan Free en Cloudflare:** en *Cloudflare Dashboard → Workers & Pages / Billing* verificar que la cuenta está en plan Free (topes duros $0/mes).
- [ ] **2. Crear credencial Google OAuth (Google Cloud Console, una sola vez):**
  - Crear proyecto → *OAuth consent screen* → credencial **OAuth 2.0 Client ID** (*Web application*).
  - En *Authorized redirect URIs* agregar: `https://<tu-team-name>.cloudflareaccess.com/cdn-cgi/access/callback`.
  - Copiar `Client ID` y `Client Secret`.
- [ ] **3. Vincular Google IdP en Cloudflare Zero Trust:**
  - Ir a **Zero Trust → Settings → Authentication → Login methods → Add Google** con el `Client ID` y `Client Secret`.
  - Probar con el botón **Test** y confirmar que devuelva tu Gmail.
- [ ] **4. Habilitar Cloudflare Access sobre `gastar-test`** *(justo después del primer deploy en el bloque B)*:
  - Ir a **Workers & Pages → `gastar-test` → Settings → Domains & Routes → Enable Cloudflare Access** (y verificar que **Preview URLs** esté deshabilitado).
  - En la aplicación de Access creada (`gastar-test`):
    - **Policy (`Allow`):** restringir **solo** a tu Gmail (y los 1–2 emails invitados).
    - **Login methods:** dejar solo **Google** (desactivar One-time PIN si solo querés Google).
    - **Cookie settings:** `HttpOnly = ON`, `SameSite = Lax` (o `Strict`), **Enable Binding Cookie = ON**, `Session Duration = 24h` (o `7d` para mayor comodidad en PWA móvil).
  - Copiar el **Application Audience (AUD) Tag** y tu **`<tu-team-name>.cloudflareaccess.com`**.

#### B. Datos/OK que necesito de vos para ejecutar el deploy de `test` (por CLI)

Cuando me des el OK, puedo correr estos comandos desde el repo (o podés correrlos vos directo):

- [ ] **1. OK para crear la D1 remota `gastar-db-test`:**
  ```bash
  npx wrangler d1 create gastar-db-test
  ```
  Luego pegar el `database_id` real en `wrangler.jsonc` (`env.test.d1_databases[0].database_id`).
- [ ] **2. Aplicar migraciones remotas y hacer primer deploy de `test`:**
  ```bash
  npm run db:migrate:test
  npm run typecheck && npm test && npm run deploy:test
  ```
- [ ] **3. Cargar los 3 secrets en `gastar-test`** *(necesito que cargues o me pases: tu `CF_ACCESS_TEAM_DOMAIN`, el `CF_ACCESS_AUD` del paso A.4, y la lista `ALLOWED_EMAILS`; **NUNCA** cargar `DEV_USER_EMAIL`)*:
  ```bash
  npx wrangler secret put CF_ACCESS_TEAM_DOMAIN --env test   # <tu-team-name>.cloudflareaccess.com
  npx wrangler secret put CF_ACCESS_AUD --env test           # AUD Tag de gastar-test
  npx wrangler secret put ALLOWED_EMAILS --env test          # tuemail@gmail.com[,otro@gmail.com]
  ```

#### C. Verificación post-deploy en incógnito sobre la URL de `test`

- [ ] Abrir `https://gastar-test.<subdominio>.workers.dev` → redirige a Google Login vía Cloudflare Access.
- [ ] Probar con un email no autorizado → bloqueado en Access.
- [ ] Con tu Gmail autorizado → `GET /api/health` responde `200` con `{ "ok": true, "userEmail": "<tu-gmail>" }`.
- [ ] Verificar en DevTools Network que `/manifest.json` responde `200` JSON (no `302` al login) y que `X-Frame-Options: DENY` y `Content-Security-Policy` están presentes.
- [ ] Crear un período y un gasto, recargar con F5 y confirmar persistencia en `gastar-db-test`.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `wrangler.jsonc` | Configuración del Worker, Static Assets, `preview_urls: false`, binding D1 y ambiente `env.test` (pendiente pegar `database_id` real de `gastar-db-test`). |
| `package.json` | Scripts de build, migraciones D1 y deploy por ambiente (`db:migrate:test` y `deploy:test`). |
| `index.html` | Entrada HTML con `crossorigin="use-credentials"` en `/manifest.json` para PWA detrás de Cloudflare Access. |
| `public/_headers` | Security headers (CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) para estáticos servidos por Workers Assets. |
| `public/sw.js` | Service Worker mínimo para PWA sin interceptar `/api/`. |
| `src/client/App.tsx` | Shell SPA con detección de sesión expirada y botón `Recargar sesión`. |
| `src/server/auth.ts` | Verificación RS256 de JWT de Cloudflare Access (`alg`, `aud`, `iss`, `exp`, `nbf`, cooldown JWKS) y allowlist `ALLOWED_EMAILS`. |
| `src/server/index.ts` | App Hono, middleware CSRF, `bodyLimit` 256 KB, security headers y `/api/health`. |
| `src/server/types.ts` | Tipado de bindings `DB`, `ALLOWED_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`. |
| `src/server/routes/gastos.ts` | CRUD de gastos con bloqueo `409` en períodos cerrados y validación estricta de `?periodo`. |
| `src/server/routes/periodos.ts` | Endpoints de períodos con bloqueo `409` en períodos cerrados, topes/deduplicación en `iniciar-siguiente` y captura de `UNIQUE` → `409`. |
| `tests/server/api.test.ts` | Tests de integración incluyendo CSRF, períodos cerrados en backend y validación de `triage`. |

## Decisiones y shortcuts
- **Por qué Cloudflare Access + Google IdP en vez de OAuth en Hono:** cero manejo de sesiones/refresh tokens en el Worker, bloqueo Zero Trust antes de invocar el Worker o tocar D1, y `src/server/auth.ts` ya está implementado y probado.
- **Dos `CF_ACCESS_AUD` y dos D1 separados:** garantiza aislamiento total entre `test` y `prod`.
- **No subir seed de Excel a `test`:** `test` arranca limpio para probar onboarding, carga diaria, cierre de mes y Google Auth sin comprometer el bootstrap real de `prod`.
- **Pendiente para `prod` (cuando se habilite):** repetir pasos 4–9 para `gastar` / `gastar-db` (top-level en `wrangler.jsonc`) y, si se usa dominio propio, agregar `"workers_dev": false` para no exponer estáticos fuera del dominio protegido.
