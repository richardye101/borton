# Svelte Frontend Refactor Design

## Intent

Replace Borton’s accumulated Svelte UI with a dense React application that separates browsing a ledger from deciding reviews, while preserving every existing financial workflow and URL.

## Goals

- Refactor the existing Svelte frontend without changing backend APIs or review/write rules.
- Establish one compact visual system: tokens, surface hierarchy, form density, table density, focus states, and responsive rules.
- Make the review inbox a dedicated master-detail workspace: compact queue, one selected review, explicit commit action.
- Make transaction history a separate dense ledger surface with search, filters, inline edit, split, grouping, and deep links.
- Preserve every current route: Home, Summary, Category Plan, Accounts/detail, Shared, Reviews, Connections, Add, Check, transaction detail, chat, receipt preview, and review-later.
- Preserve direct URLs and browser navigation.
- Use free React/Motion sources only where compatible and licensed: Arc free registry, Componentry free components, Skecher UI free source references, Space UI free primitives, and OpenDesign if a configured workspace is available.

## Non-Goals
- Rewrite backend contracts, Actual integration, or review/write rules.
- Add React solely to consume external component libraries. Adapt free component-library patterns with Svelte-native transitions, stores, and compatible components instead.
- Install a component just because a catalog offers it.
- Use paid assets or unverified licenses.
- Reintroduce large inline review forms into transaction history.

## Chosen Architecture

Svelte remains the client framework. Existing HTTP endpoints, route paths, and browser history behavior remain stable. Extract page, inbox, ledger, and shared UI components from the monolithic client while preserving the Node services.

Use the free React libraries as motion and interaction references, then reproduce only the useful patterns with Svelte-native transitions, layout animation, and Svelte-compatible components. Motion must improve orientation: selected-review transitions, mobile panel navigation, and compact status changes. Respect reduced motion and reject decorative animation.


## Information Architecture

### Review Inbox

`/home` becomes the review workspace. Desktop has a compact paged open-review queue and a focused selected review panel. Mobile starts with the queue and opens the selected review as the primary screen with Back to Inbox. The queue shows merchant, account, amount, source/status, and selection state. The panel owns instructions, suggestion provenance, category, note, split, candidate decision, and one action-specific commit control.

### Ledger

Transaction history moves to a dedicated Ledger surface. It owns search, filters, grouping, inline edit, split, review-later, and transaction deep links. Summary drill-down opens the Ledger with filters rather than duplicating the table implementation.

### Financial Views

- Summary: concise financial overview and drill-down links to Ledger.
- Category Plan: its own navigation destination, never an orphaned Home link.
- Accounts: compact balances list and account detail ledger.
- Shared: person balances and entries.
- Reviews: completed/audit history, receipt upload, and review filters.
- Connections: bank mapping and sync status.
- Add and Check: separate guided creation and receipt-capture flows.

## Shared System

One application shell has desktop navigation, compact mobile navigation, and a pinned account footer. Dense surfaces use a small spacing scale, clear active-state tint, and one strong action per panel. Cards appear only for real workflow boundaries. Tables preserve scanning columns and expose mobile equivalents without dropping decision context.

## Migration Sequence

1. Extract the Svelte shell, routing adapter, API client, tokens, and motion primitives from the monolithic client.
2. Move the review inbox and ledger first, with fixture-backed comparison against existing behavior.
3. Move financial views, detail pages, and overlays into focused Svelte components.
4. Delete legacy CSS and obsolete inline route markup after every route has moved.

## Verification

- Contract tests prove all current route paths and API payloads retain behavior.
- Fixtures cover open reviews, proposals, matches, split decisions, long account names, dense ledger rows, empty/loading/error states, and mobile widths.
- Builder and independent visual reviewers inspect every migrated screen and keyboard path.
- Production deployment verifies Svelte assets and existing services before cutover.
