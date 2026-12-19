---
status: archived
updated: 2026-12-18
code:
  - src/client/format.ts
  - src/client/App.tsx
  - src/client/index.css
  - src/client/pages/Dashboard.tsx
  - src/client/pages/Pendientes.tsx
  - src/client/pages/Config.tsx
  - src/client/pages/config/MaestroTab.tsx
  - src/client/pages/config/CategoriasTab.tsx
  - src/client/pages/config/FormasPagoTab.tsx
  - src/client/pages/config/SimpleNameListTab.tsx
  - src/client/pages/config/TemplatesTab.tsx
  - src/client/components/QuickAddModal.tsx
  - src/client/components/NewMonthModal.tsx
  - src/client/components/ConfirmDialog.tsx
  - src/server/types.ts
  - src/server/routes/periodos.ts
  - src/server/routes/gastos.ts
  - src/server/routes/config.ts
  - tests/domain/format.test.ts
---

# Spec: Fixes de Auditoría UI/UX y Código (GastAr)

## Resumen
Reúne todos los bugs, problemas de usabilidad móvil/desktop, accesibilidad y duplicaciones detectados en la auditoría en vivo (`http://localhost:5173/`, viewports `1280×800` y `375×812`) y en la revisión del código del repositorio. Cada punto incluye el cambio mínimo propuesto y su criterio de verificación para poder aprobarlos y aplicarlos en bloque o por número.

## Checklist de selección — *Completado (19/19)*

> Todos los ítems de este lote fueron implementados en los commits `0269b55` y `5e71fb9`. Lote listo para mover a `specs/archive/`.

### Must fix (prioridad alta)
- [x] **#1** Punto decimal `.` multiplica montos por 100× en `formatMontoInput`
- [x] **#2** Solapamiento de fecha y monto en filas de `Pendientes` en móvil (`375×812`)
- [x] **#3** `QuickAddModal` sin scroll en móvil recorta el encabezado y el botón cerrar
- [x] **#4** FAB `+` en móvil tapa botones de borrar y el CTA de `Config > Fijos y Servicios`
- [x] **#5** Buscador de `Dashboard` filtra filas pero deja el subtotal sin filtrar en encabezados y tarjetas

### Should fix (prioridad media)
- [x] **#6** Cierre inconsistente con `Escape` y click afuera en modales e inputs inline
- [x] **#7** Accesibilidad: 36 alertas de formularios sin `id`/`htmlFor` y botones solo-icono sin `aria-label`
- [x] **#8** Grilla de 2 columnas en `Dashboard` (desktop) estira bloques vacíos a la altura del vecino *(superado: bloques apilados en 1 columna con tabla en desktop)*
- [x] **#9** Monto del encabezado de bloque en `Dashboard` se parte en 2 líneas en móvil (`$` / número)
- [x] **#10** Badges muestran enums crudos de DB (`tarjeta_usd`, `fijo`, `servicio`) en vez de etiquetas legibles
- [x] **#11** `NewMonthModal` sin scroll interno en triage, sin acciones masivas y con checkbox redundante si ya está cerrado
- [x] **#12** Duplicación de código: `preview-generar-pendientes` / `generar-pendientes` y `CategoriasTab` / `FormasPagoTab`

### Nice to have (mejoras de UX y pulido)
- [x] **#13** Resetear scroll a `y=0` al cambiar de tab (`Dashboard` / `Pendientes` / `Config`)
- [x] **#14** Sub-tabs de `Config` en fila scrolleable horizontal en móvil en vez de 4 renglones
- [x] **#15** Limpiar error de validación al editar en `QuickAddModal` y limpiar `setTimeout` de `notice` en `Config`
- [x] **#16** Mostrar período actual en `Pendientes`, agregar buscador en `Pendientes` y botón `×` en filtro de `Dashboard`

### Menores (opcionales)
- [x] **#17** `batchFormaPago` en `Pendientes` inicializado en `'Santander'` hardcoded
- [x] **#18** `montoCentavosSchema` y `periodoRegex` repetidos en 3 rutas del server
- [x] **#19** Scrollbar clara nativa en Windows dentro de modales oscuros

---

