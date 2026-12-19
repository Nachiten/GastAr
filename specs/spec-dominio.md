---
status: active
updated: 2026-12-19
code:
  - src/domain/presupuesto.ts
  - src/domain/recurrencia.ts
  - src/server/routes/gastos.ts
  - src/server/routes/periodos.ts
  - src/server/routes/config.ts
  - src/client/pages/Dashboard.tsx
  - src/client/pages/Movimientos.tsx
  - src/client/movimientos.ts
  - src/client/pages/Pendientes.tsx
  - src/client/pages/Config.tsx
  - src/client/pages/config/ActiveInactiveList.tsx
  - src/client/pages/config/MaestroTab.tsx
  - src/client/pages/config/SuscripcionesTab.tsx
  - src/client/pages/config/TarjetasTab.tsx
  - src/client/pages/config/FormasPagoTab.tsx
  - src/client/pages/config/PeriodoExportTab.tsx
  - src/client/pages/config/TemplatesTab.tsx
  - src/client/components/QuickAddModal.tsx
  - src/client/components/NewMonthModal.tsx
  - src/client/components/EditModal.tsx
  - tests/domain/presupuesto.test.ts
  - tests/domain/recurrencia.test.ts
  - tests/domain/format.test.ts
  - tests/domain/movimientos.test.ts
---

# Spec: Dominio y Reglas de Negocio (GastAr)

## Resumen
Especificación funcional unificada de **GastAr** (merge de v1 y v2, prevaleciendo v2 en las resoluciones). Modela las finanzas personales por usuario (`user_email`) bajo el principio de **patrimonio consolidado en ARS**, ciclo de vida `pendiente → ejecutado`, presupuesto por cuartos fijos, bloque de tarjetas discriminado por tarjeta, templates de carga rápida y apertura asistida de mes en 2 pasos.

## Comportamiento

### 1. Principio Rector: Patrimonio Consolidado (en ARS)
- **No se registran transferencias internas** entre cuentas propias (ej. Santander → MP → PP).
- Solo se registran entradas y salidas reales del patrimonio en ARS. Los rendimientos diarios (MP/PP), reintegros (ej. transferencia de Ary/papá por su parte de la tarjeta) y ventas de USD se cargan como gastos con **monto negativo**. Las compras de USD con pesos se cargan como gasto `unico` positivo en ARS.
- **Límite de montos:** Tope de `±99.999.999.999,99` (`MAX_MONTO_CENTAVOS = 9_999_999_999_999`, 11 dígitos enteros) validado en UI y API.
- **Consumos en USD (`tarjeta_usd`):** son **estrictamente informativos** en v1 (se pagan con USD de cuentas no trackeadas). Guardan centavos de USD y quedan **excluidos** de `Saldo Teórico`, `Saldo utilizable`, `pendientesArsCentavos` y toda suma en ARS.
- **Conciliación manual de saldos:** El panel lista siempre todas las cuentas del ABM de `Formas de pago` (en `$ 0` cuando aún no se cargó valor en el período; cualquier cuenta histórica ya borrada del ABM sigue visible con opción de eliminar). Al hacer clic en el monto de una cuenta se edita inline vía `PUT /api/periodos/:periodo/saldos-reales` y el sistema calcula en tiempo real:
  - `Saldo Teórico` = `Saldo inicial` + `Sueldo` − `Σ Gastos ejecutados en ARS` (excluye `pendiente` y excluye `tarjeta_usd`).
  - `Error de cálculo` = `Σ Saldos Reales` − `Saldo Teórico`.

