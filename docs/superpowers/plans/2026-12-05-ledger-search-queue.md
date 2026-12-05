# Ledger Search and Receipt Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax for tracking.

**Goal:** Deliver one reliable ledger search and non-blocking receipt submission.

**Architecture:** Parse a compact query server-side before filtering normalized Actual rows. The Svelte client owns one debounced query state. Receipt uploads enqueue and release the form immediately; a background observer consumes successful results.

**Tech Stack:** Node ESM, Svelte, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-05-ledger-search-queue-design.md`

## Global Constraints

- Search all ledger fields from the server, not the browser's loaded slice.
- Queue submission never writes an Actual transaction.
- Never render retryable provider failures as immediate receipt-submission errors.

## Review Focus

- Mixed free text and field terms narrow results predictably. Task 1.
- Invalid field values remain harmless text searches. Task 1.
- Repeated receipt submission cannot leave the page blocked. Task 2.
- Completed receipt jobs only update the active receipt review. Task 2.

### Task 1: Ledger Query

**Files:** `actual-web.mjs`, `frontend/src/App.svelte`, `test/actual-web.test.mjs`, frontend tests.

- [ ] Write failing tests for free text, scoped terms, date bounds, and amount comparators.
- [ ] Implement one parser/filter in `actual-web.mjs` and remove client column filtering.
- [ ] Replace the table controls with a debounced query field, count, and clear action.
- [ ] Run focused transaction and frontend tests.

### Task 2: Non-Blocking Receipt Submission

**Files:** `frontend/src/App.svelte`, `test/web-app.test.mjs`, frontend tests.

- [ ] Write a failing test for immediate queue confirmation without a retryable error banner.
- [ ] Submit, clear the file state, and return control immediately; observe job completion in the background.
- [ ] Run focused queue/client tests.

### Task 3: Verification

- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Inspect the rendered search and receipt states in the browser.