## Detalle por ítem

### Must fix

#### #1 — Punto decimal `.` multiplica montos por 100× en silencio
- **Archivos:** `src/client/format.ts` (`L75-L96`), `tests/domain/format.test.ts`
- **Problema:** Al tipear `12.50` o `4.99` en cualquier input que usa `formatMontoInput`, como no existe `,`, la función elimina todo carácter no numérico y formatea `1250` → `1.250` (100× el valor real). Pasa seguido usando el teclado numérico en PC o cargando gastos en USD.
- **Cambio propuesto:**
  - En `formatMontoInput(raw)`: cuando no hay coma `,` y el usuario ingresa un `.` que no corresponde a separador de miles (por ejemplo, termina en `.` o `.` + 1–2 dígitos tras un valor sin coma, o hay un único `.` seguido de ≤2 dígitos), convertir ese `.` en `,` decimal.
  - Agregar casos de test en `tests/domain/format.test.ts` cubriendo `12.50` → `12,50`, `4.99` → `4,99`, `12.` → `12,`, y preservando `45.000` → `45.000` y `1.200.000` → `1.200.000`.
- **Criterio de aceptación:** Tipear `12.50` en Carga rápida muestra `12,50` y guarda `1250` centavos; tipear `45.000` sigue mostrando `45.000`.

#### #2 — Filas de `Pendientes` se aplastan y solapan en móvil (`375×812`)
- **Archivo:** `src/client/pages/Pendientes.tsx` (`L221-L248`)
- **Problema:** La fila usa `flex flex-wrap items-center justify-between gap-3` con `min-w-0 flex-1` a la izquierda y el bloque de precio + botones a la derecha. En 375 px de ancho, la columna izquierda queda comprimida a ~35 px y la fecha (`01/02`) se dibuja encima del monto (`01/$ 40.000`).
- **Cambio propuesto:** Cambiar el contenedor de fila a `flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between`, y en móvil alinear el bloque derecho con `justify-between sm:justify-end` (monto a la izquierda, botones a la derecha).
- **Criterio de aceptación:** En `375×812` no hay texto solapado ni metadatos partidos palabra por línea en `Pendientes`.

#### #3 — `QuickAddModal` sin scroll en móvil recorta el encabezado
- **Archivo:** `src/client/components/QuickAddModal.tsx` (`L239`)
- **Problema:** La tarjeta del modal no tiene `max-h-[90vh] overflow-y-auto`. En `375×812` ya ocupa 723 px en modo `Variable`; al elegir `Tarjeta ARS`/`Tarjeta USD` (que agrega `Datos de tarjeta`) o al abrir el teclado virtual, el título y el botón `×` salen fuera del viewport sin posibilidad de scroll.
- **Cambio propuesto:** Agregar `max-h-[90vh] overflow-y-auto` al contenedor de la tarjeta (`L239`), igual que en `EditModal` y `NewMonthModal`.
- **Criterio de aceptación:** En `375×812` con `Tarjeta USD` seleccionado, todo el formulario (incluido encabezado `×` y botón `Guardar`) es accesible con scroll.

#### #4 — Botón flotante `+` en móvil tapa acciones inferiores y CTA de Config
- **Archivo:** `src/client/App.tsx` (`L262`, `L393-L403`)
- **Problema:** `<div className="min-h-screen bg-[#09090b] pb-24 ...">` deja 96 px abajo, mientras la barra de navegación fija (~61 px) + el FAB (`bottom-20` + `h-14` = 136 px) cubren los últimos botones de borrar y tapan por completo `"Generar pendientes en ..."` en `Config > Fijos y Servicios`.
- **Cambio propuesto:**
  - Cambiar `pb-24` a `pb-36` en `src/client/App.tsx` (`L262`).
  - Ocultar el FAB `+` cuando `tab === 'config'` (en Config el foco son formularios de configuración, no carga rápida de gastos).
- **Criterio de aceptación:** En `375×812`, al scrollear al fondo en Dashboard, Pendientes y Config, ningún botón queda tapado por el FAB o la barra inferior.

