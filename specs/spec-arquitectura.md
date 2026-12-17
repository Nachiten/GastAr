---
status: draft
updated: 2026-12-17
code: []
---

# Spec: Arquitectura e Infraestructura (GastAr)

## Resumen
Define la infraestructura exacta, el stack técnico, el esquema de base de datos y las convenciones de código para **GastAr**: una PWA mobile-first de finanzas personales desplegada en **un único Cloudflare Worker** (Static Assets + API Hono) con **Cloudflare D1 (SQLite)**, **Drizzle ORM** y **Cloudflare Access** multi-usuario (aislado por `user_email`).

## Comportamiento

### 1. Infraestructura y Despliegue ($0/mes, sin pausas)
- **Compute + Hosting (1 solo Worker):** Cloudflare Workers con **Workers Static Assets** integrados vía `@cloudflare/vite-plugin`.
  - Los estáticos de la SPA (`dist/`) se sirven gratis sin consumir cuota de invocaciones.
  - Todo request a `/api/*` ejecuta el backend Hono en el mismo Worker (mismo dominio, cero CORS).
- **Base de datos:** Cloudflare D1 (SQLite gestionado) con Time Travel (backups automáticos) y exportación manual a `.json`/`.csv` desde la app.
- **Dominio y HTTPS:** Automático vía Cloudflare (`*.workers.dev` o dominio propio), cubriendo el requisito HTTPS para instalar la PWA en Chrome/Safari móvil.
- **Deploy:** `npm run deploy` (`vite build && wrangler deploy`) + `wrangler d1 migrations apply gastar-db --remote`.
- **Desarrollo local:** `npm run dev` (Vite + `@cloudflare/vite-plugin` levanta front, Hono y D1 local en un solo proceso).

### 2. Autenticación y Privacidad (Multi-usuario por allowlist)
- **Capa principal (Zero Trust en el borde):** **Cloudflare Access** delante del Worker con allowlist de emails (login con Google o OTP por email). Ningún request no autenticado llega al Worker ni al HTML.
- **Verificación y aislamiento en el backend:** Middleware de Hono en `/api/*` que valida el JWT del header `Cf-Access-Jwt-Assertion` contra las claves públicas de Cloudflare Access (`CF_ACCESS_TEAM_DOMAIN` + `CF_ACCESS_AUD`), extrae el `email` autenticado, verifica que esté en la env var/secret `ALLOWED_EMAILS` (lista separada por comas; si no está responde `403`) y lo inyecta en el contexto (`userEmail`). Todas las queries filtran por `user_email` (cada email tiene su propio patrimonio aislado).
- **Desarrollo local seguro:** el bypass con `DEV_USER_EMAIL` (definido en `.dev.vars`) solo se habilita si `CF_ACCESS_AUD` **no** está configurado **y** el host del request es `localhost` o `127.0.0.1`. Nunca puede activarse en producción.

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
    routes/             # gastos.ts, periodos.ts, config.ts
  domain/               # Lógica pura compartida (SIN dependencias de React ni D1)
    presupuesto.ts      # Cuartos (Q1–Q4), saldo teórico, error de cálculo
    recurrencia.ts      # Generación de fijos y servicios semanales/mensuales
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
- **Separación estricta de dominio:** Toda regla de cálculo (cuartos Q1–Q4, saldos, conciliación, recurrencias) vive en `src/domain/` como funciones puras en TypeScript. Se testea con **Vitest** en milisegundos sin levantar Vite ni D1.
- **Frontend simple y liviano:** React + Tailwind CSS sin SSR, sin Redux y sin librerías pesadas de componentes. Estado local simple + llamadas al backend mediante el cliente tipado `hc` de Hono (tipos compartidos automáticamente desde `src/server/`).
- **Backend mínimo en Hono:** Rutas REST/RPC en `src/server/routes/`, validación de payloads con **Zod** (`@hono/zod-validator`) y queries tipadas con Drizzle sobre el binding `c.env.DB`, siempre filtrando por `user_email`.
- **Zona horaria fija (`America/Argentina/Buenos_Aires`):** Cloudflare Workers corre en UTC. Toda fecha de negocio ("hoy", cálculo de cuartos Q1–Q4, apertura de mes) se calcula en `America/Argentina/Buenos_Aires` (nunca `new Date()` en UTC).
- **PWA mínima:** `public/manifest.json` + `public/sw.js` liviano para instalabilidad a pantalla completa en Chrome/Safari (sin cacheo agresivo de datos financieros).

