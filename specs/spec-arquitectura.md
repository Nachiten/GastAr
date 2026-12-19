---
status: active
updated: 2026-12-18
code:
  - wrangler.jsonc
  - vite.config.ts
  - src/db/schema.ts
  - src/server/index.ts
  - src/server/auth.ts
  - src/server/types.ts
  - src/client/api.ts
  - src/client/App.tsx
  - src/client/format.ts
  - public/manifest.json
  - public/sw.js
  - tests/server/auth.test.ts
  - tests/server/api.test.ts
  - tests/e2e/excel-paridad.test.ts
---

# Spec: Arquitectura e Infraestructura (GastAr)

## Resumen
Define la infraestructura exacta, el stack técnico, el esquema de base de datos y las convenciones de código para **GastAr**: una PWA mobile-first de finanzas personales desplegada en **un único Cloudflare Worker** (Static Assets + API Hono) con **Cloudflare D1 (SQLite)**, **Drizzle ORM** y **Cloudflare Access** multi-usuario (aislado por `user_email`).

## Comportamiento

### 1. Infraestructura y Despliegue ($0/mes, sin pausas)
- **Compute + Hosting (1 solo Worker):** Cloudflare Workers con **Workers Static Assets** integrados vía `@cloudflare/vite-plugin` (`run_worker_first: ["/api/*"]`, `not_found_handling: "single-page-application"`).
  - Los estáticos de la SPA (`dist/`) se sirven gratis sin consumir cuota de invocaciones.
  - Todo request a `/api/*` ejecuta el backend Hono en el mismo Worker (mismo dominio, cero CORS) y devuelve `Cache-Control: no-store`.
- **Base de datos:** Cloudflare D1 (SQLite gestionado) con Time Travel (backups automáticos) y exportación manual a `.json`/`.csv` desde la app (`GET /api/config/export`).
- **Dominio y HTTPS:** Automático vía Cloudflare (`*.workers.dev` o dominio propio), cubriendo el requisito HTTPS para instalar la PWA en Chrome/Safari móvil.
- **Deploy:** `npm run deploy` (`vite build && wrangler deploy`) + `wrangler d1 migrations apply gastar-db --remote`.
- **Desarrollo local:** `npm run dev` (Vite + `@cloudflare/vite-plugin` levanta front, Hono y D1 local en un solo proceso) + `npm run db:migrate:local`.

### 2. Autenticación y Privacidad (Multi-usuario por allowlist)
- **Capa principal (Zero Trust en el borde):** **Cloudflare Access** delante del Worker con allowlist de emails (login con Google o OTP por email). Ningún request no autenticado llega al Worker ni al HTML.
- **Verificación y aislamiento en el backend (`src/server/auth.ts`):** Middleware de Hono en `/api/*` (incluyendo `/api/health`) que:
  - Valida el JWT RS256 del header `Cf-Access-Jwt-Assertion` contra las claves públicas JWKS de Cloudflare Access (`CF_ACCESS_TEAM_DOMAIN` + `CF_ACCESS_AUD`), con caché en memoria de 5 minutos y reintento único ante rotación de `kid`.
  - Extrae el `email` autenticado (normalizado en minúsculas), verifica que esté en `ALLOWED_EMAILS` (lista separada por comas; si no está responde `403`) e inyecta `userEmail` y `db` (Drizzle sobre `c.env.DB`) en el contexto.
  - Todas las queries filtran por `user_email` (cada email tiene su propio patrimonio aislado).
- **Desarrollo local seguro:** El bypass con `DEV_USER_EMAIL` (definido en `.dev.vars`) solo se habilita si `CF_ACCESS_AUD` **no** está configurado **y** tanto la URL del request como el header `Host` corresponden a `localhost` o `127.0.0.1`. Nunca puede activarse en producción.

### 3. Forma de Codear: Front, Back y Dominio

#### Estructura del proyecto
```text
src/
  client/               # Frontend SPA/PWA (Vite + React 19 + TypeScript + Tailwind v4)
    main.tsx
    App.tsx             # Shell principal (Dashboard, Movimientos, Pendientes, Config) + atajo N + onboarding
    api.ts              # Cliente RPC tipado (Hono hc) contra /api/*
    format.ts           # Parseo/formateo de montos ARS/USD, fechas y etiquetas
    index.css           # Estilos globales y tema oscuro
    pages/
      Dashboard.tsx
      Movimientos.tsx
      Pendientes.tsx
      Config.tsx
      config/           # MaestroTab, SuscripcionesTab, TemplatesTab, CategoriasTab, FormasPagoTab, TarjetasTab, PeriodoExportTab
    components/         # QuickAddModal, NewMonthModal, EditModal, ConfirmDialog
  server/               # Backend Hono (corre en el mismo Worker bajo /api/*)
    index.ts            # App Hono, Cache-Control no-store, authMiddleware, /health y montaje de rutas
    auth.ts             # Verificación JWT Cloudflare Access, JWKS cache, allowlist y bypass local
    types.ts            # Tipos de bindings (AppEnv)
    routes/             # periodos.ts, gastos.ts, config.ts
  domain/               # Lógica pura compartida (SIN dependencias de React ni D1)
    presupuesto.ts      # Cuartos (Q1–Q4), saldo teórico, utilizable, error de cálculo, bloques dashboard
    recurrencia.ts      # Generación de fijos y servicios semanales/mensuales/cantidad_fija
  db/
    schema.ts           # Esquema Drizzle ORM para D1 (SQLite)
    migrations/         # Migraciones SQL generadas por drizzle-kit
public/
  manifest.json         # Manifiesto PWA para instalación en móvil
  sw.js                 # Service Worker mínimo para instalabilidad PWA
  icons/                # Íconos PWA SVG (icon-192.svg, icon-512.svg)
tests/
  domain/               # Vitest: presupuesto, recurrencia, format
  server/               # Vitest: auth (JWT/allowlist/bypass) y API completa sobre d1-shim
  e2e/                  # Vitest: paridad contra Excel de referencia
```

