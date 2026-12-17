---
status: draft
updated: 2026-12-17
code: []
---

# Spec: Dominio y Reglas de Negocio (GastAr)

## Resumen
Especificación funcional unificada de **GastAr** (merge de v1 y v2, prevaleciendo v2 en las resoluciones). Modela las finanzas personales bajo el principio de **patrimonio consolidado**, ciclo de vida `pendiente → ejecutado`, presupuesto por cuartos fijos, importación de tarjetas con reglas y apertura asistida de mes.

## Comportamiento

### 1. Principio Rector: Patrimonio Consolidado
- **No se registran transferencias internas** entre cuentas propias (ej. Santander → MP → PP).
- Solo se registran entradas y salidas reales del patrimonio. Los rendimientos diarios (MP/PP), reintegros y ajustes a favor se cargan como gastos con **monto negativo**.
- **Conciliación manual de saldos:** El usuario ingresa el saldo real actual de cada cuenta (`Santander`, `MP`, `PP`, `Efectivo`, etc.) y el sistema calcula en tiempo real:
  - `Saldo Teórico` = `Saldo inicial` + `Sueldo` − `Σ Gastos ejecutados` (sin contar tarjetas pendientes de pago si aún no salieron del saldo, ver regla de tarjetas).
  - `Error de cálculo` = `Σ Saldos Reales` − `Saldo Teórico`.

### 2. Entidad Unificada: `Gasto`
Todo movimiento vive en la misma tabla filtrado por `periodo` (`YYYY-MM`):
- `precio_centavos`: entero (negativo para rendimientos/reintegros).
- `dia`: fecha exacta de ejecución o estimada (`YYYY-MM-DD`).
- `descripcion`: texto libre o generado (ej. `"Psico 4/12"`, `"Café"`, `"SUBE"`).
- `categoria`: autocompletable según historial/reglas de `descripcion`.
- `forma_pago`: default **`MP`** al crear cualquier gasto o pendiente; editable en cualquier momento (`MP`, `PP`, `Santander`, `Efectivo`, etc.).
- `tipo`: `fijo | unico | variable | servicio | tarjeta_ignacio | tarjeta_ary | tarjeta_usd`.
- `estado`: `pendiente | ejecutado`.
- `es_estimado`: `true` en servicios o montos provisorios sujetos a ajuste al pagar.
- `cuota_actual` / `cuota_total`: opcional para consumos en cuotas de tarjeta (ej. `1/3`).
- `regla_origen_id`: referencia opcional a la plantilla fija o servicio que lo generó.

#### Flujo por tipo
1. **Fijo:** Nace `pendiente` al abrir el mes desde la Tabla Maestra. Al pagarlo pasa a `ejecutado` (permitiendo ajustar monto/fecha/forma de pago en 1 toque).
2. **Servicio:** Igual que Fijo, pero nace con `es_estimado = true` usando el monto real del mes anterior como referencia. Al pagar la factura real, se edita el monto y pasa a `ejecutado` (`es_estimado = false`).
3. **Único:** Movimiento eventual o grande (regalos, compra USD, ajustes grandes). Se carga directo como `ejecutado` (o `pendiente` si se quiere reservar).
4. **Variable:** Día a día (cafés, SUBE, súper, salidas, rendimientos diarios negativos).
5. **Tarjetas (`tarjeta_ignacio`, `tarjeta_ary`, `tarjeta_usd`):** Bloques separados para liquidar `Ary` aparte, aislar consumos en `USD` y seguir cuotas de `Ignacio`.

### 3. Acciones Rápidas y UX Mobile-First
- **Carga rápida del día a día:** Valores por defecto inteligentes (fecha de hoy, `forma_pago = 'MP'`, tipo `variable`, sugerencia de categoría por historial/presets para `SUBE`, `Café`, `Rendimiento MP/PP`).
- **Acciones de 1 clic en `Pendientes`:**
  - **Marcar como pagado** (`pendiente → ejecutado`, con confirmación rápida de monto/forma de pago).
  - **Editar** fecha o monto (ej. reprogramar `Psico 25/12` por Navidad).
  - **Cancelar / Eliminar** (con confirmación) sin modificar la plantilla maestra.
- **Control manual total + confirmación obligatoria al borrar:** Cualquier entidad (gastos `pendiente` o `ejecutado`, consumos de tarjeta importados, saldos reales, configuración del período como saldo inicial/sueldo/presupuesto, maestro de fijos/servicios, suscripciones y reglas de mapeo) **siempre se puede crear, editar y borrar manualmente**. Toda acción de borrado exige **confirmación explícita** previa.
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

