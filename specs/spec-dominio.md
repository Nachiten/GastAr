---
status: draft
updated: 2026-12-17
code: []
---

# Spec: Dominio y Reglas de Negocio (GastAr)

## Resumen
Especificación funcional unificada de **GastAr** (merge de v1 y v2, prevaleciendo v2 en las resoluciones). Modela las finanzas personales por usuario (`user_email`) bajo el principio de **patrimonio consolidado en ARS**, ciclo de vida `pendiente → ejecutado`, presupuesto por cuartos fijos, bloque de tarjetas discriminado por tarjeta y apertura asistida de mes.

## Comportamiento

### 1. Principio Rector: Patrimonio Consolidado (en ARS)
- **No se registran transferencias internas** entre cuentas propias (ej. Santander → MP → PP).
- Solo se registran entradas y salidas reales del patrimonio en ARS. Los rendimientos diarios (MP/PP), reintegros (ej. transferencia de Ary/papá por su parte de la tarjeta) y ventas de USD se cargan como gastos con **monto negativo**. Las compras de USD con pesos se cargan como gasto `unico` positivo en ARS.
- **Consumos en USD (`tarjeta_usd`):** son **estrictamente informativos** en v1 (se pagan con USD de cuentas no trackeadas). Guardan centavos de USD y quedan **excluidos** de `Saldo Teórico`, `Saldo utilizable` y toda suma en ARS.
- **Conciliación manual de saldos:** El usuario ingresa el saldo real actual de cada cuenta en ARS (`Santander`, `MP`, `PP`, `Efectivo`, etc.) y el sistema calcula en tiempo real:
  - `Saldo Teórico` = `Saldo inicial` + `Sueldo` − `Σ Gastos ejecutados en ARS` (excluye `pendiente` y excluye `tarjeta_usd`).
  - `Error de cálculo` = `Σ Saldos Reales` − `Saldo Teórico`.

### 2. Entidad Unificada: `Gasto`
Todo movimiento vive en la misma tabla filtrado por `user_email` y `periodo` (`YYYY-MM`):
- `precio_centavos`: entero en ARS (negativo para rendimientos/reintegros/ventas USD), o en centavos de USD si `tipo = 'tarjeta_usd'`.
- `dia`: fecha exacta de ejecución o estimada (`YYYY-MM-DD`, opcional en pendientes `cantidad_fija`; al ejecutarse toma fecha en timezone `America/Argentina/Buenos_Aires`).
- `descripcion`: texto libre o generado (ej. `"Psico 4/12"`, `"Café"`, `"SUBE"`).
- `categoria`: autocompletable según historial/reglas de `descripcion`.
- `forma_pago`: default **`MP`** al crear cualquier gasto o pendiente; editable en cualquier momento (`MP`, `PP`, `Santander`, `Efectivo`, etc.).
- `tipo`: `fijo | unico | variable | servicio | tarjeta | tarjeta_usd`.
- `tarjeta_id`: referencia a `tarjetas` (obligatoria si `tipo` es `tarjeta | tarjeta_usd`, nula en el resto).
- `estado`: `pendiente | ejecutado`.
- `es_estimado`: `true` en servicios o montos provisorios sujetos a ajuste al pagar.
- `cuota_actual` / `cuota_total`: opcionales manuales, **solo habilitados para `tarjeta | tarjeta_usd`** (todo lo que no es tarjeta se paga al contado/débito sin cuotas).
- `regla_origen_id`: referencia opcional a la plantilla fija o servicio que lo generó.

