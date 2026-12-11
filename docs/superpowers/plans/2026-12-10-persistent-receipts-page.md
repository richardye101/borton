# Persistent Receipts Page Plan

**Goal:** Add a durable Receipts workspace for every uploaded receipt and its OCR/review lifecycle.

**Spec:** `docs/superpowers/specs/2026-12-10-persistent-receipts-page-design.md`

### Task 1: Receipt Archive API and Route

- Add a receipt-list/read API and Receipts route with desktop/mobile navigation.
- Reuse private image preview and existing stage metadata.
- Test image-expired, errors, retries, linked reviews, and all statuses.

### Task 2: Receipt Workspace UI

- Create accessible desktop/mobile rows, preview, status/progress, extraction, match, and action links.
- Keep Reviews focused on final decisions.
- Verify realistic fixtures, keyboard, and mobile.

### Task 3: Acceptance and Deploy

- Run full checks, independent review, deploy, and verify health.
