# UI Review

Run this gate for every Borton web UI change before merge or deploy.

1. Build the candidate with `npm run build`.
2. Serve the built app with local fixture responses for `/api/session`, `/api/bootstrap`, `/api/reviews`, and `/api/assistant/messages`. The fixture must never call Actual or use production credentials.
3. Model the exact changed state with realistic data. For a review form, include an open proposal, populated fields, and every available action; for a long list, include enough rows to force the layout to scroll.
4. Open the fixture yourself, operate every changed control, and inspect desktop and mobile screenshots before showing the preview or requesting a reviewer.
5. Capture desktop (1365×768) and mobile (390×844) signed-in screenshots of each changed state.
6. Give a separate reviewer agent the fixture URL, screenshots, and behavior under review. The reviewer must operate changed controls and keyboard paths before deciding.
7. Rebuild and recapture after any UI fix. Record the reviewer verdict with the change.

A reviewer may reject the interface for broken hierarchy, unreadable or clipped text, confusing controls, inaccessible keyboard/focus behavior, missing states, or a rendered result that does not match the approved design.