#### Reglas de código
- **Separación estricta de dominio:** Toda regla de cálculo (cuartos Q1–Q4, saldos, conciliación, recurrencias) vive en `src/domain/` como funciones puras en TypeScript. Se testea con **Vitest** en milisegundos sin levantar Vite ni D1.
- **Frontend simple y liviano:** React + Tailwind CSS sin SSR, sin Redux y sin librerías pesadas de componentes. Estado local simple + llamadas al backend mediante el cliente tipado `hc` de Hono (tipos compartidos automáticamente desde `src/server/`).
- **Backend mínimo en Hono:** Rutas REST/RPC en `src/server/routes/`, validación de payloads con **Zod** (`@hono/zod-validator`) y queries tipadas con Drizzle sobre el binding `c.env.DB`, siempre filtrando por `user_email`.
- **Zona horaria fija (`America/Argentina/Buenos_Aires`):** Cloudflare Workers corre en UTC. Toda fecha de negocio ("hoy", cálculo de cuartos Q1–Q4, apertura de mes, generación de pendientes) se calcula en `America/Argentina/Buenos_Aires` (nunca `new Date()` en UTC).
- **PWA mínima:** `public/manifest.json` + `public/sw.js` liviano para instalabilidad a pantalla completa en Chrome/Safari (sin cacheo agresivo de datos financieros).

### 4. Base de Datos (D1 / SQLite + Drizzle ORM)
- **Aislamiento por usuario:** Todas las tablas llevan `user_email TEXT NOT NULL`. Ningún endpoint acepta `user_email` del body; siempre sale del middleware de autenticación.
- **Dinero en enteros (centavos):** Todos los montos se almacenan como `INTEGER` en centavos (`precio_centavos`, ej. `$45.000` → `4500000`, negativos para rendimientos/reintegros), con tope `MAX_MONTO_CENTAVOS = 9_999_999_999_999` (11 dígitos enteros: `99.999.999.999,99`) validado en UI y Zod. Nunca `REAL`/`FLOAT`. Para `tipo = 'tarjeta_usd'`, `precio_centavos` guarda centavos de USD y queda excluido de toda suma en ARS.
- **Fechas y períodos:** `periodo` como `TEXT` (`YYYY-MM`), `dia` como `TEXT` ISO (`YYYY-MM-DD`, nullable solo en pendientes sin fecha fija).
- **Atomicidad:** Operaciones multi-escritura ("Iniciar Nuevo Mes" y "Generar pendientes") se ejecutan dentro de un `db.batch()` atómico de D1, insertando de a una fila dentro del batch para respetar el límite de 100 parámetros por query de D1.

#### Tablas principales
1. `periodos`: PK compuesta `(user_email, periodo)` (`YYYY-MM`), `saldo_inicial_centavos`, `sueldo_centavos`, `presupuesto_semanal_centavos` (default `20000000`), `cerrado` (boolean, default `false`), `created_at`.
2. `tarjetas`: `id` (PK), `user_email`, `nombre`, `es_tercero` (boolean, default `false`, separa tarjetas de terceros para rendir cuentas), `activa` (boolean, default `true`). `UNIQUE(user_email, nombre)`.
3. `gastos`: `id` (PK), `user_email`, `periodo` (FK → `periodos(user_email, periodo)` `ON DELETE CASCADE`), `precio_centavos`, `dia` (nullable `YYYY-MM-DD`), `descripcion`, `categoria` (default `''`), `forma_pago` (default `'MP'`), `tipo` (`fijo | unico | variable | servicio | tarjeta | tarjeta_usd`), `tarjeta_id` (nullable FK → `tarjetas(id)`, obligatorio si `tipo` es `tarjeta | tarjeta_usd` y nulo en el resto), `estado` (`pendiente | ejecutado`), `es_estimado` (boolean, default `false`), `cuota_actual` (nullable int, solo válido si `tipo` es `tarjeta | tarjeta_usd`), `cuota_total` (nullable int, solo válido si `tipo` es `tarjeta | tarjeta_usd`), `regla_origen_id` (nullable int), `created_at`.
4. `saldos_reales`: `id` (PK), `user_email`, `periodo` (FK → `periodos` `ON DELETE CASCADE`), `cuenta`, `monto_centavos`, `updated_at`. `UNIQUE(user_email, periodo, cuenta)`.
5. `gastos_fijos_maestro`: `id` (PK), `user_email`, `nombre`, `monto_centavos`, `categoria` (default `''`), `tipo` (`fijo | servicio`), `frecuencia` (`semanal | mensual | cantidad_fija`), `dia_semana` (nullable 0–6), `dia_mes` (nullable 1–31), `cantidad_mensual` (nullable int), `activo` (boolean, default `true`).
6. `suscripciones`: `id` (PK), `user_email`, `nombre`, `monto_centavos`, `moneda` (`ARS | USD`), `estado` (`activa | cancelada`, default `'activa'`), `frecuencia` (`mensual | anual`), `dia_renovacion` (int), `mes_renovacion` (nullable int).
7. `categorias`: `id` (PK), `user_email`, `nombre`. `UNIQUE(user_email, nombre)`.
8. `formas_pago`: `id` (PK), `user_email`, `nombre`. `UNIQUE(user_email, nombre)`. Precarga automática por usuario con `Efectivo`, `Santander`, `MP`, `PP`.
9. `templates_carga_rapida`: `id` (PK), `user_email`, `label`, `descripcion`, `categoria` (default `''`), `forma_pago` (default `'MP'`), `tipo` (default `'variable'`), `es_negativo` (boolean, default `false`). `UNIQUE(user_email, label)`.