### 2. Entidad Unificada: `Gasto`
Todo movimiento vive en la misma tabla filtrado por `user_email` y `periodo` (`YYYY-MM`):
- `precio_centavos`: entero en ARS (negativo para rendimientos/reintegros/ventas USD), o en centavos de USD si `tipo = 'tarjeta_usd'`.
- `dia`: fecha exacta de ejecución o estimada (`YYYY-MM-DD`, opcional en pendientes `cantidad_fija`; al crearse/pasar a `ejecutado` sin fecha toma `hoyArgentina()` en timezone `America/Argentina/Buenos_Aires`).
- `descripcion`: texto libre o generado (ej. `"Psico 4/12"`, `"Café"`, `"SUBE"`).
- `categoria`: seleccionable desde el ABM de `Categorías` (`Config > Categorías`) y autocompletable según historial reciente (`categoriasSugeridas`, últimos 300 gastos del usuario).
- `forma_pago`: seleccionable vía `<select>` desde el ABM de `Formas de pago` (`Config > Formas de pago`, compartido con la conciliación de saldos, templates de carga rápida y pagos en `Pendientes`), precargado automáticamente por usuario con `Efectivo`, `Santander`, `MP`, `PP`. Default **`MP`** al crear gastos o pendientes; valores históricos borrados del ABM se preservan como opción al editar.
- `tipo`: `fijo | unico | variable | servicio | tarjeta | tarjeta_usd`.
- `tarjeta_id`: referencia a `tarjetas` (obligatoria si `tipo` es `tarjeta | tarjeta_usd`, nula en el resto; validada en creación y edición).
- `estado`: `pendiente | ejecutado`.
- `es_estimado`: `true` en servicios o montos provisorios sujetos a ajuste al pagar; pasa a `false` automáticamente al pasar a `ejecutado`.
- `cuota_actual` / `cuota_total`: opcionales manuales, **solo habilitados para `tarjeta | tarjeta_usd`** con invariante `cuota_actual <= cuota_total`.
- `regla_origen_id`: referencia opcional a la plantilla fija o servicio que lo generó.

#### Flujo por tipo
1. **Fijo:** Nace `pendiente` al abrir el mes (o al generar pendientes) desde la Tabla Maestra. Al pagarlo (`POST /api/gastos/:id/pagar`) pasa a `ejecutado` (permitiendo ajustar monto/fecha/forma de pago en 1 toque).
2. **Servicio:** Igual que Fijo, pero nace con `es_estimado = true` usando el último monto ejecutado del mes anterior como referencia (o el monto base de la regla si no hay historial). Al pagar la factura real, se edita el monto y pasa a `ejecutado` (`es_estimado = false`).
3. **Único:** Movimiento eventual o grande (regalos, compra/venta USD, ajustes grandes). Se carga directo como `ejecutado` (o `pendiente` si se quiere reservar).
4. **Variable:** Día a día en débito/efectivo (cafés, SUBE, súper, salidas, rendimientos diarios negativos).
5. **Tarjetas (`tarjeta`, `tarjeta_usd`) + ABM de Tarjetas:** Cada usuario define sus tarjetas en `Config > Tarjetas` (ej. `Visa Nacho`, `Amex Nacho`, `Visa Ary` marcada con `es_tercero = true`). Si una tarjeta ya tiene gastos históricos, al "borrarla" se desactiva (`activa = false`, `softDeleted: true`) para no romper el historial.
   - Los consumos no se anotan día a día sino cuando llega/se paga el resumen (en v1 carga manual; importador `.csv`/`.xlsx` en v2).
   - Mientras están `pendiente` reservan plata en `Saldo utilizable` (los ARS) pero no afectan `Saldo Teórico`.
   - Al pagar el resumen en el banco, se marcan como `ejecutado` en lote (`POST /api/gastos/pagar-tarjetas-lote`, opcionalmente filtrado por `tarjetaId`) o se cargan directo como `ejecutado`.
   - Las tarjetas con `es_tercero = true` muestran su subtotal aparte para rendir cuentas; el reintegro se carga como monto negativo asociado a esa tarjeta para cerrar la cuenta y la conciliación.
   - `tarjeta_usd` se muestra solo en su bloque informativo en USD y nunca entra en cálculos en ARS (aunque sus pendientes sí se listan en `Pendientes` para poder marcarlos pagados).

### 3. Acciones Rápidas, Configuración y UX Mobile-First
- **Carga rápida (`QuickAddModal`):**
  - Valores por defecto inteligentes: fecha de hoy (`hoyArgentina()` si pertenece al período, o día 01 del período), `forma_pago = 'MP'`, tipo `variable`, estado `ejecutado`, sugerencia de categoría por historial y checkbox **`Cargar otro`** activado por defecto para carga continua.
  - Atajo de teclado **`N`** en desktop para abrir el modal sin soltar el teclado; no se resetea el formulario ante refreshes en background.
  - **Templates de carga rápida (`Config > Carga rápida`):** ABM de chips personalizables (`label`, `descripcion`, `categoria`, `formaPago`, `tipo`, `esNegativo`) que precargan el modal en 1 toque.
