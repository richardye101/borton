# Borton Development

## UI Review Gate

For any change that affects a visible web interface:

1. Build the app and run the relevant tests.
2. Launch a local signed-in fixture that uses no live budget data and reproduces the changed state with realistic data. A review flow must include an open proposal, populated controls, and any candidate choices; a list must include enough rows to expose scrolling and layout pressure.
3. Before showing a local UI preview or asking for review, open that exact fixture yourself, operate the changed controls, and inspect desktop and mobile screenshots. Fix every material issue you can see before handing it over.
4. Capture desktop (1365×768) and mobile (390×844) screenshots of every changed state.
5. Send the fixture URL, screenshots, changed behavior, and approved design to a separate UI reviewer agent. The reviewer must operate changed controls and keyboard paths in the fixture, not only inspect screenshots.
6. Fix every blocker or material usability finding. Capture new screenshots after the final UI edit.
7. Do not merge or deploy until the reviewer passes the changed interface.

The reviewer checks hierarchy, layout, copy, focus states, keyboard paths, responsive behavior, loading/error/empty states, and whether the rendered output matches the approved design. Static tests and source inspection do not replace the screenshot review.
