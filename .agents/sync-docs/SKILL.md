---
name: sync-docs
description: >-
  Use this skill whenever adding a feature, changing domain/UI/API/DB behavior,
  promoting items from inbox/, or auditing specs/spec-*.md in GastAr, keeping
  specs and code bidirectionally aligned.
---

# GastAr Spec & Documentation Sync

Mantiene `specs/spec-*.md` consistente, estandarizado y sincronizado con el código de **GastAr**.

## Principio rector (código ↔ spec)

- En desarrollo normal, **`specs/spec-*.md` define cómo debe funcionar cada subsistema**.
- **Antes de implementar** una feature nueva sin código aún: crear su spec con `status: draft`. Para cambios sobre una spec ya `active`, mantenerla `active` y actualizarla junto con el código (usar `draft` solo si se diseña en un turno previo sin implementar).
- **Durante / al cerrar la implementación**: actualizar código y spec en conjunto; cuando quede implementado y probado, pasar `status: draft` → `active` y actualizar `updated:`.
- **Ante una divergencia inesperada** entre una spec `active` y el código actual: **no pisar la spec a ciegas**. Si el desvío proviene de un cambio intencional en el diff actual, actualizar la spec; si es un desvío no intencional o dudoso, reportarlo al usuario para decidir si se corrige el código o la spec.

## Estados y flujo (`status:`)

Flujo habitual: `inbox/` → `draft` → `active` → `deprecated` (y opcionalmente mover a `specs/archive/`). No existe estado `done`: una spec implementada permanece `active` porque es documentación viva.

| Estado | Significado | Cómo se edita / transiciona |
|---|---|---|
| `draft` | Diseño nuevo aún no implementado (o pendiente de completar). | Se crea antes de codear una feature nueva; al terminar código y tests pasa a `active`. |
| `active` | Implementado y vigente; fuente de verdad del subsistema. | Se edita junto con el código manteniendo `status: active` y actualizando `updated:`. |
| `deprecated` | Feature eliminada o reemplazada por otra spec. | Se marca al retirar la feature (y puede moverse a `specs/archive/` si ya no aporta referencia). |

## Estructura de documentación

- `specs/spec-<tema>.md`: specs vivos (`active`, `draft` o `deprecated`).
- `specs/archive/`: planes históricos o listas cerradas (no se editan ni se toman como fuente de verdad).
- `inbox/`: buzón libre de ideas crudas, notas y borradores (sin plantilla; se borran o archivan al promoverlos a una spec o descartarlos).

## Plantilla obligatoria (`specs/spec-<tema>.md`)

```markdown
---
status: active # draft | active | deprecated
updated: YYYY-MM-DD
code:
  - src/ruta/al/archivo.ts
  - tests/archivo.test.ts
---

# Spec: <Nombre>

## Resumen
Qué resuelve este subsistema en 2–4 líneas.

## Comportamiento
Reglas, flujos, contratos, constantes relevantes y límites que debe cumplir el subsistema.

## Archivos clave

| Archivo | Responsabilidad |
|---|---|
| `src/ruta/al/archivo.ts` | Responsabilidad concreta en una línea. |

## Decisiones y shortcuts
Por qué se eligió este diseño, qué queda fuera de alcance y cualquier `shortcut: ...` presente en el código.
```

Reglas de estilo:
- En specs `active`, no dejar secciones de "plan de implementación", checkboxes de tareas ya hechas ni referencias a archivos borrados.
- Todo path listado en `code:` y en `Archivos clave` debe existir en el repo (en `draft`, marcar explícitamente los archivos aún no creados como `(pendiente)` en la tabla y omitirlos de `code:` hasta que existan).
- Si se renombra o elimina una spec, actualizar cualquier referencia en `README.md` o `AGENTS.md`.

## Procedimiento

1. **Determinar el alcance**
   - Si el usuario pide documentar un cambio o feature nueva: identificar si pertenece a una `specs/spec-*.md` existente o requiere una nueva `specs/spec-<tema>.md` en `status: draft`.
   - Si se ejecuta tras cambios de código: revisar `git status` / `git diff --name-only` y buscar qué `specs/spec-*.md` listan esos archivos en `code:` (o cubren ese subsistema).
   - Si el usuario pide una auditoría completa: revisar todas las `specs/spec-*.md`.

2. **Contrastación bidireccional**
   - Leer las specs afectadas y los archivos reales en `code:`.
   - Verificar constantes, contratos, endpoints/acciones, esquema de DB, reglas de negocio, tests y comentarios `shortcut:`.
   - Clasificar cada diferencia:
     - **Cambio intencional del trabajo actual** → actualizar la spec.
     - **Pendiente de implementar** (`draft`) → mantener descrito en `Comportamiento` y listar claramente qué falta.
     - **Desvío inesperado en spec `active`** → reportar al usuario antes de sobreescribir.

3. **Actualizar y validar**
   - Editar solo las specs afectadas, actualizando `updated: YYYY-MM-DD`, `status:` y la lista `code:`.
   - Si el cambio salió de `inbox/`, borrar o limpiar ese ítem del inbox.
   - Si se modificó `code:` (o durante una auditoría completa), verificar que todos los paths en `code:` de todas las `specs/spec-*.md` existan en disco:
     ```powershell
     Get-ChildItem "specs\spec-*.md" | ForEach-Object {
       $inCode = $false
       foreach ($line in (Get-Content $_.FullName)) {
         if ($line -match '^code:') { $inCode = $true; continue }
         if ($inCode -and $line -match '^\s*-\s+(.+)$') {
           $p = $Matches[1].Trim()
           if (-not (Test-Path $p)) { Write-Output "MISSING in $($_.Name): $p" }
         } elseif ($inCode -and $line -notmatch '^\s') { $inCode = $false }
       }
     }
     ```
   - Verificar que no queden links rotos hacia `specs/` en el repo.

4. **Reportar resultado**
   - Listar specs actualizadas/creadas, estado (`active` vs `draft`), qué falta en cualquier spec `draft` y cualquier divergencia inesperada que requiera decisión del usuario.
