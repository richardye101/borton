# Home Review Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Home a consistent review card with append-on-demand loading and a five-completion refill cycle.

**Architecture:** Keep the existing review API and change only Home queue state in `App.svelte` plus its card styles in `app.css`. Preserve loaded open rows, append batches from the existing offset/limit endpoint, and skip the Home queue refresh when a successful completion refreshes bootstrap data.

**Tech Stack:** Svelte 5, CSS, Node built-in HTTP server, browser verification.

**Spec:** `docs/superpowers/specs/2026-11-29-home-review-feed-design.md`

## Global Constraints

- Append up to 10 reviews for Load more.
- After every 5 successful Confirm or Mark Done actions, append up to 5 reviews.
- Leave unresolved rows and their form state in place.
- Keep Actual confirmation semantics and API unchanged.
- Do not push or deploy without fresh authorization.

## Review Focus

- Four successful completions do not fetch replacements; the fifth fetches up to five.
- A failed confirmation leaves the row visible and does not count toward refill.
- Load more appends without replacing rows and stops when all open reviews are loaded.
- The last refill can return fewer than five rows without duplication or an incorrect total.
- Manual Mark Done follows the same refill rule as Confirm.

---

### Task 1: Home queue feed and card

**Files:**
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: throwaway browser scenario against a local fixture server; remove the fixture after verification.

**Interfaces:**
- Consumes: `GET /api/reviews?status=open&offset=&limit=&paged=true`, which returns `{ rows, total, attentionTransactionIds }`.
- Produces: Home keeps unresolved rows in place, appends up to 10 on Load more, and appends up to 5 after each five successful completions.

- [ ] **Step 1: Run the failing browser scenario before implementation.** Build and serve the current frontend with an in-memory review fixture containing at least 25 open rows. Assert the initial 10 rows, no replacement rows after one through four confirmations, five replacements after the fifth, and Load more appending rows. The current app should fail because it refreshes the first page after each confirmation and has Previous/Next controls.
- [ ] **Step 2: Apply the smallest UI and queue-state change.** Use the existing `.card` treatment; replace Previous/Next with a bottom Load more button and a loaded/total count. Append pages without replacing unresolved rows. Track only successful completions; every fifth completion fetches up to five rows from the current loaded-row offset. Keep confirmation errors and pending states visible.
- [ ] **Step 3: Verify the browser scenario.** Repeat the exact fixture flow. Confirm four completions do not append, the fifth appends up to five, Load more appends up to ten, failed actions do not count, and no row is duplicated.
- [ ] **Step 4: Run project verification.** Run `npm test` and `npm run build` from the worktree; both must exit successfully.
- [ ] **Step 5: Inspect the rendered card.** Open the local Home page at desktop and narrow mobile widths. Confirm the card matches neighboring cards, the bottom control wraps without overflow, and keyboard focus remains visible.
