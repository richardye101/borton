# Home and Accessibility Correction Design

## Intent

Make Home immediately useful and make the shared application shell safe to navigate with a keyboard, reduced motion, and unreliable data loading.

## Goals

- Align Home’s heading with its dashboard content and give monthly spending a visible, selectable breakdown.
- Preserve Home’s review banner, metrics, chart drill-down, and non-editable recent transaction list.
- Make chat and receipt overlays true accessible modal dialogs with focus restoration and Escape dismissal.
- Label login and receipt-upload controls.
- Give Home, Ledger, and Shared loading failures an in-flow error with Retry.
- Announce client-side navigation by updating the title and moving focus to the primary view heading.
- Keep high-frequency mobile navigation usable: Home, Ledger, and Reviews direct; low-frequency destinations behind a labelled More disclosure.
- Respect reduced motion for chat.

## Non-Goals

- Change review confirmation, financial writes, or API contracts.
- Replace every visual pattern identified by the full audit in this release.
- Add external UI dependencies.

## Home

Use a normal leading page header: title, description, and period action aligned to the dashboard content rail. Restrict shell header alignment to the shell header so nested page headers retain normal flow.

Keep the review banner, metrics, category list, and recent transactions. Replace the current sparse monthly bars with selectable month buttons. The selected month exposes a visible total and category breakdown beside or below the chart; keyboard focus and text equivalent stay available. Chart drill-down keeps current Ledger query behavior.

## Shared Accessibility

Use native `<dialog>` for Chat, receipt preview, and review-later: `showModal()`, Escape close, backdrop, initial focus, and focus restoration to the invoking control. Login and receipt controls get visible labels.

When route navigation completes, update `document.title` to `Borton — <Route>` and focus the page `<h1>`/main target without breaking modified-link browser behavior.

## Failure and Motion Behavior

Route data loads catch failures and show named in-flow error content with Retry. Chat slide motion only runs within `prefers-reduced-motion: no-preference`; otherwise it opens stationary.

## Mobile Navigation

At narrow widths, retain direct Home, Ledger, and Reviews links. Other View/Actions destinations appear in a labelled More disclosure. It preserves route accessibility and prevents multi-row navigation from pushing page content below the first viewport.

## Verification

Use realistic signed-in fixture states for populated/empty/error Home, Ledger, Shared, Review/Chat/receipt overlays, desktop, 390px, 320px, and reflow-equivalent 200% zoom. Operate every modal by keyboard, route navigation, Retry, More navigation, chart selection/drill-down, and reduced-motion state. Independent reviewer must operate changed controls before merge/deploy.
