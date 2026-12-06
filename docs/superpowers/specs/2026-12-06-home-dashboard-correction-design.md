# Home Dashboard Correction Design

## Intent

Restore Home as Borton’s orientation screen. Ledger remains the operational transaction workspace.

## Goals

- Home opens with a review banner, period summary, charts, and recent transactions.
- Ledger becomes a first-class sidebar and mobile-navigation destination.
- The ledger header uses clear, right-aligned secondary controls.
- Reuse Svelte and existing Summary/Ledger data; do not import React component code.

## Design

### Home

Use Arc UI’s analytics-overview hierarchy as a Svelte-native reference: header, metrics, two chart regions, then a compact table.

1. Show a persistent **Review Transactions** banner only when open reviews exist. It states the count and has one button that opens the existing review workspace and moves focus to it.
2. Show three compact period metrics: spending, expense count, and reviews waiting.
3. Reuse existing Summary category and monthly-spend data for two equally weighted chart regions. Each chart keeps its accessible text/legend and drills into Ledger with filters.
4. Show a compact non-editable Recent Transactions table and a **View Ledger** link. Home has no Quick Add, filters, inline edits, grouping, or split controls.

### Ledger

Add Ledger immediately after Home in desktop and mobile navigation. Keep Quick Add, search, filters, editing, splitting, grouping, and review-later here.

Align secondary ledger actions to the right of the header:

- Native SVG eye / eye-off control with `aria-pressed` and accessible name **Hide amounts** or **Show amounts**.
- Visible secondary **Refresh** button with an optional quiet updated timestamp.
- Remove the ambiguous record-like amount glyph and unlabeled refresh glyph.

### Motion and Accessibility

No decorative dashboard motion. Amount masking changes immediately; only the eye icon may cross-fade for 150ms when motion is allowed. The review action uses navigation and focus first; reduced motion removes positional movement. Use native controls, visible focus, 24px targets, semantic tables, and chart text alternatives. At narrow widths, metrics and charts stack, the toolbar wraps, and recent transactions use the existing compact row treatment.

## Catalog Decisions

- Arc UI: free MIT components; use its analytics hierarchy, alert pattern, chart accessibility, and sortable-table semantics as references only.
- Space UI: free/MIT but React 19, Tailwind, Base UI, and Motion dependent; do not import.
- Componentry and Skecher UI: React/shadcn with license/source uncertainty for this use; do not import or copy.
- OpenDesign: free Apache-2.0 but no configured workspace; do not use in this change.

## Verification

Use realistic signed-in fixtures with open reviews, category/month data, long labels, and recent rows. Inspect desktop, mobile, 320px, 200% zoom, keyboard focus, amount toggle, chart drill-down, review action, and reduced motion. A separate reviewer operates the changed flows before deploy.
