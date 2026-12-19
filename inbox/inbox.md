# Dump de ideas
Se borran las ideas de aca a penas se implementa el item listado, o se crea una spec sobre él.
---
1. Cerrar un mes inhabilita todo edit y creacion de nuevo gasto (en front). El boton nuevo gasto re reemplaza por el boton reabrir mes, el cual pide confirmacion. Esto para "sellar en piedra" un mes pasado, pero facilmente se puede volver a abrir si quedó algun error q corregir.
2. Boton eliminar todos los pendientes, que haga como gihub, y te pida escribir "borro X pendientes" (numero de pendientes) para asegurar no borrar por accidente.
3. Cuestionemos la UI de los bloques del periodo. Primero q esten todos abiertosr por default. Segundo quiza una tabla con mas columnas? No se probemos algun diseño alternativo, no me gusta mucho asi.
4. Si hago un click dentro de una card, arrastro hacia afuera (para seleccionar texto por ej) y dsp suelto, se cierra la card, super mega molesto
5. Vamos a utilizar https://www.npmjs.com/package/@gutenye/ocr-browser para subir comprobantes de transferencia (un gasto o ingreso), y tambien una foto de todo el historial de MP o banco, para cargar en batch. Esto seguramente requiera validacion manual de lo cargado, e ir creando un mapping de a poco de que es cada cosa, si detecta mapping -> Pasa (o permite editar pero lo muestra como match), y el resto te pide q lo mapees a mano y lo recuerda.
