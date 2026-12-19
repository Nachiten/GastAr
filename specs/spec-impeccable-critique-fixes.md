---
status: draft
updated: 2026-12-18
code:
  - index.html
  - src/client/index.css
  - src/client/theme.ts
  - src/client/App.tsx
  - src/client/pages/Dashboard.tsx
  - src/client/pages/Pendientes.tsx
  - src/client/pages/Config.tsx
  - src/client/pages/config/MaestroTab.tsx
  - src/client/pages/config/TarjetasTab.tsx
  - src/client/pages/config/SimpleNameListTab.tsx
  - src/client/pages/config/TemplatesTab.tsx
  - src/client/pages/config/PeriodoExportTab.tsx
  - src/client/pages/config/SuscripcionesTab.tsx
  - src/client/components/useModalA11y.ts
  - src/client/components/QuickAddModal.tsx
  - src/client/components/NewMonthModal.tsx
  - src/client/components/EditModal.tsx
  - src/client/components/ConfirmDialog.tsx
---

# Spec: Plan de Mejoras UI/UX — Critique Impeccable (GastAr)

## Resumen
Dump estructurado del critique `/impeccable critique` sobre `src/client` (score base: **19/40 · Poor**, snapshot en `.impeccable/critique/2026-12-18T23-01-02Z__src-client.md`), organizado por fases según las decisiones de alcance del usuario para ejecutar ahora **P0 + P1** y retomar **P2 + P3** más adelante.

## Decisiones de alcance
- **Orden de ataque:** 1) Seguridad y bugs de flujo (`P0 + P1`) → 2) Exploración visual A/B + tokens (`P1`) → 3) Accesibilidad, móvil y carga cognitiva (`P1`).
- **Dirección visual:** Probar **dos variantes** antes de elegir definitivamente:
  - **Opción A (Dark Violet Refinado):** Mantener dark-mode con violeta reservado solo para CTAs/activo, eliminando `.neon-glow` y sumando semántica financiera (`emerald` conciliado/rendimientos, `sky` USD, `amber` diferencias/estimados, `red` excesos/destructivos).
  - **Opción B (Financiera Sobria):** Menos presencia violeta, acento más neutro/preciso estilo instrumento financiero, protagonismo en tipografía tabular y contraste limpio.
- **Alcance inmediato:** Solo críticos y altos (`P0 + P1`). Los ítems `P2` y `P3` quedan documentados abajo en el backlog diferido.

---

## Comportamiento

### Fase 1 — Seguridad y bugs de flujo (`P0 + P1`) — *Completada*
1. **`F1` [P0 | H5, H3] Confirmación y preview en `Pagar tarjetas` en lote** (`Pendientes.tsx`, `ConfirmDialog.tsx`) — ✅
   - `ConfirmDialog` (`variant="primary"`) con preview detallando tarjeta, forma de pago, cantidad de consumos y totales ARS/USD antes de ejecutar `/api/gastos/pagar-tarjetas-lote`.
2. **`F15` [P1 | H9, H1] Errores inline dentro de `EditModal` en Config + feedback en envíos vacíos** (`EditModal.tsx`, `TarjetasTab.tsx`, `SimpleNameListTab.tsx`, `MaestroTab.tsx`, `SuscripcionesTab.tsx`, `TemplatesTab.tsx`, `PeriodoExportTab.tsx`) — ✅
   - Errores de validación y API renderizados inline dentro de `EditModal` con `role="alert"` (no detrás del backdrop `z-50`). Feedback explícito al intentar enviar formularios vacíos en `TarjetasTab` y `SimpleNameListTab`.
3. **`F5` [P1 | H1, H3] Confirmación y `Deshacer` en `Pagado` (1 tap)** (`Pendientes.tsx`, `Dashboard.tsx`, `App.tsx`) — ✅
   - Toast global con `aria-live="polite"` (`"<Desc>" marcado como pagado`) y botón `Deshacer` (~5.5 s) que revierte a `estado: 'pendiente'`.
4. **`F4` [P1 | H1, H9] Estados de carga y banners de error cerrables** (`App.tsx`, `Config.tsx`, `Dashboard.tsx`, `Pendientes.tsx`) — ✅
   - Barra de carga al cambiar de período en `App.tsx`, skeleton de carga inicial en `Config.tsx` (evita flash de estado vacío) y banners de error cerrables con `role="alert"` y botón `×`.