- **Acciones de 1 clic en `Pendientes`:**
  - **Marcar como pagado** (`pendiente → ejecutado`, con confirmación rápida de monto/forma de pago/fecha y toast con `Deshacer`).
  - **Pagar tarjetas en lote** para todos los pendientes de tarjeta del período o por tarjeta específica (con confirmación y preview explícito).
  - **Eliminar todos los pendientes** del período actual (`DELETE /api/gastos/pendientes?periodo=YYYY-MM`) con confirmación tipeada estilo GitHub (`borro X pendientes` / `borro 1 pendiente`).
  - **Editar** fecha, monto o cualquier campo.
  - **Cancelar / Eliminar** (con confirmación) sin modificar la plantilla maestra.
- **Períodos cerrados en modo solo lectura (`cerrado = true`):**
  - En frontend se inhabilitan la creación y edición de movimientos, el atajo `N`, el FAB `+` móvil, la edición de saldos reales en conciliación, las acciones en `Pendientes` y `Generar pendientes` en `Config > Fijos y Servicios`.
  - El botón `Nuevo gasto` se reemplaza por **`Reabrir mes`** (con `ConfirmDialog` de confirmación → `PATCH /api/periodos/:periodo` con `{ cerrado: false }`), además de mostrar un banner de solo lectura en `Dashboard` y `Pendientes`.
- **Modales seguros ante selección de texto (`useModalA11y`):** Todos los modales cierran al hacer clic en el backdrop únicamente si el gesto comenzó y terminó sobre el backdrop (`backdropProps`), evitando cierres accidentales al arrastrar texto hacia afuera.
- **Configuración (`Config`):**
  - Tabs ordenadas por frecuencia de uso: `Fijos y Servicios` (default), `Suscripciones`, `Carga rápida`, `Categorías`, `Formas de pago`, `Tarjetas`, `Períodos y Export`.
  - En **`Fijos y Servicios`**, **`Suscripciones`** y **`Tarjetas`**, todos los ítems se pueden **Desactivar / Reactivar** en 1 clic sin borrarlos, separados en dos listados diferenciados: **Activas** arriba e **Inactivas** abajo (con contador y nota de efecto: no generan pendientes, no aparecen en el dashboard u ocultas al cargar gastos nuevos).
  - Todas las ediciones de entidades en `Config` abren un **`EditModal`** dedicado (en lugar de formularios inline).
  - **`Períodos y Export`:** Lista todos los períodos agrupados por año (más recientes primero), permite editar/cerrar/borrar períodos y exportar backup completo `.json` o tabla de gastos `.csv` (con protección contra CSV injection y filtro opcional por período).
- **Control manual total + confirmación obligatoria al borrar:** Cualquier entidad (gastos `pendiente` o `ejecutado`, consumos de tarjeta, tarjetas, categorías, formas de pago, templates, saldos reales, períodos, maestro de fijos/servicios y suscripciones) siempre se puede crear, editar y borrar manualmente. Toda acción de borrado exige **confirmación explícita** previa (`ConfirmDialog`).
- **PWA responsive:** Cómoda tanto en PC (cierre de mes, carga continua, análisis) como en celular (FAB `+`, navegación inferior fija, tildar pendientes).

### 4. Tabla Maestra de Gastos Fijos y Servicios
- Define reglas de recurrencia (`gastos_fijos_maestro`) para generar `pendientes` al abrir un mes o manualmente sobre un período existente:
  - **Semanal** (`dia_semana`, 0=domingo..6=sábado): calcula todas las ocurrencias de ese día en el mes y genera una fila por ocurrencia (`"<Nombre> <día>/<mes>"`).
  - **Mensual** (`dia_mes`, 1–31): genera 1 fila con esa fecha (o último día del mes si excede).
  - **Cantidad fija** (`cantidad_mensual`, 1–31): genera N filas en el mes sin fecha fija (`dia = null`).
- Los ítems marcados como `servicio` toman como monto estimado el último monto ejecutado del mes anterior para esa `regla_origen_id` (o el monto base de la plantilla si no hay historial) y nacen con `es_estimado = true`.
- **Generación manual sobre período existente (`MaestroTab`):** Botón al pie de `Fijos y Servicios` que consulta `GET /api/periodos/:periodo/preview-generar-pendientes`, muestra un modal de preview/confirmación (ítems a generar vs ya existentes + pasados) y ejecuta `POST /api/periodos/:periodo/generar-pendientes` en un `db.batch()`:
  - Omite reglas que ya tienen al menos un gasto en ese período (`regla_origen_id` presente).
  - Omite ocurrencias con fecha ya pasada (`dia < hoyArgentina()`); las de `cantidad_fija` (`dia === null`) siempre se incluyen si la regla no existía en el período.

