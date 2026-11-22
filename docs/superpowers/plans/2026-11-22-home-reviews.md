# Home Reviews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Home the daily transaction and review surface while retaining imported Plaid transactions as marked work until the owner edits them.

**Architecture:** Keep the persisted review inbox as the marker source. An Import separately decision creates the Actual transaction and changes its review to `needs_categorization` instead of completing it. A successful transaction edit resolves only that linked review; the web client joins open reviews to Home transactions and renders the review actions above the ordinary ledger.

**Tech Stack:** Node.js ESM, Svelte 5, existing Actual client, persisted JSON review inbox, node:test.

**Spec:** `docs/superpowers/specs/2026-11-22-home-reviews-design.md`

## Global Constraints

- Actual remains the source of truth for transactions.
- No automatic categorization or automatic review resolution.
- No new dependency or storage system.
- Reviews retains completed history and receipt intake.
- Use calm, Operate-mode UI: semantic text and adjacent explicit actions; no decorative badges or nested cards.

## Review Focus

- Import separately: a created Actual transaction must stay marked until a successful edit, even after reload; test in Tasks 1–2.
- Failed Actual edit: the review marker must survive; test in Task 2.
- Merge/ignore/receipt/manual decisions: existing completion behavior must not regress; test in Task 1.
- A marker must link only to the matching transaction ID; test in Task 3.
- Home empty/loading/error states must preserve usable ledger and review controls; test in Task 3.

---

### Task 1: Persist categorization-needed reviews

**Files:**
- Modify: `review-inbox.mjs`, `review-service.mjs`
- Test: `test/review-inbox.test.mjs`, `test/review-service.test.mjs`

**Interfaces:**
- Produces: `inbox.resolve(id, decision, status?)` capable of persisting `needs_categorization`; `reviews.resolve({ id, resolution })` returns that state after an Import separately decision.
- Consumes: `actual.applyReview(review)` returning `{ status: 'complete', transactionId }`.

- [ ] **Step 1: Write failing inbox and service tests**

Assert Import separately records `status: 'needs_categorization'`, its resolution has the created `transactionId`, it remains in the open list after reload, and merge/ignore still become completed.

- [ ] **Step 2: Run focused tests to verify they fail**

Run: `node --test test/review-inbox.test.mjs test/review-service.test.mjs`
Expected: FAIL because Import separately completes the review.

- [ ] **Step 3: Implement the minimal persisted transition**

Extend `createReviewInbox().resolve(id, decision)` with an optional resulting status restricted to `completed` or `needs_categorization`. In `createReviewService().resolve`, map Plaid `resolution.action === 'import'` with a non-empty resulting transaction ID to `needs_categorization`; keep all other review source/action handling unchanged.

- [ ] **Step 4: Run focused tests to verify they pass**

Run: `node --test test/review-inbox.test.mjs test/review-service.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

Commit: `feat: retain imported transactions for categorization`

### Task 2: Clear the marker only after a successful edit

**Files:**
- Modify: `review-inbox.mjs`, `review-service.mjs`, `web-app.mjs`, `web-server.mjs`
- Test: `test/review-inbox.test.mjs`, `test/review-service.test.mjs`, `test/web-app.test.mjs`, `test/web-server.test.mjs`

**Interfaces:**
- Produces: `reviews.resolveCategorization({ transactionId })`; `POST /api/reviews/categorization/resolve` with `{ transactionId }`.
- Consumes: a completed `actual.editTransaction(payload)` result and an existing open `needs_categorization` review.

- [ ] **Step 1: Write failing tests**

Assert resolving a transaction ID completes only its `needs_categorization` review, is idempotent when no such marker exists, is surfaced by `createWebApplication`, and requires the existing authenticated CSRF-protected route.

- [ ] **Step 2: Run focused tests to verify they fail**

Run: `node --test test/review-inbox.test.mjs test/review-service.test.mjs test/web-app.test.mjs test/web-server.test.mjs`
Expected: FAIL because the resolve-by-transaction API is absent.

- [ ] **Step 3: Implement the narrow resolution path**

Add an inbox method that completes matching `needs_categorization` records for one `transactionId`, preserving audit history. Expose it through the review service, web application, and a dedicated web-server route. The frontend calls it only after `/api/transactions/edit` succeeds.

- [ ] **Step 4: Run focused tests to verify they pass**

Run: `node --test test/review-inbox.test.mjs test/review-service.test.mjs test/web-app.test.mjs test/web-server.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

