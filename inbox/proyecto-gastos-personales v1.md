---
modifiedDate: 2026-12-17T16:29:08-03:00
createdDate: 2026-12-17T16:17:51-03:00
---
# Especificación Técnica y Funcional: Mini Web App de Finanzas Personales

## 1. Contexto y Objetivo
El usuario actualmente lleva un sistema avanzado de finanzas personales en Excel (`Gastos.xlsx`) con una hoja por mes. Si bien el modelo mental funciona muy bien, Excel genera fricción al mezclar base de datos con interfaz gráfica (formatos rotos, bordes, anchos de columna) y requiere tareas manuales repetitivas al inicio de cada mes.

**Objetivo:** Construir una **mini web app** de usuario único (sin *overkill*), hosteada en la infraestructura propia del usuario, que preserve su modelo mental exacto, elimine las tareas repetitivas de apertura/cierre de mes y ofrezca una UI limpia y rápida.

---

## 2. Regla Sagrada del Modelo Mental: Patrimonio Consolidado
A diferencia de las apps comerciales de contabilidad de doble entrada (YNAB, Firefly III, Wallet, etc.), **NO se deben registrar transferencias internas entre cuentas propias** (ej. Santander → Mercado Pago → Personal Pay).

* Todo se modela como un **único patrimonio consolidado**.
* Solo se registran entradas y salidas reales de ese patrimonio.
* **Conciliación manual de saldos:** En la vista de control existen inputs simples para los saldos reales actuales de cada billetera/banco (`Santander`, `Mercado Pago`, `Personal Pay`, `Efectivo`, etc.). La app calcula automáticamente:

$$\text{Error de cálculo}=\text{Suma de Saldos Reales}-\text{Saldo Teórico según movimientos}
$$

Esto permite detectar gastos olvidados o duplicados sin trackear movimientos internos.

---

## 3. Estructura de Datos y Bloques
En lugar de duplicar hojas por mes, se usa una **única base de datos** donde los movimientos se filtran por período (`YYYY-MM`).

### 3.1 Categorización de bloques (tablas)
1. **Variables:** Gastos del día a día (SUBE, cafés, súper, salidas). Soporta **montos negativos** para compensar ingresos menores: rendimientos diarios de MP/PP, reintegros y ajustes de cuentas con terceros.
2. **Fijos:** Gastos recurrentes ya pagados en el mes (Psicólogo, Vanina, Lavadero, Calistenia, cuotas de viaje).
3. **Únicos:** Movimientos puntuales o grandes (compra de USD, reintegros grandes, ajustes grandes).
4. **Pendientes:** Compromisos que aún no salieron o plata reservada (`Ahorro 1/2/3`, `Reserva Tarjeta`, sesiones restantes de psicólogo/lavadero) para descontarlos del **Saldo utilizable total**.
5. **Servicios:** Edesur, expensas y otros servicios del mes.
6. **Tarjetas de crédito separadas:**
   * `Tarjeta Crédito Ary` (terceros/papá, para liquidar aparte).
   * `Gastos USD Tarjeta Crédito` (ej. Steam, Google Pro).
   * `Tarjetas Crédito Ignacio` (con manejo de cuotas tipo `1/3`, `2/3`, `1/6`).

### 3.2 Entidades Maestras (Configuración)
* **Gastos Fijos Maestro:** Nombre, monto estimado, cantidad mensual (ej. Psicólogo ×4, Lavadero ×4, Vanina ×2), categoría.
* **Suscripciones:** Nombre, monto, moneda (`ARS`/`USD`), estado (`Activo`/`Cancelado`), fecha/frecuencia de próximo pago.
* **Reglas de Mapeo (Importador de Tarjeta):** Tabla editable de reglas (`contains` / regex / fuzzy) para normalizar descripciones del banco (ej. `UBER *TRIP`, `UBER EATS`, `U.B.E.R.` → Descripción: `"Uber"`, Categoría: `"Transporte"`, flag opcional `es_ary: true/false`).

### 3.3 Panel de Control (Dashboard del Mes)
* `Sueldo` vs. totales desglosados por bloque (`variables`, `fijos`, `únicos`, `servicios`, `crédito Ignacio`, `crédito Ary`, `crédito USD`).
* `Saldo inicial` (arrastrado del cierre real del mes anterior).
* `Saldo utilizable total` = Saldo disponible - `Pendientes`.
* `Saldo por semana` = `Saldo utilizable total` / `Semanas restantes`.
* **Gasto Semanal:** Comparativa entre presupuesto semanal esperado (ej. $200.000) vs. gasto real en `Variables` agrupado por semana del mes.

