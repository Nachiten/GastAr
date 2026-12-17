---
modifiedDate: 2026-12-17T16:29:28-03:00
createdDate: 2026-12-17T16:28:58-03:00
---
# Modelo de Dominio y Reglas de Negocio 

Este documento refina las entidades, el ciclo de vida de los gastos y los requisitos de experiencia de usuario para la mini web app de finanzas personales. Complementa a `gastos_app_spec.md`.

## 1. Requisitos de Plataforma y UX (No negociables)

* **Responsive Mobile-First:** Debe ser igual de cómoda y rápida de usar desde la PC (análisis, cierre de mes, importación de tarjetas) como desde el celular (cargar un café, marcar un pendiente como pagado).
* **PWA (Progressive Web App) en lugar de APK:** No hace falta compilar un APK. En la v1, agregando un `manifest.json` y un Service Worker básico a la web, podés "Instalar" la app en la pantalla de inicio del celular desde Chrome/Safari. Se abre a pantalla completa sin barra de navegador, se actualiza al instante cuando desplegás cambios y no requiere Play Store.

## 2. El Modelo de Objetos (Entidades)

### 2.1 El Gasto (Transacción)
Todo movimiento que afecta tu patrimonio consolidado es un **Gasto** (los ingresos menores, rendimientos y reintegros son gastos con **monto negativo**).

| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | UUID / Int | Identificador único |
| `periodo` | String (`YYYY-MM`) | Mes contable al que pertenece |
| `precio` | Decimal | Negativo para rendimientos/reintegros |
| `dia` | Date | Fecha exacta de ejecución o estimada |
| `descripcion` | String | Ej: `"Psico 4/12"`, `"Café"`, `"SUBE"` |
| `categoria` | String | Autocompletable en base a reglas/historial de `descripcion` |
| `forma_pago` | String | Ej: `MP`, `Santander`, `PP`, `Efectivo` (opcional en Pendientes) |
| `tipo` | Enum | `fijo` \| `unico` \| `variable` \| `servicio` \| `tarjeta_ignacio` \| `tarjeta_ary` \| `tarjeta_usd` |
| `estado` | Enum | `pendiente` \| `ejecutado` |
| `es_estimado` | Boolean | `true` para servicios o montos provisorios sujetos a ajuste |
| `regla_origen_id` | Nullable FK | Referencia a la plantilla fija, suscripción o servicio que lo generó |

### 2.2 Tipos de Gasto y Flujo `Pendiente` → `Ejecutado`

1. **Gasto Fijo:** Nace **siempre** como `pendiente` a principio de mes (generado desde la Tabla Maestra) y al pagarlo pasa a `ejecutado` (con opción de editar monto o fecha si hubo un imprevisto).
2. **Gasto Único:** Movimiento eventual (regalos, compras grandes, ajustes puntuales). Se carga directo como `ejecutado` (o eventualmente `pendiente` si lo querés reservar).
3. **Variable:** Todo lo que no matchea lo anterior (el día a día: cafés, SUBE, súper, rendimientos diarios MP/PP).
4. **Servicio:** Igual que un Fijo (nace en `pendiente` al abrir el mes), pero con `es_estimado = true` tomando el monto del mes anterior como referencia. Al llegar la factura real y pagarla, se edita el monto y pasa a `ejecutado`.

### 2.3 Tabla Maestra de Gastos Fijos (Plantillas)
En lugar de solo guardar `Precio × Cantidad`, la plantilla define la **regla de recurrencia**:
* **Ejemplo (Psicólogo):**
  * `nombre`: `"Psico"`
  * `monto`: `45000`
  * `frecuencia`: `semanal`
  * `dia_semana`: `viernes` (5)
* **Comportamiento al abrir `2026-12`:** El motor calcula qué viernes caen en diciembre de 2026 y genera automáticamente:
  * `Psico 4/12` ($45.000) — `pendiente`
  * `Psico 11/12` ($45.000) — `pendiente`
  * `Psico 18/12` ($45.000) — `pendiente`
  * `Psico 25/12` ($45.000) — `pendiente`

### 2.4 Suscripciones
* Campos: `nombre`, `monto`, `moneda` (`ARS`/`USD`), `estado` (`activa`/`cancelada`), `frecuencia` (`mensual`/`anual`), `dia_renovacion`, `mes_renovacion` (para anuales).
* **Al abrir mes:** Si es mensual (o anual y coincide con el mes), genera una entrada en `pendientes` automáticamente con la fecha correspondiente (ej. día 1 para mensuales, o la fecha exacta para anuales).

### 2.5 Tarjetas de Crédito (Importadas)
* Importadas desde el `.xlsx`/`.csv` del banco con tabla de reglas (exacta / substring / fuzzy).
* Mantiene separados los bloques: `Ignacio` (con cuotas `1/3` → `2/3`), `Ary` (para liquidar aparte) y `USD`.

