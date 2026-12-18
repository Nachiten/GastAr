# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user:** Personal finance power user in Argentina managing their own consolidated ARS finances across two distinct modes: quick daily capture on mobile (one-handed, in seconds) and fast, keyboard-driven reconciliation, batch entry, and month-end close on desktop.
- **Secondary users:** 1–2 invited members of a close circle, each with fully isolated data via a private Cloudflare Access email allowlist.

## Product Purpose

GastAr is a mobile-first personal finance PWA in Argentine Pesos (ARS) that completely replaces a personal Excel spreadsheet. It keeps a user's finances reconciled against real bank/wallet balances in real time without tracking internal transfers between own accounts.

Success means:
- Logging daily expenses in seconds on mobile and marking pending items paid in 1 tap.
- Knowing at any moment how much usable ARS remains per fixed quarter (Q1–Q4).
- Closing and opening months on desktop with exact real-vs-theoretical balance reconciliation and clear accounting for third-party credit cards.
- Retiring the legacy Excel spreadsheet (bootstrapping the live database from December of the current year once scope is locked and manual + automated testing is verified; historical Excel ingestion is deferred to v2/v3).

## Positioning

Unlike generic expense trackers that force double-entry internal transfers or rely on fragile bank scraping, GastAr models **consolidated ARS net worth** directly: internal transfers between own accounts are never recorded, yields/refunds/USD sales are negative entries, the month is budgeted in four fixed quarters (Q1–Q4), real vs. theoretical balances are reconciled inline, and third-party credit card spending is separated cleanly for settlement.

## Operating Context

- **Mobile (daily):** Installed PWA (`375px` viewport) used on the go to log variable expenses, check remaining quarterly budget, and check off pending fixed bills/services in one tap.
- **Desktop (periodic / month-end):** Fast keyboard-and-mouse workflow for continuous expense entry (keyboard shortcut `N`, Tab/arrow navigation, `Cargar otro`), credit card statement settlement, manual balance reconciliation against real accounts (e.g., Efectivo, Santander, MP, PP), and running the atomic 2-step "Iniciar Nuevo Mes" wizard.
- **Timezone & locale:** `es-AR`, ARS currency, business dates and quarter boundaries calculated strictly in `America/Argentina/Buenos_Aires`.

## Capabilities and Constraints

- **Confirmed core model:**
  - Consolidated ARS net worth (no internal transfers; negative amounts for yields, refunds, USD sales).
  - Unified `Gasto` entity (`fijo`, `servicio`, `unico`, `variable`, `tarjeta`, `tarjeta_usd`) with `pendiente → ejecutado` lifecycle and integer centavos storage (capped at 11 integer digits).
  - USD credit card expenses (`tarjeta_usd`) are strictly informational in v1 and excluded from all ARS totals and reconciliation.
  - Four fixed quarters per month: Q1 (days 1–8), Q2 (days 9–16), Q3 (days 17–24), Q4 (days 25–end).
  - Real-vs-theoretical balance reconciliation (`Saldo Teórico = Saldo inicial + Sueldo − Σ Ejecutados ARS`; `Error de cálculo = Σ Saldos Reales − Saldo Teórico`).
  - Recurring master rules (`semanal`, `mensual`, `cantidad_fija`) for fixed expenses and estimated services, plus idempotent manual generation of missing pendings.
  - Subscriptions as an informational-only dashboard widget (never generating pendings, avoiding double-counting with credit cards).
  - Own vs. third-party credit cards (with soft-delete when historical expenses exist) and batch card payment.
  - Customizable quick-add templates and full `.json`/`.csv` export.
  - Atomic 2-step new-month wizard (balance carryover, pending triage, inline master rule adjustments).
  - Full manual control: every entity can be created, edited, and deleted manually, with explicit confirmation required before any deletion.
- **Technical & operational constraints:**
  - $0/month infrastructure on a single Cloudflare Worker + Cloudflare D1 + Cloudflare Access allowlist (multi-user isolated by `user_email`).
  - No automatic bank connections, no complex offline bidirectional sync, no statement `.csv`/`.xlsx` importer, no automatic installment advancement, and no separate USD accounts panel in v1 (deferred to v2/v3).
- **Open / pending decisions:**
  - Initial production DB seed from December Excel data (pending scope lock and manual + automated verification before real deploy).

## Brand Commitments

- **Name:** GastAr.
- **Language & voice:** Argentine Spanish (`es-AR`), direct, practical, and free of corporate filler.
- **Existing assets:** `public/icons/icon-192.svg`, `public/icons/icon-512.svg`, `public/manifest.json`.

## Evidence on Hand

- Domain specification: `specs/spec-dominio.md`
- Architecture specification: `specs/spec-arquitectura.md`
- UI/UX audit and fix checklist: `specs/spec-auditoria-ui-ux-fixes.md`
- Desktop and mobile UI screenshots: `docs/audit-01-*.png` through `docs/audit-16-*.png`
- Automated test suite: `tests/domain/`, `tests/server/`, `tests/e2e/excel-paridad.test.ts`
- **Not on hand (do not fabricate):** Public marketing copy, external user testimonials, or production telemetry.

## Product Principles

1. **Consolidated truth over accounting theater:** Track real money entering or leaving ARS net worth; never burden the user with internal transfers.
2. **Speed on both devices:** Sub-second mobile capture and 1-tap pending check-offs; full keyboard-driven speed (Tab, arrows, shortcuts) on desktop without mouse friction.
3. **Total manual control with safety:** The user can always override, edit, or delete any number or rule, protected by explicit confirmation on destructive actions.
4. **Honest reconciliation:** Always surface the exact gap between real account balances and theoretical balance, and keep informational USD/subscription data cleanly separated from ARS calculations.
5. **Zero-cost, private durability:** Run reliably at $0/month behind private allowlist auth with clean data export at any time.

## Accessibility & Inclusion

- **Keyboard-first desktop operability:** Fast, predictable keyboard navigation across forms, modals, lists, and actions (Tab, arrow keys, `N` for quick add, Escape to dismiss) alongside mouse support.
- **Form and control semantics:** Proper `id`/`htmlFor` label associations and `aria-label` on icon-only controls (tracked in `specs/spec-auditoria-ui-ux-fixes.md`).
- **Mobile ergonomics:** Clean, non-overlapping layouts and tap targets down to `375px` viewport width.