### 5. Suscripciones (Solo Widget Informativo)
- Campos: `nombre`, `monto`, `moneda` (`ARS | USD`), `estado` (`activa | cancelada`, mostrado en UI como `Activa` / `Inactiva` con toggle `Desactivar` / `Reactivar` en 1 clic), `frecuencia` (`mensual | anual`), `dia_renovacion`, `mes_renovacion` (obligatorio para anuales).
- **Regla v2:** **NO generan filas en `Pendientes`** (para evitar doble conteo con la tarjeta de crédito).
- Se muestran como **panel informativo en el dashboard** filtrando las `activa` que renuevan en el mes (`mensual` o `anual` con `mes_renovacion === mes`), ordenadas por día de renovación, con subtotales en `ARS` y `USD`.

### 6. Presupuesto Mensual, Cuartos Fijos y Dashboard
El dashboard se calcula en tiempo real (`calcularDashboard` en `src/domain/presupuesto.ts`) usando timezone **`America/Argentina/Buenos_Aires`**:
- **División del mes en 4 cuartos fijos (regla v2):**
  - **Q1:** días 1–8
  - **Q2:** días 9–16
  - **Q3:** días 17–24
  - **Q4:** días 25–fin de mes
- **Indicadores (todos en ARS, excluyendo `tarjeta_usd`):**
  - `Saldo utilizable total` = `Saldo inicial` + `Sueldo` − `Ejecutados (ARS)` − `Pendientes (ARS)`.
  - `Cuartos restantes`: en el mes en curso, cantidad de cuartos desde el cuarto actual inclusive hasta Q4 (`1` a `4`, nunca `0`). En un mes futuro es `4`; en un mes pasado o `cerrado = true` es `1` (muestra el saldo final sin dividir). En el KPI principal `Saldo por Q restante` (primero y con acento fuerte, seguido por `Saldo utilizable total` con prioridad secundaria) se muestra inline con badge (`Dividido en los {N}Q restantes` / `En el 1Q restante`).
  - `Saldo por cuarto restante` = `Math.round(Saldo utilizable total / Cuartos restantes)`.
  - **Comparativa de gasto en Variables por cuarto:** gasto real en `variable` ejecutado agrupado en Q1–Q4 vs `presupuesto_semanal_centavos` (editable por período, default `$200.000` / `20_000_000` centavos).
- **Dashboard vs. pestaña `Movimientos`:**
  - **`Dashboard`** queda como panel de control de resultados del período: KPIs principales, comparativa `Variables por cuarto (Q1–Q4)`, panel de conciliación de saldos reales y widget informativo de suscripciones.
  - **`Movimientos`** (tab superior y en navegación inferior móvil, junto a `Dashboard`, `Pendientes` y `Config`) concentra los bloques del período y el filtro global de movimientos, organizado en **dos vistas (tabs internas)**:
    - **`Por bloques` (default):** unifica los **8 bloques del período** bajo un mismo selector multi-toggle (`Variables`, `Pendientes`, `Fijos`, `Únicos`, `Servicios`, `T. Propias`, `T. Terceros`, `USD`) con contador por chip, atenuación en bloques vacíos y acciones rápidas **`Con mov.` / `Todos` / `Ninguno`** para limpiar y elegir 2–3 bloques a comparar en 1 clic.
      - **Default inicial:** se activan automáticamente todos los bloques que tienen movimientos (`> 0` ítems) en el período (si el período no tiene ninguno, muestra todos). Cambiar de período no resetea los filtros elegidos manualmente.
      - **Filtro secundario global por cuarto (`Todos | Q1 | Q2 | Q3 | Q4`, exclusivo, default `Todos`):** vive en la barra de filtros (prioridad secundaria) y aplica a **todos los bloques** filtrando cada movimiento por su cuarto según `dia` (con fallback a `Q1` si `dia === null`) y actualizando los contadores de los chips. En `Variables`: en `Todos` mezcla los 4 cuartos con micro-badge `Q1–Q4` por fila y barra de objetivo mensual (`4 × presupuesto_semanal_centavos`); al elegir un `Q` puntual muestra ese cuarto y su presupuesto específico.
      - **Layout comparativo:** en desktop usa grilla adaptativa de `1 / 2 / 3` columnas (`items-start`), alternando tabla completa (1 bloque) y tabla compacta unificada de 3 columnas con fecha en el subtítulo (`>= 2` bloques, soportando pago rápido en `Pendientes` y sub-grupos por tarjeta en `Tarjetas`). En móvil (`375px`) los chips viven en una tira horizontal scrolleable (`overflow-x-auto`) y los bloques se apilan en 1 columna.
      - **Buscador global (`Filtrar movimientos...`):** cuando hay texto, busca en los 8 bloques y todos los Q mostrando solo los bloques con coincidencias. No se calcula un total sumado entre bloques seleccionados porque los gastos `tarjeta` en estado `pendiente` aparecen tanto en `Pendientes` como en `Tarjetas`.
      - Los 8 bloques son:
        1. **Variables** (`variable`, `ejecutado`, con barra de presupuesto mensual o por cuarto según el filtro de Q)
        2. **Pendientes (no impactados)** (todo gasto ARS en estado `pendiente`, con pago rápido + `Deshacer`)
        3. **Fijos impactados** (`fijo`, `ejecutado`)
        4. **Únicos** (`unico`, `ejecutado`)
        5. **Servicios** (`servicio`, `ejecutado`)
        6. **Tarjetas de terceros** (`tarjeta` con `es_tercero = true`, incluyendo pendientes y ejecutados, con desglose por tarjeta)
        7. **Tarjetas propias** (`tarjeta` con `es_tercero = false`, incluyendo pendientes y ejecutados, con subtotal conjunto y desglose por tarjeta)
        8. **Gastos USD tarjeta** (`tarjeta_usd`, bloque informativo aparte en USD)
    - **`Comparar Qs`:** vista dedicada para comparar `Variables` entre cuartos (`Q1–Q4`) lado a lado, con todos los cuartos activos por defecto en desktop, toggles `Q1–Q4` + acciones rápidas **`Todos` / `Ninguno`** para limpiar y comparar 2–3 cuartos en 1 clic, y selector segmentado `Q1–Q4` + `Ver todos` en móvil.

