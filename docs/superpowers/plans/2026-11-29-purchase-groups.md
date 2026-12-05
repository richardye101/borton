# Purchase Groups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Group existing Home expenses under one shared category and comment while keeping every Actual transaction separate.

**Architecture:** `actual-web.mjs` owns a private, atomic purchase-group JSON store and validates selected transactions against Actual before writing. Group creation changes only member categories, saves the Borton comment and membership, and rolls back earlier category writes on request failure. `web-app.mjs` and `web-server.mjs` expose authenticated, CSRF-protected create/remove routes. Home adds row selection and displays the shared comment without changing Actual Notes.

**Tech Stack:** Svelte, CSS, Node.js built-in HTTP server, `@actual-app/api`, Node test runner, browser verification.

**Spec:** `docs/superpowers/specs/2026-11-29-purchase-groups-design.md`

## Global Constraints

- Keep related purchases as separate Actual records.
- Store purchase-group membership and its shared comment in Borton; apply the chosen category to each member’s Actual category field.
- Leave every Actual Note untouched.
- Group only 2–50 existing, ungrouped expense transactions; reject missing, stale, transfer, split, shared-debt, or non-expense rows.
- Require an explicit **Group & Apply Category** action after showing the selected members, their current categories, and the new shared category.
- Persist versioned JSON atomically with private file permissions; fail closed on corrupt group metadata.
- On a failed category update, restore categories already changed where possible and report any incomplete rollback.
- Ungroup only after confirming the Borton group comment and membership will be removed; leave Actual transactions and categories unchanged. No new Purchases page, synthetic transaction, dependency, backend service, push, or deploy.

## Review Focus

- A transaction whose account or date changed after selection is rejected without any Actual write.
- An income, transfer, split, shared-debt, or already-grouped row cannot join a group.
- Failure on a later category update restores earlier categories and leaves no completed group.
- Existing Actual Notes remain byte-for-byte unchanged after group creation and removal.
- Invalid group JSON is preserved and reported instead of silently reset.

---

### Task 1: Persist groups and apply categories safely

**Files:**
- Modify: `actual-web.mjs`
- Test: `test/actual-web.test.mjs`

**Interfaces:**
- Consumes: `createActualWeb({ api, dataDir })`; Actual `getTransactions(accountId, startDate, endDate)`, `updateTransaction(id, fields)`, and `sync()`.
- Produces: `createPurchaseGroup({ members: [{ id, accountId, date }], categoryId, comment }) -> { status: 'complete', group }`, `removePurchaseGroup({ id }) -> { status: 'complete', id }`, and transaction rows with `purchaseGroup: { id, comment, transactionIds }` when grouped.

- [ ] **Step 1: Write failing Actual-service tests.** Cover successful grouping of two expenses with category-only writes, unchanged Notes, and group data surviving service recreation; rejection of stale, duplicate, grouped, non-expense, split, shared-debt, or invalid-category members and empty or overlong comments before writes; rollback when a later category update fails; ungrouping that leaves Actual categories and Notes untouched; and corrupt-store rejection, including private file permissions.
- [ ] **Step 2: Run the focused tests and confirm they fail for missing group behavior.** Run: `node --test test/actual-web.test.mjs`. Expected: the new tests fail because purchase-group methods and row metadata do not exist.
- [ ] **Step 3: Implement the versioned private JSON store and Actual-service methods under the existing `runExclusive` lock.** Validate 2–50 unique member descriptors against normalized Actual rows grouped by date. Save only after category updates and `sync()` succeed; pass only `{ category: categoryId }` to Actual. Roll back categories on failure. Add group metadata to `bootstrap()` and transaction search results.
- [ ] **Step 4: Run `node --test test/actual-web.test.mjs` and confirm all tests pass.**
- [ ] **Step 5: Commit the completed service task with the commit namespace.**

### Task 2: Expose authenticated group actions

**Files:**
- Modify: `web-app.mjs`
- Modify: `web-server.mjs`
- Test: `test/web-app.test.mjs`
- Test: `test/web-server.test.mjs`

**Interfaces:**
- Consumes: Task 1’s `actual.createPurchaseGroup(payload)` and `actual.removePurchaseGroup(payload)`.
- Produces: `POST /api/purchase-groups` and `POST /api/purchase-groups/remove`.

- [ ] **Step 1: Add failing forwarding and route tests.** Assert the application delegates both operations and the server rejects missing login or CSRF while forwarding valid authenticated requests.
- [ ] **Step 2: Run the focused tests and confirm the new routes are absent.** Run: `node --test test/web-app.test.mjs test/web-server.test.mjs`. Expected: the new route and forwarding assertions fail.
- [ ] **Step 3: Add the two application methods and server dispatch entries.** Keep the existing session, origin, and CSRF checks in the shared request path.
- [ ] **Step 4: Run `node --test test/web-app.test.mjs test/web-server.test.mjs` and confirm all tests pass.**
- [ ] **Step 5: Commit the completed API task with the commit namespace.**

### Task 3: Add Home selection and group display

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: local browser scenario against the authenticated fixture server; remove the fixture after verification.

**Interfaces:**
- Consumes: bootstrap and transaction rows with `purchaseGroup`; the Task 2 create/remove routes.
- Produces: Home row selection, a member/category/comment review form, visible group comments, and ungrouping without modifying Actual Notes.

- [ ] **Step 1: Run the failing browser scenario before implementation.** Serve the current build with two fixture expenses, then assert the Home table has no group-selection action. This is the expected RED result.
- [ ] **Step 2: Add selection and the inline confirmation flow.** Keep the current table columns unchanged by placing selection controls with the merchant row. Limit selection to 50 and show selected members with their current categories, then require a category and 1–1000 character comment before **Group & Apply Category**. Preserve selection and show the server error if the request fails.
- [ ] **Step 3: Show grouped comments and ungrouping.** Keep the Actual Note field untouched; show the Borton comment separately on each member. Require confirmation that the shared comment and group membership will be removed; ungrouping changes only Borton metadata. To change a group’s comment or category, ungroup it and create it again.
- [ ] **Step 4: Repeat the browser scenario and confirm it passes.** Group two fixture expenses; verify both rows remain separate, both categories change, the shared comment appears for both, Notes remain unchanged, and ungroup confirmation removes only the group display. Check keyboard access and narrow-width layout.
- [ ] **Step 5: Run project verification.** Run: `npm test && npm run build`. Expected: all tests pass and the production build exits successfully.
- [ ] **Step 6: Commit the completed Home task with the commit namespace.**