# Modern Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Give Borton a modern desktop sidebar with a bottom-pinned account identity and app version.

**Architecture:** `App.svelte` owns static user/version presentation and retains route navigation. `app.css` turns the existing sidebar into a full-height flex column with a grouped navigation region and footer.

**Tech Stack:** Svelte, plain CSS, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-05-modern-sidebar-design.md`

## Global Constraints

- Desktop sidebar only; retain mobile navigation.
- Use native links and existing active-page semantics.
- Account footer reads Richard, Signed In, and package version 0.1.0.

## Review Focus

- Navigation remains keyboard reachable with the active page announced. Task 1.
- Footer stays at the bottom on tall and short desktop screens. Task 1.
- Sidebar never appears alongside mobile navigation. Task 1.

### Task 1: Sidebar Structure and Styling

**Files:** `frontend/src/App.svelte`, `frontend/src/app.css`, `test/frontend-api.test.mjs`.

- [ ] Write failing UI source tests for account footer, version, and existing route links.
- [ ] Implement the sidebar footer and flex-column styles.
- [ ] Run frontend tests and build.
- [ ] Inspect desktop and mobile screenshots.
