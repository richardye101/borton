# Review and Recovery Release Design

## Intent

Make review decisions fast, and make failures explain what happened and how to recover without exposing provider jargon.

## Reviews

`/reviews` becomes the one-at-a-time review workspace. Open is the default. Desktop keeps an ordered compact queue beside one active review panel; the first open row is selected automatically. Mobile shows the queue, then opens the selected review as the primary view.

The active panel always exposes suggestion provenance, category selection, Note, split decision, candidate match, and the one relevant action. Completion, import, ignore, or merge selects the next available item. Completed history remains available through the filter; it is not the default. Remove the review-table action cells and mobile grid workaround rather than patching them.

## Batch Receipt Intake

Keep the existing multi-file upload endpoint and AI matching queue. Surface it in the Reviews workspace: an **Upload Receipts** action accepts many images, then shows queued, processing, matched, and failed counts without forcing the owner into a separate route. Completed receipts join the existing stable review order and never steal the active panel. Each receipt becomes reviewable in turn with the proposed existing transaction match, suggestion, Category, Note, and confirmation action visible in the focused panel. A receipt with no match can be imported as a new Actual record or ignored; candidate matches remain owner-selectable. A receipt never writes to Actual until the owner confirms its match or import.

## Recovery

- Preserve account-detail identifiers through sign-in and refresh.
- Render failed Review Later submissions inside the dialog with `role="alert"` and allow another submission.
- Give Summary and Category Plan the same named in-flow error and Retry pattern used by Home, Ledger, and Shared.
- Treat Plaid reconnect as a typed product state. Show `Reconnect <institution>` and: “Your sign-in information changed. Reconnect to continue importing.” Do not render raw Plaid text in the client.
- Disconnect confirmation says imports stop and existing records stay in Actual.
- Use the existing `reconnect_needed` status and the connection institution name to drive recovery copy. Never expose Plaid’s raw message to the client.

## Constraints

Keep Svelte, APIs, financial confirmations, existing routes, and live-write protections. Use native controls/dialogs. Do not add external UI dependencies or access live Plaid/Actual while verifying.

## Verification

Fixture coverage includes open/completed Reviews, selection/advance, suggestion/note/split, mobile Back to Inbox, account deep links after sign-in, failed Review Later, Summary/Category errors and Retry, reconnect/disconnect, desktop, 390px, 320px, keyboard, and reduced motion. Independent reviewer operates all changed paths before merge/deploy.
