# Borton Development

## UI Review Gate

For any change that affects a visible web interface:

1. Build the app and run the relevant tests.
2. Launch a local signed-in fixture that uses no live budget data.
3. Capture desktop (1365×768) and mobile (390×844) screenshots of every changed state.
4. Send the screenshots, changed behavior, and approved design to a separate UI reviewer agent.
5. Fix every blocker or material usability finding. Capture new screenshots after the final UI edit.
6. Do not merge or deploy until the reviewer passes the changed interface.

The reviewer checks hierarchy, layout, copy, focus states, keyboard paths, responsive behavior, loading/error/empty states, and whether the rendered output matches the approved design. Static tests and source inspection do not replace the screenshot review.
