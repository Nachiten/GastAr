---
status: draft
updated: 2026-12-17
code: []
---

# Spec: Arquitectura e Infraestructura (GastAr)

## Resumen
Define la infraestructura exacta, el stack técnico, el esquema de base de datos y las convenciones de código para **GastAr**: una PWA mobile-first de finanzas personales desplegada en **un único Cloudflare Worker** (Static Assets + API Hono) con **Cloudflare D1 (SQLite)**, **Drizzle ORM** y **Cloudflare Access** para 1–2 cuentas.

## Comportamiento

### 1. Infraestructura y Despliegue ($0/mes, sin pausas)
- **Compute + Hosting (1 solo Worker):** Cloudflare Workers con **Workers Static Assets** integrados vía `@cloudflare/vite-plugin`.
  - Los estáticos de la SPA (`dist/`) se sirven gratis sin consumir cuota de invocaciones.
  - Todo request a `/api/*` ejecuta el backend Hono en el mismo Worker (mismo dominio, cero CORS).
- **Base de datos:** Cloudflare D1 (SQLite gestionado) con Time Travel (backups automáticos) y exportación manual a `.json`/`.xlsx` desde la app.
- **Dominio y HTTPS:** Automático vía Cloudflare (`*.workers.dev` o dominio propio), cubriendo el requisito HTTPS para instalar la PWA en Chrome/Safari móvil.
- **Deploy:** `npm run deploy` (`vite build && wrangler deploy`) + `wrangler d1 migrations apply gastar-db --remote`.
- **Desarrollo local:** `npm run dev` (Vite + `@cloudflare/vite-plugin` levanta front, Hono y D1 local en un solo proceso).

### 2. Autenticación y Privacidad (1–2 cuentas fijas)
- **Capa principal (Zero Trust en el borde):** **Cloudflare Access** delante del Worker con allowlist de 1–2 emails (login con Google o OTP por email). Ningún request no autenticado llega al Worker ni al HTML.
- **Verificación en el backend:** Middleware de Hono en `/api/*` que valida el JWT del header `Cf-Access-Jwt-Assertion` contra las claves públicas de Cloudflare Access (`CF_ACCESS_TEAM_DOMAIN` + `CF_ACCESS_AUD`).
- **Desarrollo local:** si corre en dev local con `DEV_USER_EMAIL` definido en `.dev.vars`, el middleware saltea la validación de Cloudflare Access para desarrollar sin fricción.

### 3. Forma de Codear: Front, Back y Dominio

#### Estructura del proyecto
```text
src/
  client/               # Frontend SPA/PWA (Vite + React + TypeScript + Tailwind)
    main.tsx
    App.tsx
    api.ts              # Cliente RPC tipado (Hono hc) contra /api/*
    pages/              # Vistas: Dashboard, Pendientes, Tarjetas, Config
    components/         # Componentes UI mobile-first
  server/               # Backend Hono (corre en el mismo Worker bajo /api/*)
    index.ts            # App Hono + middleware Cloudflare Access + montaje de rutas
    routes/             # gastos.ts, periodos.ts, tarjetas.ts, config.ts
  domain/               # Lógica pura compartida (SIN dependencias de React ni D1)
    presupuesto.ts      # Cuartos (Q1–Q4), saldo teórico, error de cálculo
    recurrencia.ts      # Generación de fijos semanales/mensuales y avance de cuotas
    importador.ts       # Normalización de tarjetas (exacta / substring / fuzzy)
  db/
    schema.ts           # Esquema Drizzle ORM para D1 (SQLite)
    migrations/         # Migraciones SQL generadas por drizzle-kit
public/
  manifest.json         # Manifiesto PWA para instalación en móvil
  sw.js                 # Service Worker mínimo para instalabilidad PWA
  icons/                # Íconos PWA (192x192, 512x512)
tests/                  # Vitest (lógica pura en src/domain/)
```

#### Reglas de código
- **Separación estricta de dominio:** Toda regla de cálculo (cuartos Q1–Q4, saldos, conciliación, recurrencias, cuotas, matching de tarjetas) vive en `src/domain/` como funciones puras en TypeScript. Se testea con **Vitest** en milisegundos sin levantar Vite ni D1.
- **Frontend simple y liviano:** React + Tailwind CSS sin SSR, sin Redux y sin librerías pesadas de componentes. Estado local simple + llamadas al backend mediante el cliente tipado `hc` de Hono (tipos compartidos automáticamente desde `src/server/`).
- **Backend mínimo en Hono:** Rutas REST/RPC en `src/server/routes/`, validación de payloads con **Zod** (`@hono/zod-validator`) y queries tipadas con Drizzle sobre el binding `c.env.DB`.
- **Parseo de `.xlsx`/`.csv` en el cliente:** El resumen bancario se lee en el navegador (con `xlsx` / SheetJS) para previsualizar, aplicar reglas y hacer el triage antes de enviar las filas limpias a `/api/tarjetas/importar`. Evita consumir CPU/memoria del Worker con archivos grandes.
- **PWA mínima:** `public/manifest.json` + `public/sw.js` liviano para instalabilidad a pantalla completa en Chrome/Safari (sin cacheo agresivo de datos financieros).