### 2.6 Presupuesto Mensual (Dashboard / Vista Derivada)
No es una tabla que cargás a mano, es un cálculo en tiempo real:
* `Saldo sobrante total` = `Saldo inicial` + `Sueldo/Ingresos` − `Ejecutados` − `Pendientes`.
* `Saldo por semana restante` = `Saldo sobrante total` / `Semanas restantes del mes`.
* **Comparativa:** Muestra el desvío contra tu objetivo teórico semanal (`presupuesto_semanal_objetivo`, editable, default `$200.000`).

---

## 3. Análisis Crítico: Lo que está muy bien y lo que conviene cuestionar

En general **el modelo está impecable**: unificar casi todo en una sola entidad `Gasto` con `estado` (`pendiente`/`ejecutado`) y `tipo` hace que la base de datos sea simple, consultable y libre de duplicaciones raras. Dicho esto, acá van **4 puntos críticos** para definir antes de escribir código:

### 1. ¿Cómo se manejan las "Semanas restantes" para no romper el cálculo?
En tu ejemplo, diciembre 2026 tiene 5 viernes o 4.x semanas calendario. Si el día 29 del mes quedan 2 días, dividir `Saldo sobrante / 0.28` puede darte un número absurdo (ej. "$500.000 por semana").
* **Sugerencia:** Definir explícitamente la regla de cálculo en la UI. Por ejemplo: contar **semanas calendario restantes incluyendo la actual** (o usar un piso mínimo de `1` semana para los últimos días del mes).

### 2. El peligro de duplicar Suscripciones vs. Tarjeta de Crédito
Si una suscripción (ej. Spotify, Google Pro, Steam) se paga con **tarjeta de crédito**:
* En el mes $N$, entra como `pendiente` (para que no te gastes esa plata).
* Cuando importás el resumen de la tarjeta, vuelve a aparecer ese mismo consumo.
* **Sugerencia:** Al agregar la suscripción a `Pendientes`, definir un campo `via_tarjeta: boolean`. Si es `true`, al importar la tarjeta o al cerrar el resumen, la app te permite **vincular/marcar como ejecutada** la suscripción pendiente en vez de sumarla dos veces.

### 3. `forma_pago` en gastos `pendientes`
Al generar `Psico 4/12` como pendiente el día 1 del mes, todavía no sabés si ese viernes lo vas a pagar con `MP`, `PP` o `Santander`.
* **Sugerencia:** Hacer que `forma_pago` sea **nullable/opcional** mientras `estado === 'pendiente'`, y pedirlo recién en el mini-modal de un toque cuando hacés clic en **"Marcar como pagado"**.

### 4. Feriados o reprogramaciones en gastos semanales
En diciembre 2026, el `Psico 25/12` cae Navidad.
* **Sugerencia:** No compliques el generador automático metiendo calendarios de feriados. Simplemente asegurate de que en la lista de `Pendientes` tengas dos acciones rápidas de un clic: **Editar fecha/monto** (para pasarlo al jueves 24/12 si hace falta) y **Cancelar/Eliminar** (si esa semana se suspende la sesión).

## Resoluciones de Análisis Crítico (Append a V2)

### 1. División del mes: "Cuartos" en lugar de semanas calendario
- El presupuesto y los controles semanales **no usan semanas calendario reales** (lunes a domingo), sino **4 cuartos fijos** por mes.
- Regla de asignación de días para que cierren en enteros (considerando meses de hasta 31 días):
  - **Q1:** días 1–8 (8 días)
  - **Q2:** días 9–16 (8 días)
  - **Q3:** días 17–24 (8 días)
  - **Q4:** días 25–fin de mes (hasta 7 días en meses de 31)
- El indicador `Saldo por semana restante` divide el saldo utilizable por la cantidad de cuartos restantes del mes.

### 2. Suscripciones: solo widget informativo (no generan `Pendientes`)
- Dado que las suscripciones se pagan mayoritariamente con tarjeta de crédito (entran en el resumen del mes siguiente), **no deben generar filas automáticas en `Pendientes`**.
- Funcionan exclusivamente como un **panel/alerta orientativa** en el dashboard (*"este mes renueva X por USD/ARS Y"*), evitando doble conteo cuando luego se importa el resumen de la tarjeta.

### 3. Cola de arrastre de `Pendientes` al cambiar de mes
- Al ejecutar la acción **"Iniciar nuevo mes"**, si quedaron `Pendientes` sin ejecutar del mes anterior, el sistema muestra una **cola de revisión (triage)** donde el usuario elige por cada ítem:
  - **Arrastrar** al nuevo mes.
  - **Descartar / Borrar** (si quedó obsoleto o *stale*).

### 4. Forma de pago por defecto
- `MP` (Mercado Pago) es la **forma de pago por defecto** en la creación de cualquier gasto o pendiente.
- El campo sigue siendo editable en cualquier momento si se usó otra cuenta (`PP`, `BANCO`, `EFECTIVO`).

### 5. Manejo de imprevistos en `Pendientes`
- Cada ítem generado en `Pendientes` (por ejemplo, sesiones semanales recurrentes) debe contar con acciones rápidas de **1 clic para Editar (fecha/monto) o Cancelar/Eliminar**, cubriendo feriados, reprogramaciones o cambios puntuales sin tocar la regla maestra.