5. **`F10` [P1 | H5, H6] Resumen del Paso 1 en Paso 2 de `NewMonthModal`** (`NewMonthModal.tsx`) — ✅
   - Barra resumen de solo lectura en Paso 2 (`Inicial · Sueldo · Presup./cuarto · Pendientes arrastrar/descartar · Cierre del mes anterior`) y contadores en vivo `Arrastrar: N · Descartar: M` en Paso 1.

### Fase 2 — Sistema visual y comparativa A/B (`P1` + hallazgos determinísticos clave) — *Completada*
6. **`F2` [P1 | H8, H4] Tokens semánticos de color + sistema visual definitivo (Opción D + acento configurable)** (`index.css`, `theme.ts`, `App.tsx`, `Dashboard.tsx`, `Pendientes.tsx`, `Config.tsx`, `QuickAddModal.tsx`, tabs de Config) — ✅
   - Base fija Slate (`#0c1017` / `#131924` / `#1a2232`), números en blanco/gris limpio, semántica financiera (`emerald` conciliado/rendimientos, `sky` USD, `amber` diferencias/estimados, `red` excesos/destructivos) y selector de **Color de acento** (`Violeta`, `Esmeralda`, `Índigo`, `Teal`, `Rosa`) en **Config > Períodos y Export** guardado en `localStorage`.
7. **`F3` [P1 | H8, H6] `tabular-nums` global en cifras financieras** (`index.css`, `Dashboard.tsx`, `Pendientes.tsx`, `NewMonthModal.tsx`, `QuickAddModal.tsx`, tabs de Config) — ✅
   - Aplicado `font-variant-numeric: tabular-nums` en montos ARS/USD, contadores, porcentajes e inputs numéricos (`input[inputmode="decimal"]`).
8. **Contraste WCAG AA y limpieza visual ligada (`F16` / `F21` parciales del detector)** — ✅
   - 0 instancias restantes de `text-zinc-500` (fuera de placeholders) y `placeholder:text-zinc-600`.
   - Retirados `.neon-glow` y `.neon-border` (0 instancias) y aplanadas las listas de filas anidadas con `divide-y`.

### Fase 3 — Ergonomía móvil, accesibilidad y claridad (`P1`) — *Completada*
9. **`F6` [P1 | H4, H7] Targets táctiles de `44×44 px` en móvil** (`Dashboard.tsx`, `Pendientes.tsx`, `NewMonthModal.tsx`, `QuickAddModal.tsx`, `EditModal.tsx`, `ConfirmDialog.tsx`, tabs de Config) — ✅
   - Botones de fila (`Check`, `Pencil`, `Trash2`, `Pagado`, `Ajustar`), controles de conciliación y botones de modales en `min-h-11 min-w-11` en móvil, con `Trash2` separado visualmente (`ml-1`) de edición.
10. **`F7` [P1 | H4] Primitiva `<Modal>` accesible (`useModalA11y`)** (`QuickAddModal.tsx`, `NewMonthModal.tsx`, `EditModal.tsx`, `ConfirmDialog.tsx`, `MaestroTab.tsx`) — ✅
    - `aria-labelledby` (y `aria-describedby` en `ConfirmDialog`), focus trap, cierre con `Escape`, retorno de foco al cerrar y `focus-visible` consistente en todos los modales.
11. **`F8` [P1 | H6, H8] Reducir carga cognitiva en Config (7 tabs) y Dashboard (8 bloques)** (`Config.tsx`, `Dashboard.tsx`) — ✅
    - Config: `<h1>`, indicador de período activo, `role="tablist"`/`role="tab"`/`aria-selected` y fade lateral de scroll en móvil.
    - Dashboard: quitados los prefijos `1.`–`8.`, agregado `Expandir todos / Colapsar todos`, `aria-expanded` en acordeones, bloques renderizados en 1 columna con tabla en desktop (`GastoTable`) y bloque `Gastos USD tarjeta` diferenciado con borde punteado `sky` + badge `Informativo`. *(Nota: actualmente los 8 bloques inician abiertos por defecto en `Dashboard.tsx`.)*
