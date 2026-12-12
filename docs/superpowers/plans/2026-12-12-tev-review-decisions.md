# Tev Review Decisions Plan

**Goal:** Add review-only category, receipt-match, and duplicate probabilities from tev.

**Spec:** `docs/superpowers/specs/2026-12-12-tev-review-decisions-design.md`

### Task 1: Tev Decision Adapter and Review Suggestions

- Add an environment-gated System One adapter.
- Route allowed-category choice, receipt-match, and duplicate classification through tev with safe fallback.
- Persist/display only safe probability/confidence metadata.
- Test schema validation, fallback, no-write behavior, and UI display.
