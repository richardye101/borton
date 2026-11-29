# Compact Home Review Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show 10 reviews per page and make instruction entry available without opening a disclosure.

**Architecture:** Keep the existing review loading and proposal handlers. Change the page-size constant to 10, put the instruction form beside each actionable row summary, and reserve the “Review Suggestion” disclosure for proposal fields and confirmation. Use a two-column row on desktop and stack it at the existing 760px breakpoint.

**Tech Stack:** Svelte, CSS, Vite, Node test runner, Chromium browser.

**Spec:** `docs/superpowers/specs/2026-11-29-home-review-compact-rows-design.md`

## Global Constraints
- Fetch 10 reviews per page. All reviews remain available through pagination.
- At 320px, the instruction input and button may stack without horizontal overflow.
- Preserve owner confirmation, explicit match selection, retry safety, and the separate manual reminder action.
- Do not push or deploy without fresh authorization.

## Review Focus
- **206 reviews, not divisible by 10:** the last page shows 201–206 and disables Next; verify in the browser.
- **Manual reminder row:** it still shows Mark Done and no instruction form; verify in the browser.
- **Existing proposal:** Review Suggestion still exposes its editable decision fields and Confirm action; verify in the browser.
- **Blank or long instruction:** blank submission remains blocked and input remains limited to 1000 characters; verify in the browser.
- **320px viewport:** input and button stack with no horizontal overflow; verify in the browser.

---

### Task 1: Compact Home review rows

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: existing `test/frontend-api.test.mjs` Home review test, plus the browser scenario below; no new source-text assertion test.

**Interfaces:**
- Consumes: existing `loadHomeReviews`, `proposeHomeReview`, `confirmHomeReview`, and `resolveReview` behavior.
- Produces: 10-item pagination; an always-visible, single-line instruction input and Suggest/Update Suggestion button for each actionable row; the existing proposal review and confirmation controls behind “Review Suggestion.”

- [ ] **Step 1: Confirm the existing UI test and build baseline**

Run from the repository root:

```bash
npm test -- --test-name-pattern="Home review and responsive attention classes are present"
npm run build
```

Expected: both commands pass before implementation.

- [ ] **Step 2: Set Home pagination to 10 and place instruction entry in the row**

In `frontend/src/App.svelte`, set `HOME_REVIEW_PAGE_SIZE` to `10`. Keep page requests, offsets, and last-page correction based on that constant. Render one compact instruction form for every actionable row, calling the existing `proposeHomeReview(row)` handler. Use a text input with the existing 1000-character limit and required behavior; label the action “Suggest Changes” before a proposal and “Update Suggestion” after one. Keep proposal category, note, match, account, split, retry, and confirmation controls inside the “Review Suggestion” disclosure. Keep manual reminder rows on their current Mark Done path.

- [ ] **Step 3: Add compact responsive row styling**

In `frontend/src/app.css`, place the row summary and instruction form in separate desktop columns. Use the existing 760px breakpoint to stack them on narrow screens. Keep the input flexible and the action button compact; preserve the existing 16px mobile input text and visible keyboard focus.

- [ ] **Step 4: Verify the queue in a browser and run targeted checks**

Run the Home review test and `npm run build` again. Open the local app in a fresh browser tab and verify the first page shows 1–10, Next shows 11–20, and the final page shows 201–206. Confirm instruction entry is visible without opening a disclosure; submit a non-mutating proposal request in local test data and confirm the proposal controls still require owner confirmation. Check a manual reminder row and the 320px and 1280px layouts. Expected: no horizontal overflow, manual reminders remain unchanged, and no Actual transaction is written before Confirm.

**Execution note:** Use local test data for the proposal interaction. Do not use the live user's review queue or deploy this change without fresh authorization.
