# Svelte Frontend Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor Borton into a dense Svelte ledger and focused review inbox without changing financial behavior.

**Architecture:** Preserve the Node API and URLs while splitting `App.svelte` into route-level Svelte components backed by shared API, routing, and design-system modules. Reuse free React catalog patterns only as references; implement motion with Svelte-native transitions and reduced-motion support.

**Tech Stack:** Svelte, Vite, Node test runner, existing API routes, Svelte transitions.

**Spec:** `docs/superpowers/specs/2026-12-06-react-frontend-refactor-design.md`

## Global Constraints

- Preserve every existing route and API payload.
- Preserve explicit financial confirmation and live-write behavior.
- Keep Svelte; do not add React solely for component catalogs.
- Verify licenses and compatibility before adapting catalog patterns.
- Use motion only for orientation and respect reduced motion.
- Every UI task uses realistic fixture data, self-inspection, and an independent visual reviewer.

## Review Focus

- Deep links to transactions and accounts still open the right focused screen. Task 2.
- Queue selection and confirmation never lose an unsaved review decision. Task 3.
- Mobile exposes every desktop create and review path. Task 4.
- Ledger edits, splits, groups, and review-later retain existing behavior after consolidation. Task 5.
- Motion never hides state or runs when reduced motion is requested. Task 1.

---

### Task 1: Shared Svelte System

**Files:**
- Create: `frontend/src/lib/design/tokens.css`
- Create: `frontend/src/lib/components/AppShell.svelte`
- Create: `frontend/src/lib/components/SectionSurface.svelte`
- Modify: `frontend/src/main.js`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-visual-refresh.test.mjs`

**Interfaces:**
- Produces the desktop/mobile shell, compact navigation, pinned account footer, spacing tokens, and reduced-motion-safe transition helpers.

- [ ] Write failing shell/token tests and fixture captures.
- [ ] Implement the shell and section surfaces in Svelte.
- [ ] Verify desktop, mobile, 200% zoom, keyboard navigation, and reduced motion.
- [ ] Commit with `refactor: establish Svelte design system`.

### Task 2: Route and Data Boundaries

**Files:**
- Create: `frontend/src/lib/routes.js`
- Create: `frontend/src/lib/api-client.js`
- Create: `frontend/src/routes/*`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/lib/router.js`
- Test: `test/frontend-api.test.mjs`

**Interfaces:**
- Produces route components while preserving `/home`, `/summary`, `/categories`, `/accounts/:id`, `/transactions/:id`, `/reviews`, `/connections`, `/add`, and `/check`.

- [ ] Write route/deep-link regression tests.
- [ ] Extract route state and API loading from the monolithic component.
- [ ] Verify browser navigation, deep links, and loading/error states.
- [ ] Commit with `refactor: split Svelte route surfaces`.

### Task 3: Review Inbox

**Files:**
- Create: `frontend/src/routes/Inbox.svelte`
- Create: `frontend/src/components/reviews/ReviewQueue.svelte`
- Create: `frontend/src/components/reviews/ReviewPanel.svelte`
- Create: `frontend/src/components/reviews/ReviewDecisionForm.svelte`
- Test: `test/review-page-stability.test.mjs`, `test/frontend-api.test.mjs`

**Interfaces:**
- Produces desktop master-detail open-review inbox and mobile queue/detail flow using the existing paged review API and confirmation endpoints.

- [ ] Write failing selection, proposal, confirmation, and queued-page tests.
- [ ] Implement one active panel with compact queue rows and Svelte-native panel transitions.
- [ ] Verify ten-row fixture, candidate decisions, keyboard flow, mobile back path, and reduced motion.
- [ ] Commit with `feat: build focused review inbox`.

### Task 4: Dense Ledger and Financial Views

**Files:**
- Create: `frontend/src/routes/Ledger.svelte`
- Create: `frontend/src/components/ledger/TransactionTable.svelte`
- Create: `frontend/src/routes/Summary.svelte`
- Create: `frontend/src/routes/Accounts.svelte`
- Create: `frontend/src/routes/CategoryPlan.svelte`
- Create: `frontend/src/routes/Shared.svelte`
- Test: affected frontend route and ledger tests

**Interfaces:**
- Produces one reusable dense transaction table for Ledger, Summary drill-down, account detail, editing, splitting, grouping, and review-later.

- [ ] Write failing tests for shared table actions and filtered deep links.
- [ ] Move ledger behavior from Home and Summary into the reusable table.
- [ ] Verify desktop/mobile row context, filtering, edits, splits, groups, and review-later.
- [ ] Commit with `feat: consolidate dense ledger views`.

### Task 5: Supporting Workflows and Overlays

**Files:**
- Create: `frontend/src/routes/Reviews.svelte`
- Create: `frontend/src/routes/Connections.svelte`
- Create: `frontend/src/routes/Add.svelte`
- Create: `frontend/src/routes/Check.svelte`
- Create: `frontend/src/components/ChatDrawer.svelte`
- Create: `frontend/src/components/ReceiptPreview.svelte`
- Test: affected frontend, auth, and web-server tests

**Interfaces:**
- Produces preserved review history, bank mapping, receipt capture, creation, chat, and preview workflows in the new shell.

- [ ] Write failing behavior tests for each extracted workflow.
- [ ] Extract components and remove duplicate overlay logic.
- [ ] Verify keyboard focus, dialogs, uploads, and error states.
- [ ] Commit with `refactor: migrate supporting frontend workflows`.

### Task 6: Cutover and Visual Acceptance

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Modify: relevant tests and docs
- Delete: obsolete extracted markup and CSS only after every caller migrates.

- [ ] Remove the monolithic route markup and legacy CSS overrides.
- [ ] Run fixtures for every route, desktop/mobile captures, self-inspection, and independent visual review.
- [ ] Run `npm test`, `npm run build`, and the design detector.
- [ ] Commit with `refactor: complete Svelte frontend cutover`.

## Self-Review

The plan covers the shared system, all routes, review inbox, ledger behavior, supporting workflows, cutover, behavior preservation, visual fixtures, and accessibility. Svelte remains the runtime; external catalogs provide references rather than framework dependencies.
