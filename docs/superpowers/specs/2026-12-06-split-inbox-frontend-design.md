# Split Inbox Frontend Design

## Intent

Make Borton fast to scan and safe to review: dense transaction history for browsing, with a focused inbox for decisions instead of large inline forms in a long Home page.

## Goals

- Replace Home’s long mixed page with a review inbox that holds the open queue and one focused review side by side on desktop.
- Keep queue rows compact: merchant, account, amount, and review state.
- Put every editable decision for the selected row in a focused detail panel.
- Keep transaction history dense, separate from review work, and reachable without scrolling past the queue.
- Preserve existing review proposals, explicit confirmation, AI suggestions, live Actual writes, and keyboard access.
- Keep the existing open-review pagination. Reviewed history stays in Reviews; this refactor adds no Needs Info state.
## Non-Goals

- Rewrite the backend contracts or Actual integration.
- Add React solely to consume external component libraries. Keep Svelte unless a concrete implementation need appears.
- Change financial review rules or auto-apply transactions.

## Approaches

1. Ledger-first Home with a review drawer. Fast history browsing, but reviews remain secondary. Rejected.
2. Split Inbox. Selected. A dense queue stays visible while one selected review gets enough space for a clear decision.
3. Large inline review forms. Current direction. Rejected because it makes the queue too long and hard to scan.
## Layout

Desktop uses a two-column inbox: the existing paged open-review queue on the left and an active review panel on the right. Selecting a row changes the active panel without scrolling the queue. Reviewed history remains in Reviews; this refactor adds no Needs Info state.

The active panel shows transaction identity, source account, amount, suggestion provenance, editable category, note, split, candidate transaction choice when applicable, and one action-specific commit button. The instruction editor stays available as a muted revision control.

Mobile uses the queue first. Selecting a row opens the review panel as the primary screen with a clear Back to Inbox control.

Transaction history moves to its own ledger surface, with search, filters, and the current compact table. Add Expense remains a separate action/page.

## Visual Direction

Use the existing neutral-green system. The queue is information-dense with soft row states and no decorative card stacking. The active panel has one quiet surface distinction. One strong commit action appears only in the active panel; revision controls stay secondary.

## Verification

- Realistic fixture includes at least ten mixed review states, one active proposal, candidate matches, and long account names.
- Capture desktop and mobile queue and active-review states.
- Keyboard review covers queue row selection, panel controls, and commit focus order.
- Independent reviewer operates the fixture before merge or deploy.