### 7. Flujo "Iniciar Nuevo Mes" (Wizard de 2 pasos)
Al crear el período `YYYY-MM` siguiente (`NewMonthModal` + `GET /api/periodos/:periodo/preview-siguiente` + `POST /api/periodos/:periodo/iniciar-siguiente`, ejecutado de forma atómica en un `db.batch()` de D1):
1. **Paso 1 — Datos del período y Triage de `Pendientes`:**
   - **Arrastre de saldo:** el `Saldo real total` del cierre del mes anterior pasa como `Saldo inicial` sugerido (editable). Si el mes anterior no tiene saldos reales cargados (`tieneSaldosReales = false`), se muestra un aviso explícito en vez de arrastrar `$0` en silencio. También precarga `sueldo`, `presupuestoSemanal` y opción `cerrarAnterior` (default `true`).
   - **Triage de `Pendientes` del mes anterior (regla v2):** por cada ítem `pendiente` del mes anterior el usuario elige **Arrastrar** al nuevo mes (default) o **Descartar/Borrar**.
2. **Paso 2 — Revisión y ajuste de Fijos y Servicios (si hay reglas activas):**
   - Muestra las reglas activas del maestro con su monto sugerido (para `servicio`, el último monto ejecutado del mes anterior; para `fijo`, el monto del maestro) y permite ajustar montos inline antes de generar.
   - Los ajustes enviados en `ajustesMaestro` se actualizan **atómicamente en `gastos_fijos_maestro`** y se aplican a los pendientes generados para el nuevo mes dentro del mismo `db.batch()`.