#### #5 — Buscador de `Dashboard` muestra subtotales sin filtrar
- **Archivo:** `src/client/pages/Dashboard.tsx` (`L567-L643`, `L833-L880`)
- **Problema:** Al filtrar movimientos (ej. `"Psicologo"`), las filas y el contador de ítems se filtran correctamente (44 → 12), pero el monto total del encabezado del bloque y el subtotal por tarjeta siguen mostrando la suma completa sin filtrar.
- **Cambio propuesto:**
  - En `BloqueSimple`, calcular `total` a partir de la suma de `gastos` filtrados (o pasar el array filtrado y sumar ahí) en lugar de usar el `totalCentavos` crudo del backend.
  - En `BloqueTarjetas`, recalcular el total de cada tarjeta y el total del bloque a partir de `gruposFiltrados`.
- **Criterio de aceptación:** Al filtrar `"Psicologo"` en Dashboard, el encabezado de `4. Pendientes` muestra exactamente la suma de los 12 ítems visibles.

---

### Should fix

#### #6 — Cierre inconsistente de modales e inputs inline (`Escape` y backdrop)
- **Archivos:** `src/client/components/NewMonthModal.tsx` (`L165-L171`), `src/client/components/ConfirmDialog.tsx` (`L24-L30`), `src/client/pages/config/MaestroTab.tsx` (`L450-L458`), `src/client/pages/Dashboard.tsx` (`L426-L456`)
- **Problema:** `QuickAddModal` y `EditModal` cierran con `Escape` y click en backdrop, pero `NewMonthModal`, `ConfirmDialog`, el modal preview de `MaestroTab` y el input inline de conciliación no responden de forma consistente.
- **Cambio propuesto:**
  - Agregar `useEffect` de `keydown` (`Escape`) y `onClick` en backdrop (respetando estados `loading`/`submitting`/`generating`) en `NewMonthModal`, `ConfirmDialog` y el preview modal de `MaestroTab`.
  - Agregar `onKeyDown={(e) => { if (e.key === 'Escape') setEditingCuenta(null); }}` en el input inline de conciliación en `Dashboard.tsx`.
- **Criterio de aceptación:** Todos los modales y el editor inline de conciliación se cierran con `Escape` (salvo durante un request en curso).

#### #7 — Accesibilidad: labels desconectados y botones solo-icono sin `aria-label`
- **Archivos:** `QuickAddModal.tsx`, `NewMonthModal.tsx`, `Dashboard.tsx`, `Pendientes.tsx`, `MaestroTab.tsx`, `SuscripcionesTab.tsx`, `TemplatesTab.tsx`, `TarjetasTab.tsx`, `CategoriasTab.tsx`, `FormasPagoTab.tsx`, `PeriodoExportTab.tsx`
- **Problema:** Chrome DevTools reporta 20 campos de formulario sin `id`/`name` y 16 `<label>` sin `htmlFor`. Además, los botones solo-icono (`Pencil`, `Trash2`, `Check`, `×` en conciliación) solo tienen `title` o texto `×` sin `aria-label`.
- **Cambio propuesto:**
  - Asociar `htmlFor` + `id` (o envolver el control dentro de `<label>`) en los inputs/selects de los formularios y agregar `aria-label` al filtro de movimientos del Dashboard.
  - Agregar `aria-label` descriptivo a todos los botones solo-icono (`Editar`, `Eliminar`, `Marcar pagado`, `Cancelar edición`).
- **Criterio de aceptación:** 0 alertas de `No label associated with a form field` / `form field element should have an id or name` en DevTools al recorrer la app.

#### #8 — Grilla de bloques en desktop estira tarjetas vacías
- **Archivo:** `src/client/pages/Dashboard.tsx` (`L566`)
- **Problema:** `grid grid-cols-1 gap-3 lg:grid-cols-2` usa `items-stretch` por defecto; un bloque vacío (`3. Únicos (0)`) junto a un bloque abierto largo (`4. Pendientes` con 44 filas) se estira en una caja vacía enorme.
- **Cambio propuesto:** Agregar `items-start`: `grid grid-cols-1 items-start gap-3 lg:grid-cols-2`.
- **Criterio de aceptación:** Cada bloque del Dashboard ocupa solo la altura de su propio contenido en desktop.

