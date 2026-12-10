# Action System Cleanup Design

## Scope

- Reviews: make **Scan Receipts** the first primary action with a camera SVG, native multi-file input, `capture="environment"`, and a live queue-status message.
- Ledger: restore visible keyboard focus for inline edit and row actions.
- Reviews: require an explicit confirmation before Ignore removes an open item; state that it remains in completed history.
- Navigation: rename **Add Expense** to **Add Expense in Chat**.
- Connections: place Disconnect last and style it as a distinct destructive action.
- Replace utility text glyphs with the existing outline SVG pattern where the icon is compact and recognizable.

## Constraints

Use Svelte-native controls and existing callbacks. Do not add dependencies. Keep visible text labels for consequential actions. Do not alter financial confirmation or receipt APIs. Picker accessibility is explicitly deferred.

## Verification

Operate receipt upload/status, Ignore confirmation, keyboard focus, Add Expense in Chat, and Disconnect at desktop/mobile with realistic fixtures; then independent review before release.
