# Home Review Feed

## Intent

Keep the Home review queue visually consistent with the page and let Richard work through a stable batch without replacement rows appearing after each confirmation.

## Goals

- Use the existing `.card` surface treatment for Needs attention.
- Keep the first 10 open reviews visible until resolved.
- Append up to 10 additional reviews when Load more is selected.
- After every 5 successful Confirm or Mark Done actions, append up to 5 open reviews to replace completed rows.
- Keep unresolved rows in place and show the number loaded against the total open count.

## Approaches

- **Previous/Next pages:** rejected because changing pages hides unresolved rows and the request is for Load more.
- **Reload the first page after each completion:** rejected because it replaces the queue after every action; this is the current behavior.
- **Append and replenish in batches (selected):** keep existing open rows, append 10 on manual load, and append up to 5 after five successful completions. The existing offset/limit review API is sufficient; no backend or transaction behavior changes are needed.

## Interaction and constraints

- Only successful completions count toward the five-item refill. Failed actions leave the row in place and do not count.
- Confirm and Mark Done both count because both remove an item from the open queue.
- The automatic refill preserves the number of loaded rows the person had before those five completions, subject to remaining open reviews.
- Load more and automatic refill append without replacing unresolved rows. The count remains `loaded of total open`.
- Loading and errors use the existing queue status and error presentation. No new animation or dependency.

## Non-goals

- No prioritization, filtering, sorting, or API changes.
- No automatic Actual writes or changes to confirmation semantics.
- No push or deployment as part of this change.
