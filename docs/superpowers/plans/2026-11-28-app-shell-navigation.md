# App Shell Navigation Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Keep Borton’s mobile navigation visible and make the current view identifiable without changing its labels or normal in-app routing.

**Architecture:** Keep the existing desktop sidebar and mobile top navigation. Use native links for the five view destinations; handle only unmodified primary clicks through the existing SPA `show()` flow. Let the mobile row wrap at its existing breakpoint and style the current view consistently.

**Tech Stack:** Svelte 5, CSS, Node’s built-in test runner, Vite.

**Spec:** `docs/superpowers/specs/2026-11-28-app-shell-navigation-design.md`

## Global Constraints

- Keep the five view labels, paths, desktop sidebar, and normal SPA navigation behavior unchanged.
- Let modified and middle clicks use native link behavior.
- Keep Add expense, Check an expense, and header actions as buttons.
- Add no dependency and do not restyle other screens.

## Review Focus

- At 320px, all five links wrap without overlapping the two header actions.
- At 390px, wrapping remains balanced and the page has no horizontal overflow.
- Above 760px, the desktop sidebar remains unchanged and marks the current destination.
- Ctrl/Cmd/Shift/Alt and middle clicks retain native link behavior.
- Keyboard activation updates the view and `aria-current` state.

---

### Task 1: Responsive, semantic view navigation

**Files:**
- Modify: `frontend/src/lib/router.js`
- Modify: `frontend/src/App.svelte`
- Modify: `frontend/src/app.css`
- Test: `test/frontend-api.test.mjs`

**Interfaces:**
- `isUnmodifiedPrimaryClick(event)` in `frontend/src/lib/router.js` returns true only for a primary click with no Ctrl, Meta, Shift, or Alt modifier.
- The desktop and mobile links use `pathForRoute(view)`, set `aria-current="page"` only for the current view, and pass plain clicks to the existing `show(view)` function.

- [x] **Step 1: Write a failing router test**

Add `isUnmodifiedPrimaryClick` cases to `test/frontend-api.test.mjs`: a plain primary click is handled; Ctrl, Meta, Shift, Alt, middle, and right clicks are not.

- [x] **Step 2: Run the focused test and confirm the expected failure**

Run: `node --test test/frontend-api.test.mjs`
Expected: FAIL because `isUnmodifiedPrimaryClick` is not exported yet.

- [x] **Step 3: Implement and verify the click predicate**

Export `isUnmodifiedPrimaryClick(event)` from `frontend/src/lib/router.js`; make the focused test pass.

- [x] **Step 4: Update the two view-navigation groups**

In `frontend/src/App.svelte`, render the five view destinations as anchors using `pathForRoute`; use the predicate to call `preventDefault()` and `show(view)` only for unmodified primary clicks. Apply `aria-current="page"` and the existing active class to the current view in both groups. Keep the three action controls as buttons.

- [x] **Step 5: Wrap mobile navigation and preserve the current visual language**

In `frontend/src/app.css`, allow `.mobile-nav` to wrap within the existing 760px breakpoint. Style mobile links with the existing neutral surface for inactive views and the existing green active treatment for the current view. Keep the desktop sidebar rules intact.

- [x] **Step 6: Verify the behavior and rendered layout**

Run `node --test test/frontend-api.test.mjs`, then `npm test` and `npm run build`. Run the Impeccable detector on `frontend/src/App.svelte`. In Firefox, inspect the signed-in shell at 320px, 390px, and desktop width; confirm the view links do not overlap header actions, normal clicks keep SPA behavior, modified clicks remain native, and `aria-current` tracks the selected view. If Firefox remains unavailable or signed out, report that rendered verification as not verified rather than substituting a different engine.