---

## 4. Puntos de Dolor Principales a Resolver (MVP)

### Dolor #1: Apertura / Cierre de Mes (Botón "Iniciar nuevo mes")
Reemplaza el proceso manual de copiar hoja, borrar celdas y revisar todo a mano. Al ejecutar **"Iniciar nuevo mes"**, la app debe:
1. Crear el nuevo período (`YYYY-MM`).
2. Arrastrar el `Saldo real total` del cierre del mes anterior como `Saldo inicial`.
3. Leer el maestro de **Gastos Fijos** (`Precio × Cantidad`) y generar automáticamente las filas correspondientes en **Pendientes**.
4. Leer **Suscripciones** activas, evaluar cuáles vencen en el nuevo mes y agregarlas a **Pendientes**.
5. Avanzar automáticamente las cuotas de tarjeta vigentes (`1/3` → `2/3`) y omitir las finalizadas (`3/3` → no se copia).

### Dolor #2: Importador de Tarjeta de Crédito (Excel/CSV del banco)
1. Permite subir el archivo `.xlsx` o `.csv` exportado por el banco.
2. Aplica la tabla de **Reglas de Mapeo** (coincidencia exacta, substring o *fuzzy matching*) para limpiar y unificar nombres de comercios y asignar categoría.
3. Si aparecen comercios nuevos sin regla, los muestra en una cola de revisión para que el usuario los clasifique **una sola vez** y guarde la regla para futuros meses.
4. Permite marcar con un toggle qué consumos corresponden a `Ary` o a `Gastos USD` para separarlos en sus respectivos bloques.

### Dolor #3: Carga rápida del día a día
* Formulario ágil y optimizado (idealmente responsive para celular) que evite completar 5 campos obligatorios para gastos simples como `SUBE` o un `Rendimiento MP/PP` (valores por defecto inteligentes: fecha de hoy, categoría preasignada al elegir descripción rápida o presets).

---

## 5. Arquitectura y Seguridad (Privacidad en tu Infraestructura)
La app **no guarda credenciales bancarias ni tokens**, solo registros financieros personales. Aun así, al hostearla en infraestructura propia conviene mantenerla completamente invisible/inaccesible para terceros sin complicarse con un sistema complejo de usuarios:

### Opción A (Recomendada - Zero Trust / Invisible a internet)
* **Tailscale (VPN mesh privada):** No se abre ningún puerto en el router ni se expone un dominio público. Instalás Tailscale en tu servidor y en tu PC/celular. La app solo es accesible dentro de tu red privada (`http://gastos.tu-tailnet.ts.net`).
  * *Ventaja:* Ataque desde internet literalmente imposible (no responde a nadie fuera de tus dispositivos).

### Opción B (Acceso público con barrera fuerte)
* **Cloudflare Tunnel + Cloudflare Access (Zero Trust):** Si querés acceder desde un navegador cualquiera sin prender VPN, exponés la app vía `cloudflared` (sin abrir puertos) y activás una política de **Cloudflare Access** que pida un código OTP por email (solo a tu casilla) o Passkey antes siquiera de llegar a tu servidor.
  * *Ventaja:* Ni siquiera el HTML de tu app carga si no pasaste la autenticación en el borde de Cloudflare.

### Opción C (Reverse Proxy clásico)
* **Nginx / Caddy / Traefik con Basic Auth + HTTPS (o Authelia):** Rápido de configurar, pero siempre es menos seguro que Tailscale o Cloudflare Access porque el endpoint sí está visible en internet.

---

## 6. Stack Sugerido (Orientativo para la CLI)
Mantenerlo simple y fácil de mantener para un solo usuario:
* **Base de datos:** SQLite (un único archivo `.db` fácil de hacer backup diario).
* **Backend / Frontend:** Un stack monolítico liviano (ej. Next.js / SvelteKit / FastAPI + React o Vite + Node/Bun) servido en un contenedor Docker.
* **Extras opcionales:** Exportación a `.xlsx` o `.json` como backup puntual.