#### Flujo por tipo
1. **Fijo:** Nace `pendiente` al abrir el mes desde la Tabla Maestra. Al pagarlo pasa a `ejecutado` (permitiendo ajustar monto/fecha/forma de pago en 1 toque).
2. **Servicio:** Igual que Fijo, pero nace con `es_estimado = true` usando el monto real del mes anterior como referencia. Al pagar la factura real, se edita el monto y pasa a `ejecutado` (`es_estimado = false`).
3. **Único:** Movimiento eventual o grande (regalos, compra/venta USD, ajustes grandes). Se carga directo como `ejecutado` (o `pendiente` si se quiere reservar).
4. **Variable:** Día a día en débito/efectivo (cafés, SUBE, súper, salidas, rendimientos diarios negativos).
5. **Tarjetas (`tarjeta`, `tarjeta_usd`) + ABM de Tarjetas:** Cada usuario define sus tarjetas en `Config` (ej. `Visa Nacho`, `Amex Nacho`, `Visa Ary` marcada con `es_tercero = true`). Si una tarjeta ya tiene gastos históricos, al "borrarla" se desactiva (`activa = false`) para no romper el historial.
   - Los consumos no se anotan día a día sino de un golpe cuando llega/se paga el resumen (en v1 carga manual; importador `.csv`/`.xlsx` en v2).
   - Mientras están `pendiente` reservan plata en `Saldo utilizable` pero no afectan `Saldo Teórico`.
   - Al pagar el resumen en el banco, se marcan como `ejecutado` (acción rápida de lote en Pendientes) o se cargan directo como `ejecutado`.
   - Las tarjetas con `es_tercero = true` muestran su subtotal aparte para rendir cuentas; el reintegro se carga como monto negativo asociado a esa tarjeta para cerrar la cuenta y la conciliación.
   - `tarjeta_usd` se muestra solo en su bloque informativo en USD y nunca entra en cálculos en ARS.

### 3. Acciones Rápidas y UX Mobile-First
- **Carga rápida del día a día:** Valores por defecto inteligentes (fecha de hoy, `forma_pago = 'MP'`, tipo `variable`, sugerencia de categoría por historial/presets para `SUBE`, `Café`, `Rendimiento MP/PP`).
- **Acciones de 1 clic en `Pendientes`:**
  - **Marcar como pagado** (`pendiente → ejecutado`, con confirmación rápida de monto/forma de pago).
  - **Editar** fecha o monto (ej. reprogramar `Psico 25/12` por Navidad).
  - **Cancelar / Eliminar** (con confirmación) sin modificar la plantilla maestra.
- **Control manual total + confirmación obligatoria al borrar:** Cualquier entidad (gastos `pendiente` o `ejecutado`, consumos de tarjeta, tarjetas configuradas, saldos reales, configuración del período como saldo inicial/sueldo/presupuesto, maestro de fijos/servicios y suscripciones) **siempre se puede crear, editar y borrar manualmente**. Toda acción de borrado exige **confirmación explícita** previa.
- **PWA responsive:** Cómoda tanto en PC (cierre de mes, importación de tarjetas, análisis) como en celular (cargar gasto rápido, tildar pendientes).

### 4. Tabla Maestra de Gastos Fijos y Servicios
- Define reglas de recurrencia para generar `pendientes` al abrir el mes:
  - **Semanal** (`dia_semana`, ej. viernes): calcula todos los viernes del mes y genera una fila por ocurrencia (`"Psico 4/12"`, `"Psico 11/12"`, etc.).
  - **Mensual** (`dia_mes`, ej. día 10): genera 1 fila con esa fecha (o último día del mes si excede).
  - **Cantidad fija** (`cantidad_mensual`, ej. ×2): genera N filas en el mes sin fecha fija obligatoria.
- Los ítems marcados como `servicio` toman como monto estimado el último monto ejecutado del mes anterior (o el monto base de la plantilla si no hay historial).

### 5. Suscripciones (Solo Widget Informativo)
- Campos: `nombre`, `monto`, `moneda` (`ARS | USD`), `estado` (`activa | cancelada`), `frecuencia` (`mensual | anual`), `dia_renovacion`, `mes_renovacion` (para anuales).
- **Regla v2:** **NO generan filas en `Pendientes`** (para evitar doble conteo al importar la tarjeta de crédito).
- Se muestran como **panel informativo en el dashboard** indicando qué renueva este mes y por cuánto (`ARS` / `USD`).

### 6. Presupuesto Mensual, Cuartos Fijos y Dashboard
El dashboard se calcula en tiempo real (no es una tabla manual) usando timezone **`America/Argentina/Buenos_Aires`**:
- **División del mes en 4 cuartos fijos (regla v2):**
  - **Q1:** días 1–8
  - **Q2:** días 9–16
  - **Q3:** días 17–24
  - **Q4:** días 25–fin de mes