Commit: `feat: clear categorization markers after edits`

### Task 3: Move open review work to Home

**Files:**
- Modify: `frontend/src/App.svelte`, `test/frontend-api.test.mjs`
- Test: `test/frontend-api.test.mjs`

**Interfaces:**
- Consumes: `GET /api/reviews?status=open`, `resolveReview(row, action, transactionId)`, and `resolveCategorization(transactionId)`.
- Produces: `Needs attention` section on Home and a transaction-level marker for rows linked to `needs_categorization` reviews.

- [ ] **Step 1: Write failing frontend assertions**

Assert Home loads open reviews, renders `Needs attention` before Recent expenses, renders semantic `Needs attention` text on linked transaction rows, and resolves categorization only after the existing edit request succeeds.

- [ ] **Step 2: Run the focused frontend test to verify it fails**

Run: `node --test test/frontend-api.test.mjs`
Expected: FAIL because Home does not load or render open reviews.

- [ ] **Step 3: Implement Home triage with existing action paths**

Load open reviews with bootstrap/Home data. Render a flat attention list above the ledger; reuse existing review actions and detail/edit flows. Keep Reviews for completed/all history and receipt upload; do not duplicate Home open items there. Refresh transactions and open reviews after every resolve or saved edit.

- [ ] **Step 4: Run the focused frontend test to verify it passes**

Run: `node --test test/frontend-api.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

Commit: `feat: show open reviews on home`

### Task 4: Refine the operating UI and verify the surface

**Files:**
- Modify: `frontend/src/app.css`
- Test: `test/frontend-api.test.mjs`

**Interfaces:**
- Consumes: the Home attention section and transaction marker classes from Task 3.
- Produces: responsive, readable attention rows that keep explicit actions adjacent to evidence.

- [ ] **Step 1: Write a focused source-level assertion**

Assert the Home attention markup has named semantic classes and its CSS provides mobile-safe action layout without hiding its reason/evidence.

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `node --test test/frontend-api.test.mjs`
Expected: FAIL because the final surface classes/styles are absent.

- [ ] **Step 3: Implement the restrained visual refinement**

Use neutral surfaces, text hierarchy, and spacing to distinguish open work from ordinary history. Avoid status pills, decorative icons, gradients, glass, colored shadows, and nested card stacks.

- [ ] **Step 4: Run focused verification and inspect the rendered UI**

Run: `node --test test/frontend-api.test.mjs && npm run build`
Expected: PASS and a successful Vite production build. Start the web app against safe test data or the local dev surface and inspect Home at desktop and mobile widths.

- [ ] **Step 5: Run the Impeccable detector once**

Run: `~/.omp/agent/skills/impeccable/scripts/impeccable detect --json frontend/src/App.svelte frontend/src/app.css`
Expected: no unreviewed blocking UI findings.

- [ ] **Step 6: Commit**

Commit: `style: refine home review workflow`

## Self-review

- **Spec coverage:** Tasks 1–2 preserve and clear the persistent marker; Task 3 moves open work and transaction markers to Home; Task 4 supplies Operate-mode hierarchy and responsive verification. Reviews history and receipt intake remain intact.
- **Step scan:** Each task starts with a focused failing test, names an exact interface or state transition, and ends with narrow verification.
- **Type consistency:** `needs_categorization` is the single persisted state; `transactionId` links Actual and reviews; `resolveCategorization({ transactionId })` is the sole marker-clearing API.
- **Review Focus:** All five listed risk cases have an owning test task.
- **Proportion:** Four independently testable tasks cover the existing inbox/service/web/UI layers without new storage or dependencies.
