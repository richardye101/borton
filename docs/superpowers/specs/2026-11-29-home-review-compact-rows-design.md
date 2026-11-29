# Compact Home Review Queue

## Intent
Show fewer review items at once and let the owner enter an instruction without opening a disclosure. This addresses the crowded Home queue and the tall instruction form in the current rows.

## Goals
- Fetch 10 reviews per page instead of 20. All reviews remain available through pagination; this changes page size, not the 206-item total.
- Keep a single-line instruction field and a compact Suggest button visible in each actionable row.
- After a proposal exists, keep category, note, match, account, and split controls behind a “Review Suggestion” disclosure so unused forms do not make every row tall.
- Preserve owner confirmation, explicit match selection, retry safety, and the separate manual reminder action.
- At 320px, allow the input and button to stack without horizontal overflow.

## Approaches
- **10 per page (selected):** halves the current page while keeping navigation manageable.
- **5 per page:** makes the queue shorter, but requires about 42 pages for 206 items.

The owner selected 10 per page. The one-line instruction field is the compact row layout; the existing proposal form stays available only after a suggestion is ready.

## Non-goals
No queue prioritization, filtering, batch actions, or change to Actual write semantics.
