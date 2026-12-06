# Home Dashboard Correction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Home a financial dashboard and restore Ledger as the clear operational page.

**Architecture:** Keep Svelte and existing API contracts. Extract a lightweight Home dashboard that consumes existing summary and transaction data; leave Ledger’s editable workflow intact and improve only its navigation and header controls.

**Tech Stack:** Svelte, existing API client, existing tests, native SVG, Svelte transitions.

**Spec:** `docs/superpowers/specs/2026-12-06-home-dashboard-correction-design.md`

## Global Constraints

- Preserve financial behavior, routes, review confirmation, and live-write protection.
- Use Arc UI only as an MIT visual/accessibility reference; add no React, Tailwind, shadcn, or Motion dependency.
- Do not import or copy Componentry, Skecher UI, Space UI, or OpenDesign code.
- Respect reduced motion and retain keyboard/mobile access.
- Inspect realistic desktop/mobile fixtures and obtain independent UI review before deploy.

## Review Focus

- Review banner opens the existing review workspace and transfers focus correctly. Task 1.
- Chart drill-down preserves the existing Ledger filters in the URL. Task 1.
- Home recent rows expose no accidental editing or live-write controls. Task 1.
- Ledger amount visibility and refresh controls remain keyboard-accessible and truthful. Task 2.
- Mobile navigation exposes Ledger and no controls clip at narrow widths. Task 2.

---

### Task 1: Build the Home Dashboard

**Files:**
- Create: `frontend/src/routes/Home.svelte`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/lib/routes.js`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-api.test.mjs`, `test/ledger-routes.test.mjs`

**Interfaces:**
- Consumes summary, review-page, recent transaction, and route-navigation data from `App.svelte`.
- Produces a non-editable Home dashboard with review action, metrics, existing chart data, and recent transaction links.

- [ ] Write failing tests for the review banner, dashboard chart drill-down, recent transactions, and focus handoff.
- [ ] Implement `Home.svelte` with the exact source-backed layout in the spec.
- [ ] Verify realistic desktop/mobile fixture, 320px, 200% zoom, keyboard paths, charts, drill-down, and reduced motion.
- [ ] Commit with `feat: make home a financial dashboard`.

### Task 2: Restore Ledger Navigation and Toolbar Clarity

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/routes/Ledger.svelte`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-visual-refresh.test.mjs`, `test/frontend-api.test.mjs`

**Interfaces:**
- Produces Ledger desktop/mobile navigation link, right-aligned amount visibility toggle, and labelled refresh control while retaining all existing ledger actions.

- [ ] Write failing tests for navigation, accessible amount control, Refresh label, and narrow toolbar wrapping.
- [ ] Implement native eye/eye-off SVG semantics and labelled Refresh behavior.
- [ ] Verify keyboard toggling, desktop/mobile fixture, 320px, and reduced motion.
- [ ] Commit with `fix: clarify ledger navigation and toolbar`.

### Task 3: Review and Deploy

**Files:**
- Modify: affected tests only.

- [ ] Run the full suite, production build, detector, and required fixture captures.
- [ ] Have an independent reviewer operate Home and Ledger keyboard paths.
- [ ] Deploy only after review passes; verify the deployed revision and service health.
- [ ] Commit any verification-driven fixes with a focused message.

## Self-Review

The plan implements every design requirement: Home hierarchy, review action, metrics, charts, recent rows, Ledger navigation, toolbar semantics, motion, responsive behavior, independent review, and deployment verification.