#### #9 — Monto del encabezado de bloque se parte en 2 líneas en móvil
- **Archivo:** `src/client/pages/Dashboard.tsx` (`L775-L789`, `L847-L863`)
- **Problema:** En `375×812`, títulos largos como `4. Pendientes (no impactados)` rompen `$ 1.254.070` dejando `$` arriba y `1.254.070` abajo.
- **Cambio propuesto:** Agregar `min-w-0` + `truncate` (o `text-left`) al contenedor del título y `shrink-0 whitespace-nowrap` al `<span>` del total en `BloqueSimple` y `BloqueTarjetas`.
- **Criterio de aceptación:** El símbolo `$` / `U$S` y el importe siempre se mantienen en una sola línea en `375×812`.

#### #10 — Enums crudos de DB visibles en badges de la UI
- **Archivos:** `src/client/format.ts`, `src/client/pages/Pendientes.tsx` (`L226`), `src/client/components/NewMonthModal.tsx` (`L376`), `src/client/pages/config/MaestroTab.tsx` (`L370`, `L525`), `src/client/pages/config/TemplatesTab.tsx` (`L291`)
- **Problema:** Los badges muestran `tarjeta_usd`, `fijo`, `servicio`, `variable` en crudo en lugar de etiquetas humanas.
- **Cambio propuesto:** Definir `TIPO_GASTO_LABEL: Record<TipoGasto, string>` en `src/client/format.ts` (`variable → Variable`, `fijo → Fijo`, `unico → Único`, `servicio → Servicio`, `tarjeta → Tarjeta ARS`, `tarjeta_usd → Tarjeta USD`) y usarlo en los 4 archivos (y en `QuickAddModal`/`TemplatesTab` para no repetir la lista).
- **Criterio de aceptación:** Ningún badge ni subtítulo muestra `tarjeta_usd` ni claves internas de DB en minúscula.

#### #11 — Mejoras de UX en `NewMonthModal` con muchos pendientes
- **Archivo:** `src/client/components/NewMonthModal.tsx` (`L271-L340`, `L415-L457`)
- **Problema:** Con 44 pendientes en triage, el footer (`Cancelar` / `Siguiente`) queda al final de un scroll largo, no hay botón masivo para arrastrar/descartar todos, y el checkbox `"Marcar YYYY-MM como cerrado"` se muestra aunque el período ya esté cerrado.
- **Cambio propuesto:**
  - Envolver la lista de ítems de triage en `max-h-60 overflow-y-auto` para que los botones de acción del modal queden visibles.
  - Agregar botones compactos `"Todos arrastrar"` / `"Todos descartar"` en el encabezado del bloque de triage.
  - Ocultar el checkbox `cerrarAnterior` si el período origen ya está cerrado (pasando `cerrado` desde el preview o `PeriodoRow`).
- **Criterio de aceptación:** Con 44 pendientes, los botones `Cancelar`/`Siguiente` son accesibles sin scrollear toda la lista y se puede cambiar el triage en bloque con 1 click.

#### #12 — Reducir duplicación en generación de pendientes y tabs simples de Config
- **Archivos:** `src/server/routes/periodos.ts` (`L592-L687`), `src/client/pages/config/CategoriasTab.tsx`, `src/client/pages/config/FormasPagoTab.tsx`
- **Problema:**
  - `GET /:periodo/preview-generar-pendientes` y `POST /:periodo/generar-pendientes` duplican ~45 líneas de consulta y filtrado; cualquier cambio de lógica puede hacer que preview y ejecución diverjan.
  - `CategoriasTab` (184 líneas) y `FormasPagoTab` (187 líneas) son CRUD idénticos de un único campo `nombre`.
- **Cambio propuesto:**
  - Extraer `calcularPendientesFaltantes(db, userEmail, periodo)` en `src/server/routes/periodos.ts` y llamarla desde ambos endpoints.
  - Evaluar unificar `CategoriasTab` y `FormasPagoTab` en un componente `SimpleNameListTab` (opcional si se prefiere mantener archivos separados).
- **Criterio de aceptación:** `npm test` (38/38 tests) sigue pasando verde sin cambios de comportamiento en API ni UI.