- **Indicadores (todos en ARS, excluyendo `tarjeta_usd`):**
  - `Saldo utilizable total` = `Saldo inicial` + `Sueldo` − `Ejecutados (ARS)` − `Pendientes (ARS)`.
  - `Cuartos restantes`: en el mes en curso, cantidad de cuartos desde el cuarto actual inclusive hasta Q4 (`1` a `4`, nunca `0`). En un mes futuro es `4`; en un mes pasado/cerrado es `1` (muestra el saldo final sin dividir).
  - `Saldo por cuarto restante` = `Saldo utilizable total` / `Cuartos restantes`.
  - **Comparativa de gasto en Variables por cuarto:** gasto real en `variable` agrupado en Q1–Q4 vs `presupuesto_semanal_objetivo` (editable por período, default `$200.000`).
- **Bloques del Dashboard (separación visual sobre la entidad `Gasto`):**
  1. **Variables** (`variable`, `ejecutado`)
  2. **Fijos impactados** (`fijo`, `ejecutado`)
  3. **Únicos** (`unico`, `ejecutado`)
  4. **Pendientes (no impactados)** (todo gasto ARS en estado `pendiente`)
  5. **Servicios** (`servicio`, `ejecutado`)
  6. **Tarjetas de terceros** (`tarjeta` cuya tarjeta tiene `es_tercero = true`, ej. `Visa Ary`, con desglose por tarjeta)
  7. **Tarjetas propias** (`tarjeta` con `es_tercero = false`, ej. `Visa Nacho` + `Amex Nacho`, con subtotal conjunto y desglose por tarjeta)
  8. **Gastos USD tarjeta** (`tarjeta_usd`, bloque informativo aparte en USD)

### 7. Flujo "Iniciar Nuevo Mes"
Al crear el período `YYYY-MM` siguiente (ejecutado de forma atómica en una transacción/batch de D1):
1. **Triage de `Pendientes` del mes anterior (regla v2):** si quedaron ítems `pendiente` sin ejecutar, se presenta una cola de revisión donde por cada ítem el usuario elige **Arrastrar** al nuevo mes o **Descartar/Borrar**.
2. **Arrastre de saldo:** el `Saldo real total` del cierre del mes anterior pasa como `Saldo inicial` del nuevo período (editable). Si el mes anterior no tiene saldos reales cargados, se muestra un aviso explícito en vez de arrastrar `$0` en silencio.
3. **Generación de Fijos y Servicios:** recorre `gastos_fijos_maestro` activos del usuario y crea las filas en estado `pendiente` para el nuevo mes.
4. **Suscripciones:** NO se agregan a pendientes; el widget del dashboard filtra automáticamente las que renuevan en el nuevo mes.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/domain/presupuesto.ts` | (pendiente) Cuartos Q1–Q4 (timezone Argentina), saldo utilizable, saldo teórico, bloques del dashboard y error de conciliación. |
| `src/domain/recurrencia.ts` | (pendiente) Generador de fijos y servicios al abrir mes. |
| `src/server/routes/gastos.ts` | (pendiente) Endpoints Hono para CRUD de gastos (incluyendo tarjetas), carga rápida y transición `pendiente → ejecutado`. |
| `src/server/routes/periodos.ts` | (pendiente) Endpoints Hono para "Iniciar nuevo mes" atómico, triage de pendientes y saldos reales. |

## Decisiones y shortcuts
- **v2 prevalece sobre v1:** Suscripciones solo como widget informativo (sin generar pendientes), cuartos fijos Q1–Q4 en vez de semanas calendario, triage de pendientes al cambiar de mes y `MP` como forma de pago por defecto.
- **Sin calendario de feriados:** Reprogramaciones o feriados (ej. Navidad) se resuelven con edición/eliminación en 1 clic sobre el pendiente generado.
- **Pateado a v2:** Importador de resúmenes bancarios `.xlsx`/`.csv` con `reglas_mapeo`, avance automático de cuotas (en v1 se confía en lo que trae el resumen del banco) y panel separado de cuentas en USD.