### 4. Base de Datos (D1 / SQLite + Drizzle ORM)
- **Dinero en enteros (centavos):** Todos los montos se almacenan como `INTEGER` en centavos (`precio_centavos`, ej. `$45.000` → `4500000`, negativos para rendimientos/reintegros). Nunca `REAL`/`FLOAT`.
- **Fechas y períodos:** `periodo` como `TEXT` (`YYYY-MM`), `dia` como `TEXT` ISO (`YYYY-MM-DD`).

#### Tablas principales
1. `periodos`: `periodo` (PK `YYYY-MM`), `saldo_inicial_centavos`, `sueldo_centavos`, `presupuesto_semanal_centavos` (default `20000000`), `cerrado` (boolean), `created_at`.
2. `gastos`: `id` (PK), `periodo` (FK → `periodos`), `precio_centavos`, `dia`, `descripcion`, `categoria`, `forma_pago` (default `'MP'`), `tipo` (`fijo | unico | variable | servicio | tarjeta_ignacio | tarjeta_ary | tarjeta_usd`), `estado` (`pendiente | ejecutado`), `es_estimado` (boolean), `cuota_actual` (nullable int), `cuota_total` (nullable int), `regla_origen_id` (nullable int), `created_at`.
3. `saldos_reales`: `id` (PK), `periodo` (FK → `periodos`), `cuenta` (`Santander | MP | PP | Efectivo | ...`), `monto_centavos`, `updated_at`.
4. `gastos_fijos_maestro`: `id` (PK), `nombre`, `monto_centavos`, `categoria`, `tipo` (`fijo | servicio`), `frecuencia` (`semanal | mensual | cantidad_fija`), `dia_semana` (nullable 0–6), `dia_mes` (nullable 1–31), `cantidad_mensual` (nullable int), `activo` (boolean).
5. `suscripciones`: `id` (PK), `nombre`, `monto_centavos`, `moneda` (`ARS | USD`), `estado` (`activa | cancelada`), `frecuencia` (`mensual | anual`), `dia_renovacion` (int), `mes_renovacion` (nullable int).
6. `reglas_mapeo`: `id` (PK), `patron`, `tipo_match` (`exact | substring | fuzzy`), `descripcion_limpia`, `categoria`, `es_ary` (boolean), `es_usd` (boolean), `prioridad` (int).

### 5. Testing y Calidad
- **Unit tests (`Vitest`):** Obligatorios para todo `src/domain/` (cuartos Q1–Q4, error de conciliación, generación de viernes/días por mes, avance de cuotas `1/3 → 2/3` y corte en `3/3`, motor de reglas de tarjeta).
- **Verificación de tipos:** `tsc --noEmit` antes de cada deploy.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `wrangler.jsonc` | (pendiente) Configuración del Worker, Static Assets, binding D1 y vars. |
| `vite.config.ts` | (pendiente) Build de React + Tailwind + `@cloudflare/vite-plugin`. |
| `src/db/schema.ts` | (pendiente) Definición de tablas SQLite/D1 con Drizzle ORM. |
| `src/server/index.ts` | (pendiente) App Hono, middleware Cloudflare Access y montaje de rutas `/api/*`. |
| `src/client/api.ts` | (pendiente) Cliente RPC tipado (`hc`) para consumir `/api/*` desde React. |
| `src/domain/presupuesto.ts` | (pendiente) Cálculo de cuartos, saldo utilizable, saldo teórico y error de conciliación. |
| `src/domain/recurrencia.ts` | (pendiente) Generación de pendientes desde maestro de fijos y avance de cuotas. |
| `src/domain/importador.ts` | (pendiente) Aplicación de reglas exacta/substring/fuzzy sobre consumos de tarjeta. |
| `public/manifest.json` | (pendiente) Manifiesto PWA para instalación en móvil. |
| `public/sw.js` | (pendiente) Service Worker mínimo para instalabilidad PWA. |

## Decisiones y shortcuts
- **Por qué Vite + React + Hono en 1 Worker y no Next.js:** Para un ABM privado no hace falta SSR ni adaptadores pesados (`@opennextjs/cloudflare`); 1 Worker con Static Assets + Hono da dev instantáneo, cero CORS, bundle mínimo y deploy directo.
- **Por qué Cloudflare D1 y no Supabase free:** En D1 no existe pausa automática por inactividad tras 7 días, manteniendo costo $0/mes.
- **Por qué Drizzle y no Prisma:** Bundle mínimo compatible con Workers y migraciones SQL puras sobre D1.
- **Por qué centavos enteros:** Evita errores de redondeo de punto flotante en SQLite.
- **Fuera de alcance en v1:** Modo offline completo con sincronización bidireccional (IndexedDB/CRDT), multi-tenant abierto, conexión bancaria automática (scraping/Open Banking).
