---
status: archived
updated: 2026-12-18
code:
  - src/client/components/useModalA11y.ts
  - src/client/components/QuickAddModal.tsx
  - src/client/components/EditModal.tsx
  - src/client/components/ConfirmDialog.tsx
  - src/client/components/NewMonthModal.tsx
  - src/client/App.tsx
  - src/client/pages/Dashboard.tsx
  - src/client/pages/Pendientes.tsx
  - src/client/pages/config/MaestroTab.tsx
  - src/server/routes/gastos.ts
  - tests/server/api.test.ts
---

# Spec: Bug Fixes y Mejoras UX (Lote Inbox 2026-12-18)

## Resumen
Lote temporal de bug fixes y mejoras de flujo promovido desde `inbox/inbox.md` tras auditar su estado actual frente al código y a `specs/spec-impeccable-critique-fixes.md`. Cubre cierre accidental de modales al arrastrar texto, modo solo lectura + reapertura en períodos cerrados, borrado masivo seguro de pendientes y mejoras de visibilidad/layout en los bloques del Dashboard.

## Comportamiento

### 1. Cierre de modales al arrastrar texto hacia afuera (Bug P1)
- **Problema actual:** Los 5 modales de la app (`QuickAddModal`, `EditModal`, `ConfirmDialog`, `NewMonthModal` y el modal de preview de `MaestroTab`) cierran en `onClick` cuando `e.target === e.currentTarget`. Si el usuario hace click dentro de la card (por ejemplo para seleccionar texto en un input), arrastra hacia el backdrop y suelta afuera, el `click` se dispara sobre el backdrop y cierra el modal.
- **Comportamiento esperado:**
  - Centralizar en `useModalA11y` un helper `backdropProps` (`onMouseDown` + `onClick`) que registre en un `ref` si el gesto comenzó efectivamente en el backdrop (`e.target === e.currentTarget`).
  - Solo invocar `onClose()` cuando **tanto `mousedown` como `click`** ocurran sobre el backdrop y `!disabled`.
  - Aplicar `backdropProps` a los 5 modales mencionados para garantizar comportamiento uniforme.

### 2. Período cerrado en modo solo lectura + botón `Reabrir mes`
- **Comportamiento esperado (en frontend):**
  - Cuando `periodo.cerrado === true`:
    - **Header desktop (`App.tsx`):** reemplazar el botón `Nuevo gasto` por `Reabrir mes`.
    - **Móvil (`App.tsx`):** ocultar el FAB flotante `+` y mostrar un control/banner claro con acción `Reabrir mes`.
    - **Atajo de teclado:** deshabilitar el shortcut `N` para abrir `QuickAddModal`, e impedir su apertura mientras el período seleccionado esté cerrado.
    - **Confirmación de reapertura:** al presionar `Reabrir mes`, abrir `ConfirmDialog` (`variant="primary"`) pidiendo confirmación explícita. Al confirmar, llamar a `PATCH /api/periodos/:periodo` con `{ cerrado: false }`, refrescar estado y mostrar toast `"Período <YYYY-MM> reabierto"`.
    - **Dashboard (`Dashboard.tsx`):** mostrar un indicador claro de mes cerrado y ocultar/deshabilitar acciones de mutación sobre el período: edición/borrado/pago rápido de gastos y edición/borrado inline de saldos reales en Conciliación.
    - **Pendientes (`Pendientes.tsx`):** ocultar/deshabilitar `Pagado`, `Ajustar`, edición, borrado individual, borrado masivo y `Pagar tarjetas` en lote.
    - **Config (`MaestroTab.tsx`):** deshabilitar `Generar pendientes` cuando el período activo esté cerrado, con texto explicativo breve.
- **Alcance:** La restricción es de UX en frontend para evitar ediciones accidentales sobre meses históricos ("sellar en piedra"), manteniendo `PATCH /api/periodos/:periodo` y el flujo de reapertura inmediata en 2 clicks.