12. **`F9` [P1 | H2, H10] Clarificar `"Error de cálculo"` y jerga interna** (`Dashboard.tsx`, `Pendientes.tsx`, `MaestroTab.tsx`, `NewMonthModal.tsx`) — ✅
    - Renombrado `"Error de cálculo"` → `"Diferencia de conciliación"` con guía cuando `Reales: $ 0`. Unificado `"Maestro"`/`"plantilla"` → `"Reglas de Fijos y Servicios"`. Explicación inline de `Q1–Q4` en Dashboard.

### Ítems `P2` ya absorbidos en el código
- **`F11`** `env(safe-area-inset-bottom)` en bottom nav y FAB (`App.tsx`, `viewport-fit=cover` en `index.html`) — ✅
- **`F16`** `<h1>` (`sr-only`) en Dashboard + contraste WCAG AA + eliminación de `.neon-glow`/`.neon-border` (`Dashboard.tsx`, `index.css`) — ✅
- **`F21`** Filas planas con `divide-y` sin `nested-cards` (`Dashboard.tsx`) — ✅
- **`F22`** Stack `ui-sans-serif, system-ui` limpio sin `Inter` sin cargar (`index.css`) — ✅

---

## Backlog pendiente (`P2 + P3`)

| ID | P | H | Estado | Ubicación | Qué falta implementar |
|---|---|---|---|---|---|
| F12 | P2 | H6, H8 | Pendiente | `QuickAddModal.tsx` | Strip de templates en 1 fila scrolleable (hoy usa `flex-wrap`) y compactar `Fecha`/`Estado` por defecto |
| F13 | P2 | H2, H4 | Pendiente | `Dashboard.tsx` | Período cerrado: mostrar `"Saldo final del mes"` sin badge `"1Q"` y demover `"Iniciar nuevo mes"` si ya existe el siguiente |
| F14 | P2 | H7 | Parcial | `App.tsx`, `Dashboard.tsx` | Foco inicial en `Cancelar` en `ConfirmDialog` ✅; falta Enter/Tab entre cuentas en Conciliación y atajos `/`, `Esc` en filtros y `1/2/3` |
| F17 | P2 | H6, H1 | Pendiente | `Dashboard.tsx` | Resaltar cuarto activo con badge `"Actual"` en Q1–Q4 |
| F18 | P2 | H3, H10 | Parcial | `App.tsx` | Ayuda de 1 línea en onboarding y período activo en `Config` ✅; falta campo opcional de presupuesto por cuarto en onboarding |
| F19 | P3 | H4, H2 | Pendiente | `TemplatesTab.tsx`, `QuickAddModal.tsx`, `Dashboard.tsx` | Unificar copy (`"Atajo rápido"` en vez de `"template"`, `"Forma de pago"` en `QuickAddModal`, Title Case en badges `est.`/`pend.`) |
| F20 | P3 | H8 | Parcial | `Dashboard.tsx` | `aria-expanded` en acordeones ✅; falta en `< sm` KPI 1 hero + KPIs 2–4 en grilla compacta y `role="progressbar"` en Q1–Q4 |

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/client/pages/Pendientes.tsx` | Pago de tarjetas en lote (`F1`), `Pagado` en 1 tap (`F5`) y targets móviles (`F6`). |
| `src/client/pages/Config.tsx` | Manejo de errores en `EditModal` (`F15`), estado de carga (`F4`) y navegación de 7 tabs (`F8`). |
| `src/client/pages/Dashboard.tsx` | Tokens semánticos (`F2`), `tabular-nums` (`F3`), conciliación (`F9`, `F14`), bloques (`F8`) y KPIs (`F13`, `F20`). |
| `src/client/components/NewMonthModal.tsx` | Resumen del Paso 1 en Paso 2 (`F10`). |
| `src/client/index.css` | Tokens semánticos, `tabular-nums`, contraste y foco visible (`F2`, `F3`, `F7`, `F16`, `F22`). |

## Decisiones y shortcuts
- Esta spec es un lote temporal de mejoras (`status: draft`). Al completarse cada fase, reflejar los cambios vigentes en `specs/spec-dominio.md` / `specs/spec-arquitectura.md` y archivar en `specs/archive/` al cerrar el lote (según `sync-docs`).
- Referencia histórica del critique: `.impeccable/critique/2026-12-18T23-01-02Z__src-client.md`.
