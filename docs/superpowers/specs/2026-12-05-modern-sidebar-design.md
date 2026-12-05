# Modern Sidebar Design

## Intent

Make Borton feel like a focused desktop application while keeping the ledger navigation familiar and fast.

## Layout

The desktop sidebar is a fixed 232px column. The Borton wordmark and synced timestamp sit at the top. Navigation is a single clear list with full-row active states. The account footer is pinned to the bottom and shows an initial avatar, Richard, Signed In, and the package version.

Mobile retains the existing top navigation. The account footer stays desktop-only so mobile navigation remains compact.

## Constraints

- Keep existing routes, keyboard navigation, and active-page semantics.
- Read the version from package metadata at build time.
- Preserve the private-budget visual language and existing green accent.
- Do not add an account-management flow or a new user system.