---

### Nice to have

#### #13 — Resetear scroll al cambiar de tab
- **Archivo:** `src/client/App.tsx` (`L28`)
- **Cambio propuesto:** Agregar `useEffect(() => { window.scrollTo(0, 0); }, [tab]);` en `App`.
- **Criterio de aceptación:** Cambiar de `Dashboard` (scrolleado) a `Pendientes` o `Config` arranca siempre arriba (`scrollY === 0`).

#### #14 — Sub-tabs de `Config` en barra horizontal scrolleable en móvil
- **Archivo:** `src/client/pages/Config.tsx` (`L105-L128`)
- **Cambio propuesto:** Cambiar `flex flex-wrap gap-2` por `flex gap-2 overflow-x-auto pb-1 sm:flex-wrap` y agregar `shrink-0` a cada botón de tab.
- **Criterio de aceptación:** En `375×812` las sub-tabs de Config ocupan 1 sola fila scrolleable en vez de 4 filas (~220 px).

#### #15 — Limpiar error viejo en `QuickAddModal` y timer de `notice` en `Config`
- **Archivos:** `src/client/components/QuickAddModal.tsx` (`L137-L158`, `L293`), `src/client/pages/Config.tsx` (`L88-L91`)
- **Cambio propuesto:**
  - En `QuickAddModal`, llamar `if (error) setError(null)` al modificar `monto`, `descripcion` o aplicar un template.
  - En `Config`, guardar el `ReturnType<typeof setTimeout>` en un `useRef`, hacer `clearTimeout` antes de agendar uno nuevo y limpiarlo en el cleanup de `useEffect`.
- **Criterio de aceptación:** El mensaje de error desaparece al corregir el campo; dos notificaciones seguidas en Config muestran la segunda durante los 3,5 s completos.

#### #16 — Contexto de período y buscador en `Pendientes` + botón `×` en filtro de `Dashboard`
- **Archivos:** `src/client/pages/Pendientes.tsx` (`L134-L141`), `src/client/pages/Dashboard.tsx` (`L554-L563`)
- **Cambio propuesto:**
  - Mostrar `formatPeriodoLabel(periodo)` junto al título `Pendientes (N)` y agregar un input de búsqueda simple (por descripción/categoría/forma de pago) cuando haya pendientes.
  - Agregar botón `×` (`aria-label="Limpiar filtro"`) dentro del input de búsqueda de `Dashboard` cuando `filtro` no está vacío.
- **Criterio de aceptación:** En `Pendientes` se identifica de un vistazo el mes activo y se puede filtrar; en `Dashboard` se limpia la búsqueda en 1 toque.

---

### Menores (opcionales)

#### #17 — `batchFormaPago` inicializado en `'Santander'` hardcoded
- **Archivo:** `src/client/pages/Pendientes.tsx` (`L39`)
- **Cambio propuesto:** Inicializar con la primera opción disponible de `formasPago` si `'Santander'` no existe en la lista del usuario.

#### #18 — Schemas Zod repetidos en rutas del server
- **Archivos:** `src/server/routes/gastos.ts`, `src/server/routes/periodos.ts`, `src/server/routes/config.ts`
- **Cambio propuesto:** Centralizar `montoCentavosSchema` y `periodoRegex` en un pequeño módulo compartido (o en `src/server/types.ts`) si se tocan las rutas.

#### #19 — Scrollbar clara nativa en Windows dentro de modales oscuros
- **Archivo:** `src/client/index.css`
- **Cambio propuesto:** Confirmar que `color-scheme: dark` aplique en `html` (además de `:root`) y agregar `scrollbar-color: #3f3f46 transparent; scrollbar-width: thin;` en `html` para suavizar scrollbars nativas en Chrome/Edge Windows.

---

## Verificación final esperada al implementar
1. `npm run typecheck` sin errores.
2. `npm test` con todos los tests pasando (incluyendo nuevos tests de `formatMontoInput` para punto decimal `.`).
3. `npm run build` exitoso.
4. Validación visual en `1280×800` y `375×812` de Dashboard, Pendientes, QuickAddModal, NewMonthModal y Config.