3. **Suscripciones:** NO se agregan a pendientes; el widget del dashboard filtra automáticamente las que renuevan en el nuevo mes.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/domain/presupuesto.ts` | Cuartos Q1–Q4 (timezone Argentina), `MAX_MONTO_CENTAVOS`, saldo utilizable, saldo teórico, bloques del dashboard, suscripciones del mes y error de conciliación. |
| `src/domain/recurrencia.ts` | Generador de pendientes (`semanal`, `mensual`, `cantidad_fija`) desde el maestro de fijos y servicios. |
| `src/server/routes/gastos.ts` | Endpoints Hono para CRUD de gastos, invariantes de tarjeta/cuotas, `pagar` individual, `pagar-tarjetas-lote` y `DELETE /pendientes` masivo por período. |
| `src/server/routes/periodos.ts` | Endpoints Hono para períodos, dashboard consolidado, saldos reales, preview/inicio atómico de mes y preview/generación de pendientes faltantes. |
| `src/server/routes/config.ts` | Endpoints Hono para ABM de tarjetas (con soft-delete), maestro, suscripciones, categorías, formas de pago (con precarga automática), templates de carga rápida y exportación `.json`/`.csv`. |
| `src/client/pages/Dashboard.tsx` | Panel de control de resultados: indicadores KPI, cuartos Q1–Q4, conciliación de saldos reales y suscripciones del mes. |
| `src/client/pages/Movimientos.tsx` | Vista de movimientos del período con dos tabs: `Por bloques` (selector multi-toggle de los 8 bloques, grilla comparativa y filtro global `Todos \| Q1–Q4`) y `Comparar Qs` (comparación side-by-side de variables Q1–Q4). |
| `src/client/movimientos.ts` | Lógica pura de filtrado, metadatos de los 8 bloques, default de bloques con movimientos y construcción de vistas `Por bloques` y `Comparar Qs`. |
| `src/client/pages/Pendientes.tsx` | Lista de pendientes (incluyendo USD), pago en 1 clic, pago en lote de tarjetas y edición/borrado. |
| `src/client/pages/Config.tsx` | Contenedor de tabs de configuración ordenadas por uso y `ConfirmDialog` compartido. |
| `src/client/pages/config/ActiveInactiveList.tsx` | Listado compartido en dos secciones (**Activas** arriba / **Inactivas** abajo) usado por `Fijos y Servicios`, `Suscripciones` y `Tarjetas`. |
| `src/client/pages/config/MaestroTab.tsx` | ABM de reglas recurrentes (con `Desactivar`/`Reactivar`) y modal de preview/confirmación para generar pendientes en el período actual. |
| `src/client/pages/config/SuscripcionesTab.tsx` | ABM de suscripciones informativas con toggle `Desactivar`/`Reactivar` en 1 clic. |
| `src/client/pages/config/TarjetasTab.tsx` | ABM de tarjetas propias y de terceros con `Desactivar`/`Reactivar` y soft-delete histórico. |
| `src/client/pages/config/FormasPagoTab.tsx` | ABM de formas de pago / cuentas compartidas entre gastos, templates, pendientes y conciliación de saldos. |
| `src/client/pages/config/PeriodoExportTab.tsx` | Listado de períodos agrupados por año, edición/borrado y exportación `.json`/`.csv`. |
| `src/client/pages/config/TemplatesTab.tsx` | ABM de chips/templates de carga rápida. |
| `src/client/components/QuickAddModal.tsx` | Modal de carga rápida y edición de gastos con chips, autocompletado de categoría y modo `Cargar otro`. |
| `src/client/components/NewMonthModal.tsx` | Wizard de 2 pasos para abrir el mes siguiente con triage de pendientes y ajuste atómico del maestro. |
| `src/client/components/EditModal.tsx` | Modal reutilizable para todas las ediciones dentro de `Config`. |

## Decisiones y shortcuts
- **v2 prevalece sobre v1:** Suscripciones solo como widget informativo (sin generar pendientes), cuartos fijos Q1–Q4 en vez de semanas calendario, triage de pendientes al cambiar de mes y `MP` como forma de pago por defecto.
- **Sin calendario de feriados:** Reprogramaciones o feriados (ej. Navidad) se resuelven con edición/eliminación en 1 clic sobre el pendiente generado.
- **Generación manual idempotente por regla y fecha:** Al generar pendientes en un período ya abierto se omiten reglas que ya tengan algún gasto generado en ese período y ocurrencias con `dia < hoyArgentina()`, evitando duplicados y gastos vencidos retroactivos.
- **Edición en modal dedicado (`EditModal`):** Se reemplazó la edición inline en las tabs de `Config` por un modal dedicado para reducir ruido visual y evitar estados ambiguos.
- **Precarga automática de `formas_pago` (`ensureFormasPago`):** Si un usuario tiene 0 filas en `formas_pago`, se insertan automáticamente `Efectivo`, `Santander`, `MP`, `PP` con `ON CONFLICT DO NOTHING` al leer `/api/config/formas-pago`, `/dashboard` o `/export` (si se borran todas las filas, se vuelven a precargar en la siguiente lectura).
- **Pateado a v2:** Importador de resúmenes bancarios `.xlsx`/`.csv` con `reglas_mapeo`, avance automático de cuotas (en v1 se confía en lo que trae el resumen del banco) y panel separado de cuentas en USD.