### 6. Presupuesto Mensual y Cuartos Fijos
El dashboard se calcula en tiempo real (no es una tabla manual):
- **División del mes en 4 cuartos fijos (regla v2):**
  - **Q1:** días 1–8
  - **Q2:** días 9–16
  - **Q3:** días 17–24
  - **Q4:** días 25–fin de mes
- **Indicadores:**
  - `Saldo utilizable total` = `Saldo inicial` + `Sueldo` − `Ejecutados` − `Pendientes`.
  - `Cuartos restantes` = cantidad de cuartos desde el cuarto actual inclusive hasta Q4 (`1` a `4`, nunca `0`).
  - `Saldo por cuarto restante` = `Saldo utilizable total` / `Cuartos restantes`.
  - **Comparativa de gasto en Variables por cuarto:** gasto real en `variable` agrupado en Q1–Q4 vs `presupuesto_semanal_objetivo` (editable por período, default `$200.000`).
  - Desglose de `Sueldo` vs totales por bloque (`variable`, `fijo`, `unico`, `servicio`, `tarjeta_ignacio`, `tarjeta_ary`, `tarjeta_usd`).

### 7. Flujo "Iniciar Nuevo Mes"
Al crear el período `YYYY-MM` siguiente:
1. **Triage de `Pendientes` del mes anterior (regla v2):** si quedaron ítems `pendiente` sin ejecutar, se presenta una cola de revisión donde por cada ítem el usuario elige **Arrastrar** al nuevo mes o **Descartar/Borrar**.
2. **Arrastre de saldo:** el `Saldo real total` del cierre del mes anterior pasa como `Saldo inicial` del nuevo período (editable si hace falta).
3. **Generación de Fijos y Servicios:** recorre `gastos_fijos_maestro` activos y crea las filas en estado `pendiente` para el nuevo mes.
4. **Avance de cuotas de tarjeta:** toma los consumos de tarjeta con `cuota_actual < cuota_total` del mes anterior y los copia al nuevo mes incrementando `cuota_actual + 1` (ej. `1/3 → 2/3`). Los que estaban en `N/N` no se copian.
5. **Suscripciones:** NO se agregan a pendientes; el widget del dashboard filtra automáticamente las que renuevan en el nuevo mes.

### 8. Importador de Tarjeta de Crédito (`.xlsx` / `.csv`)
1. El usuario sube el resumen `.xlsx` o `.csv` exportado por el banco.
2. El motor de `reglas_mapeo` clasifica cada fila en orden de prioridad: **exacta** → **substring** → **fuzzy**, asignando `descripcion_limpia`, `categoria` y flags (`es_ary`, `es_usd`).
3. Los consumos sin regla aparecen en una **cola de revisión**: el usuario los clasifica una vez, puede togglear `Ary` o `USD`, y opcionalmente guarda la regla para meses futuros.
4. Al confirmar, se insertan en el período correspondiente bajo `tarjeta_ignacio`, `tarjeta_ary` o `tarjeta_usd`.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/domain/presupuesto.ts` | (pendiente) Cuartos Q1–Q4, saldo utilizable, saldo teórico y error de conciliación. |
| `src/domain/recurrencia.ts` | (pendiente) Generador de fijos/servicios y avance de cuotas al abrir mes. |
| `src/domain/importador.ts` | (pendiente) Motor de reglas exacta/substring/fuzzy para resúmenes de tarjeta. |
| `src/server/routes/gastos.ts` | (pendiente) Endpoints Hono para CRUD de gastos, carga rápida y transición `pendiente → ejecutado`. |
| `src/server/routes/periodos.ts` | (pendiente) Endpoints Hono para "Iniciar nuevo mes", triage de pendientes y saldos reales. |
| `src/server/routes/tarjetas.ts` | (pendiente) Endpoints Hono para confirmación de importación y guardado de reglas de mapeo. |

## Decisiones y shortcuts
- **v2 prevalece sobre v1:** Suscripciones solo como widget informativo (sin generar pendientes), cuartos fijos Q1–Q4 en vez de semanas calendario, triage de pendientes al cambiar de mes y `MP` como forma de pago por defecto.
- **Sin calendario de feriados:** Reprogramaciones o feriados (ej. Navidad) se resuelven con edición/eliminación en 1 clic sobre el pendiente generado.
- **Pendiente de afinar al implementar tarjetas:** Definir en detalle si el total del resumen de tarjeta (`tarjeta_ignacio`) entra en `Ejecutados` al momento de importarlo o cuando se paga la tarjeta (para que el `Error de cálculo` de conciliación de saldos cierre exacto).
