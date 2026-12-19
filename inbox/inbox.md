# Dump de ideas
Se borran las ideas de aca a penas se implementa el item listado, o se crea una spec sobre él.
---
1. Vamos a utilizar https://www.npmjs.com/package/@gutenye/ocr-browser para subir comprobantes de transferencia (un gasto o ingreso), y tambien una foto de todo el historial de MP o banco, para cargar en batch. Esto seguramente requiera validacion manual de lo cargado, e ir creando un mapping de a poco de que es cada cosa, si detecta mapping -> Pasa (o permite editar pero lo muestra como match), y el resto te pide q lo mapees a mano y lo recuerda.
2. Copy KPI: cambiar "Disponible por Q restante" por "Disponible por los {N}Q restantes" / "Disponible por el 1Q restante" (disponible de hoy a fin de mes, incluyendo siempre el Q actual en adelante).
3. Feature grande — Saldos en USD: sumar una "bolsa mergeada" en USD con conciliación de saldos incluida.
4. Refactor grande — Bloques del período y navegación: quitar los bloques del período del Dashboard (que queda igual, solo lectura como panel de control de resultados) y moverlos a una nueva tab superior ("Gastos" o "Movimientos"); ahí mostrar hasta 2-3 tablas de Q en horizontal en PC con selector arriba para mostrar/ocultar y comparar side-by-side (definir diseño mobile con `impeccable`).