### 5. Testing y Calidad
- **Tests (`npm test` / Vitest):**
  - `tests/domain/`: cuartos Q1–Q4 con timezone Argentina y meses pasados/futuros/cerrados, exclusión de `tarjeta_usd`, error de conciliación, generación de viernes/días por mes, parseo y formateo de montos.
  - `tests/server/`: verificación de JWT, rotación de claves, allowlist y bypass local en `auth.test.ts`; contratos HTTP, invariantes de tarjeta, aislamiento multi-usuario, wizard atómico de nuevo mes, generación de pendientes y exportación en `api.test.ts` (con `d1-shim.ts`).
  - `tests/e2e/excel-paridad.test.ts`: replay de referencia contra la API Hono verificando paridad con el Excel original.
- **Verificación de tipos:** `npm run typecheck` (`tsc --noEmit`) antes de cada deploy.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `wrangler.jsonc` | Configuración del Worker, Static Assets, binding D1 y carpeta de migraciones. |
| `vite.config.ts` | Build de React + Tailwind v4 + `@cloudflare/vite-plugin`. |
| `src/db/schema.ts` | Definición de las 9 tablas SQLite/D1, constantes de enums/defaults y constraints con Drizzle ORM. |
| `src/server/index.ts` | App Hono, header `Cache-Control: no-store`, middleware de auth, `/api/health` y montaje de rutas `/api/*`. |
| `src/server/auth.ts` | Verificación RS256 de JWT Cloudflare Access, caché JWKS, allowlist `ALLOWED_EMAILS` y bypass local restringido. |
| `src/server/types.ts` | Definición de `AppEnv` (bindings D1, env vars de auth y variables de contexto). |
| `src/client/api.ts` | Cliente RPC tipado (`hc<AppType>`) y helper `readJsonOrThrow` para consumir `/api/*` desde React. |
| `src/client/App.tsx` | Shell SPA, navegación Dashboard/Movimientos/Pendientes/Config, onboarding inicial, atajo de teclado `N` y modales globales. |
| `src/client/format.ts` | Formateo y parseo de montos ARS/USD (con tope de 11 dígitos), fechas y nombres de período. |
| `public/manifest.json` | Manifiesto PWA para instalación en móvil. |
| `public/sw.js` | Service Worker mínimo para instalabilidad PWA. |

## Decisiones y shortcuts
- **Por qué Vite + React + Hono en 1 Worker y no Next.js:** Para un ABM privado no hace falta SSR ni adaptadores pesados (`@opennextjs/cloudflare`); 1 Worker con Static Assets + Hono da dev instantáneo, cero CORS, bundle mínimo y deploy directo.
- **Por qué Cloudflare D1 y no Supabase free:** En D1 no existe pausa automática por inactividad tras 7 días, manteniendo costo $0/mes.
- **Por qué Drizzle y no Prisma:** Bundle mínimo compatible con Workers y migraciones SQL puras sobre D1.
- **Por qué centavos enteros con tope de 11 dígitos:** Evita errores de redondeo de punto flotante en SQLite y mantiene todos los cálculos dentro de `Number.MAX_SAFE_INTEGER`.
- **Por qué `Cache-Control: no-store` en `/api/*`:** Evita que el navegador o SW sirvan respuestas cacheadas de saldos/gastos tras mutaciones.
- **Fuera de alcance en v1 (pateado a v2):** Importador de resúmenes bancarios `.xlsx`/`.csv` y tabla `reglas_mapeo`, avance automático de cuotas, panel de cuentas en USD, modo offline completo con sincronización bidireccional (IndexedDB/CRDT), registro abierto sin Cloudflare Access y conexión bancaria automática.
