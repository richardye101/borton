# Review and Recovery Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make open reviews a focused one-at-a-time workspace and make all selected recovery states clear and actionable.

**Architecture:** Reuse the existing Svelte `ReviewQueue`, `ReviewPanel`, and receipt review queue rather than adding another review convention. Extract safe integration-state copy at the boundary and use existing route failure patterns.

**Tech Stack:** Svelte, existing review/receipt APIs, native dialogs, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-08-review-and-recovery-release-design.md`

## Global Constraints

- Preserve financial confirmation, APIs, routes, and live-write protections.
- Reuse existing receipt queue and AI matching; add no AI dependency.
- No raw Plaid diagnostics in the client.
- Use native keyboard and reduced-motion behavior.
- Require realistic fixture operation and independent review before deployment.

## Review Focus

- Active review selection and completion advance do not drop a pending decision. Task 1.
- Receipt uploads queue multiple images and never steal active review focus. Task 1.
- Account deep links survive session restoration. Task 2.
- Dialog submission errors remain with the recoverable action. Task 2.
- Reconnect/disconnect copy accurately states recovery and consequences. Task 3.

---

### Task 1: Make Reviews a Focused Workspace

**Files:**
- Modify: `frontend/src/routes/Reviews.svelte`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Modify: review components as needed
- Test: `test/review-page-stability.test.mjs`, `test/frontend-api.test.mjs`

- [ ] Write failing tests for automatic first selection, completion advance, mobile Back, batch upload state, receipt match/no-match actions, and history filter.
- [ ] Replace the open-review table with shared queue/panel components while retaining completed history filtering.
- [ ] Operate desktop/mobile/keyboard fixture with multiple uploads, queued/failed/matched receipts, suggestions, Note, candidates, and completion.
- [ ] Commit with `feat: focus the review workspace`.

### Task 2: Repair Route and Dialog Recovery

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/routes/Summary.svelte`
- Modify: `frontend/src/routes/CategoryPlan.svelte`
- Test: `test/frontend-api.test.mjs`, `test/ledger-routes.test.mjs`

- [ ] Write failing tests for account deep-link restoration, Review Later error, and Summary/Category Retry.
- [ ] Preserve account ID on boot refresh and render named action-local/route recovery.
- [ ] Operate deep links, failed submission, Retry, and keyboard focus fixture.
- [ ] Commit with `fix: recover review and financial routes`.

### Task 3: Clarify Bank Recovery

**Files:**
- Modify: integration state mapping, `frontend/src/routes/Connections.svelte`, `frontend/src/App.svelte`
- Test: affected Plaid, web, and frontend tests

- [ ] Write failing tests for safe reconnect state/copy and disconnect consequence.
- [ ] Map Plaid reconnect requirements to safe client state; render one recovery action and clear copy.
- [ ] Operate reconnect and disconnect fixture states at desktop/mobile.
- [ ] Commit with `fix: clarify bank recovery`.

### Task 4: Acceptance and Release

- [ ] Run full tests, build, detector, and realistic fixture across all changed states.
- [ ] Independent reviewer operates review, receipt, recovery, and mobile paths.
- [ ] Deploy only after clean review; verify revision, services, and read-only health.

## Self-Review

The plan covers focused review flow, batch receipt matching, all audited blockers, recovery copy, accessibility, responsive operation, independent review, and deployment.
