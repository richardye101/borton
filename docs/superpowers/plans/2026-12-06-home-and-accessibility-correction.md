# Home and Accessibility Correction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct Home’s hierarchy and resolve shared keyboard, motion, navigation, and recoverable-loading blockers.

**Architecture:** Keep the existing Svelte application and APIs. Correct shared shell behavior at its source, then update Home as a focused dashboard surface. Use native HTML controls and dialogs before adding custom behavior.

**Tech Stack:** Svelte, native `<dialog>`, existing API client, Node test runner, existing fixture tooling.

**Spec:** `docs/superpowers/specs/2026-12-06-home-and-accessibility-correction-design.md`

## Global Constraints

- Preserve financial decisions, explicit confirmation, live-write safeguards, and URL contracts.
- Add no external UI dependencies.
- Prefer native dialogs, controls, and focus behavior.
- Respect reduced motion.
- Inspect desktop, 390px, 320px, and reflow-equivalent 200% zoom; independently review changed controls before deployment.

## Review Focus

- Dialog opening/closing never loses focus or permits background controls. Task 1.
- Failed Home, Ledger, and Shared loads tell the user what failed and provide Retry. Task 2.
- Route focus/title updates preserve modified-link browser behavior and deep links. Task 2.
- Home monthly data has visible detail and maintains Ledger drill-down. Task 3.
- Mobile More navigation preserves every route and remains keyboard accessible. Task 3.

---

### Task 1: Repair Shared Dialog, Label, and Motion Semantics

**Files:**
- Modify: `frontend/src/components/ChatDrawer.svelte`
- Modify: `frontend/src/components/ReceiptPreview.svelte`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-supporting-workflows.test.mjs`, `test/frontend-visual-refresh.test.mjs`

- [ ] Write failing tests for native modal, focus restoration, Escape close, visible labels, and reduced-motion-safe chat.
- [ ] Implement native dialogs and labelled controls using existing callbacks.
- [ ] Verify keyboard-only dialog flows, backdrop/escape, and reduced motion in fixture.
- [ ] Commit with `fix: make shared overlays accessible`.

### Task 2: Make Navigation and Failed Loads Recoverable

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/lib/routes.js`
- Modify: relevant route components
- Test: `test/frontend-api.test.mjs`, `test/ledger-routes.test.mjs`

- [ ] Write failing tests for route title/focus and named Retry states for Home, Ledger, and Shared.
- [ ] Implement title/focus updates and in-flow recoverable failures without changing endpoints.
- [ ] Verify deep links, modified links, Retry, and keyboard route changes.
- [ ] Commit with `fix: recover routes and announce navigation`.

### Task 3: Correct Home Hierarchy and Mobile Navigation

**Files:**
- Modify: `frontend/src/routes/Home.svelte`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-visual-refresh.test.mjs`, `test/ledger-routes.test.mjs`

- [ ] Write failing tests for aligned Home heading, visible selected-month detail, drill-down, and keyboard-safe More navigation.
- [ ] Restrict shell header styling, implement chart detail, and expose direct/More mobile navigation.
- [ ] Verify realistic Home dashboard and mobile/zoom fixture states.
- [ ] Commit with `fix: clarify home dashboard and mobile navigation`.

### Task 4: Full Acceptance and Deployment

**Files:**
- Modify: affected tests only.

- [ ] Run full tests, build, UI detector, and fixture captures after all edits.
- [ ] Have an independent reviewer operate dialogs, route navigation, failure recovery, chart drill-down, and mobile More.
- [ ] Deploy only after review passes; verify deployed revision and service health.

## Self-Review

The plan covers every selected blocker while preserving financial functionality: dialogs, labels, reduced motion, failures, route focus, Home hierarchy, charts, mobile navigation, independent review, and deployment verification.
