# App Shell Navigation Design

## Intent

Keep Borton’s compact shell usable on narrow phones. At 320px, the five mobile navigation labels need about 334px while the header leaves about 215px beside its action icons, so the row can overlap them.

## Goals

- Wrap the existing mobile navigation labels into additional rows when the available width requires it.
- Show the current view in both navigation variants and expose it as `aria-current="page"`.
- Use native links for URL destinations. Preserve the current SPA transition on an unmodified left click; leave modified and middle clicks to the browser.
- Keep Add expense, Check an expense, and header actions as buttons.
- Preserve the desktop sidebar, labels, route paths, colors, and existing page behavior.

## Approaches

- **Horizontal scrolling row:** keeps the header short, but hides destinations off-screen and needs a visible scroll cue.
- **Wrapping rows (selected):** keeps all five destinations available without a gesture and uses more header height. Richard selected this option.

## Constraints and non-goals

Use the existing Svelte app, CSS, router, and 760px mobile breakpoint. Add no dependencies. Do not redesign the sidebar, change navigation copy, alter page content, or restyle other screens.

## Verification

Add a focused regression check for the navigation semantics and responsive rule. After implementation, inspect the authenticated shell in Firefox at desktop, 390px, and 320px widths, and check keyboard navigation plus modified-link behavior. The current browser session is at sign-in, so rendered verification remains pending authentication.