### 4. Base de Datos (D1 / SQLite + Drizzle ORM)
- **Aislamiento por usuario:** Todas las tablas llevan `user_email TEXT NOT NULL`. Ningún endpoint acepta `user_email` del body; siempre sale del middleware de autenticación.
- **Dinero en enteros (centavos):** Todos los montos se almacenan como `INTEGER` en centavos (`precio_centavos`, ej. `$45.000` → `4500000`, negativos para rendimientos/reintegros). Nunca `REAL`/`FLOAT`. Para `tipo = 'tarjeta_usd'`, `precio_centavos` guarda centavos de USD y queda excluido de toda suma en ARS.
- **Fechas y períodos:** `periodo` como `TEXT` (`YYYY-MM`), `dia` como `TEXT` ISO (`YYYY-MM-DD`, nullable solo en pendientes sin fecha fija).
- **Atomicidad:** Operaciones multi-escritura (como "Iniciar Nuevo Mes") se ejecutan dentro de un `db.batch()` atómico de D1.

#### Tablas principales
1. `periodos`: PK compuesta `(user_email, periodo)` (`YYYY-MM`), `saldo_inicial_centavos`, `sueldo_centavos`, `presupuesto_semanal_centavos` (default `20000000`), `cerrado` (boolean), `created_at`.
2. `tarjetas`: `id` (PK), `user_email`, `nombre` (ej. `"Visa Nacho"`, `"Amex Nacho"`, `"Visa Ary"`), `es_tercero` (boolean, default `false`, separa tarjetas de terceros para rendir cuentas), `activa` (boolean, default `true`). Constraint `UNIQUE(user_email, nombre)`.
3. `gastos`: `id` (PK), `user_email`, `periodo` (FK → `periodos(user_email, periodo)`), `precio_centavos`, `dia` (nullable `YYYY-MM-DD`), `descripcion`, `categoria`, `forma_pago` (default `'MP'`), `tipo` (`fijo | unico | variable | servicio | tarjeta | tarjeta_usd`), `tarjeta_id` (nullable FK → `tarjetas(id)`, obligatorio si `tipo` es `tarjeta | tarjeta_usd` y nulo en el resto), `estado` (`pendiente | ejecutado`), `es_estimado` (boolean), `cuota_actual` (nullable int, solo válido si `tipo` es `tarjeta | tarjeta_usd`), `cuota_total` (nullable int, solo válido si `tipo` es `tarjeta | tarjeta_usd`), `regla_origen_id` (nullable int), `created_at`.
4. `saldos_reales`: `id` (PK), `user_email`, `periodo` (FK → `periodos`), `cuenta` (`Santander | MP | PP | Efectivo | ...`), `monto_centavos`, `updated_at`. Constraint `UNIQUE(user_email, periodo, cuenta)`.
5. `gastos_fijos_maestro`: `id` (PK), `user_email`, `nombre`, `monto_centavos`, `categoria`, `tipo` (`fijo | servicio`), `frecuencia` (`semanal | mensual | cantidad_fija`), `dia_semana` (nullable 0–6), `dia_mes` (nullable 1–31), `cantidad_mensual` (nullable int), `activo` (boolean).
6. `suscripciones`: `id` (PK), `user_email`, `nombre`, `monto_centavos`, `moneda` (`ARS | USD`), `estado` (`activa | cancelada`), `frecuencia` (`mensual | anual`), `dia_renovacion` (int), `mes_renovacion` (nullable int).

### 5. Testing y Calidad
- **Unit tests (`Vitest`):** Obligatorios para todo `src/domain/` (cuartos Q1–Q4 con timezone Argentina y meses pasados/futuros, exclusión de `tarjeta_usd`, error de conciliación, generación de viernes/días por mes).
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
| `src/domain/recurrencia.ts` | (pendiente) Generación de pendientes desde maestro de fijos y servicios. |
| `public/manifest.json` | (pendiente) Manifiesto PWA para instalación en móvil. |
| `public/sw.js` | (pendiente) Service Worker mínimo para instalabilidad PWA. |

## Decisiones y shortcuts
- **Por qué Vite + React + Hono en 1 Worker y no Next.js:** Para un ABM privado no hace falta SSR ni adaptadores pesados (`@opennextjs/cloudflare`); 1 Worker con Static Assets + Hono da dev instantáneo, cero CORS, bundle mínimo y deploy directo.
- **Por qué Cloudflare D1 y no Supabase free:** En D1 no existe pausa automática por inactividad tras 7 días, manteniendo costo $0/mes.
- **Por qué Drizzle y no Prisma:** Bundle mínimo compatible con Workers y migraciones SQL puras sobre D1.
- **Por qué centavos enteros:** Evita errores de redondeo de punto flotante en SQLite.
- **Fuera de alcance en v1 (pateado a v2):** Importador de resúmenes bancarios `.xlsx`/`.csv` y tabla `reglas_mapeo`, avance automático de cuotas, panel de cuentas en USD, modo offline completo con sincronización bidireccional (IndexedDB/CRDT), registro abierto sin Cloudflare Access y conexión bancaria automática.