### 3. Eliminar todos los pendientes con confirmación tipeada estilo GitHub
- **Comportamiento esperado:**
  - Extender `ConfirmDialog` con un prop opcional `requireTypedConfirmation?: string`. Cuando está definido:
    - Renderizar un campo de texto con la frase exacta requerida visible en el cuerpo del modal.
    - Mantener el botón de confirmación deshabilitado hasta que el valor ingresado coincida con la frase esperada (comparación case-insensitive con `.trim()`).
    - Limpiar el input al abrir/cerrar el modal.
  - En `Pendientes.tsx`, cuando `pendientes.length > 0` y el período no esté cerrado, mostrar un botón destructivo secundario `Eliminar todos los pendientes` (visualmente separado de las acciones principales).
  - Al presionarlo, abrir `ConfirmDialog` detallando:
    - Cantidad total `X` de pendientes del período actual que se eliminarán (con desglose ARS y USD si corresponde), aclarando que aplica a **todos los pendientes del período** independientemente del filtro de búsqueda activo.
    - Frase obligatoria a tipear: `borro X pendientes` (o `borro 1 pendiente` si `X === 1`).
  - **Backend (`src/server/routes/gastos.ts`):** agregar endpoint atómico `DELETE /api/gastos/pendientes?periodo=YYYY-MM` que elimine en una sola query todos los gastos del usuario autenticado en ese período con `estado = 'pendiente'`, devolviendo `{ deletedCount }`.
  - **Tests (`tests/server/api.test.ts`):** verificar que `DELETE /api/gastos/pendientes` elimina únicamente pendientes del usuario y período indicado sin afectar gastos ejecutados ni otros períodos.

### 4. Bloques del período: todos abiertos por default + exploración de vista tabular
- **Ajuste inmediato (revierte parcialmente `F8` de `spec-impeccable-critique-fixes.md`):**
  - En `Dashboard.tsx`, inicializar `abiertos` con los 8 bloques en `true` para que todo el mes sea escaneable de entrada sin clicks extra, conservando el botón `Colapsar todos / Expandir todos`.
- **Rediseño alternativo de bloques (a prototipar/definir en implementación):**
  - Reemplazar la grilla de 2 columnas apretadas (`lg:grid-cols-2`) por un layout de ancho completo en desktop con **tabla de columnas explícitas** (`Fecha`, `Descripción`, `Categoría`, `Forma de pago`, `Monto` con `tabular-nums`, `Acciones`), manteniendo filas compactas apiladas en móvil (`< md`).

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/client/components/useModalA11y.ts` | Helper `backdropProps` (`onMouseDown` + `onClick`) para evitar cierres al arrastrar texto afuera. |
| `src/client/components/QuickAddModal.tsx` | Adoptar `backdropProps` de `useModalA11y`. |
| `src/client/components/EditModal.tsx` | Adoptar `backdropProps` de `useModalA11y`. |
| `src/client/components/NewMonthModal.tsx` | Adoptar `backdropProps` de `useModalA11y`. |
| `src/client/components/ConfirmDialog.tsx` | Adoptar `backdropProps` y agregar soporte de `requireTypedConfirmation`. |
| `src/client/App.tsx` | Reemplazar `Nuevo gasto` / FAB por `Reabrir mes`, deshabilitar atajo `N` y gestionar confirmación de reapertura cuando `periodo.cerrado` es `true`. |
| `src/client/pages/Dashboard.tsx` | Modo solo lectura en mes cerrado, bloques abiertos por default y vista tabular en desktop. |
| `src/client/pages/Pendientes.tsx` | Modo solo lectura en mes cerrado y flujo `Eliminar todos los pendientes` con confirmación tipeada. |
| `src/client/pages/config/MaestroTab.tsx` | Adoptar `backdropProps` en modal de preview y deshabilitar `Generar pendientes` en mes cerrado. |
| `src/server/routes/gastos.ts` | Endpoint atómico `DELETE /api/gastos/pendientes?periodo=YYYY-MM`. |
| `tests/server/api.test.ts` | Cobertura del endpoint de borrado masivo de pendientes. |

## Decisiones y shortcuts
- Esta spec es un lote temporal (`status: draft`). Al completarse la implementación y los tests, absorber los cambios de comportamiento vigentes en `specs/spec-dominio.md` y `specs/spec-arquitectura.md`, y mover este archivo a `specs/archive/` según `sync-docs`.
- El ítem de **OCR con `@gutenye/ocr-browser`** permanece en `inbox/inbox.md` porque constituye una feature completa (ingesta OCR + tabla/reglas de mapping + revisión batch) y no un bug fix; se especificará en su propia `specs/spec-ocr-import.md` aparte.
- En el ítem 4, cambiar el default de acordeones a "todos abiertos" revierte intencionalmente la decisión de `F8` de `specs/spec-impeccable-critique-fixes.md` por preferencia explícita del usuario.
