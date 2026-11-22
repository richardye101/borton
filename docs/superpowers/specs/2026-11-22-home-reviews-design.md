# Home Reviews Design

## Intent

Make Borton Home the daily operating surface: transactions that need an explicit decision appear alongside the recent ledger, then become ordinary history once their work is complete. Reviews remains the place for completed review history and receipt intake.

## Job and audience

The private budget owner opens Home to see recent spending and clear any uncertainty before it is forgotten. The primary task is to understand each pending item, make the safest applicable decision, and see the result in the ledger without navigating to a separate inbox.

## Chosen approach

Home gains a `Needs attention` section above `Recent expenses`. It contains every open review with a plain-language reason, compact evidence, and only actions valid for that review type:

- Plaid candidate: show candidate transaction and evidence; offer Merge, Import separately, and Ignore.
- Imported separately: create the Actual transaction, retain an open review in `needs_categorization` state, and show the linked transaction on Home with a Needs attention marker until the owner saves an edit or category change.
- Receipt match: show the matched Actual transaction and offer Attach.
- Review later: show the linked transaction and reminder; offer Edit reminder and Mark done.

Recent transactions that have an unresolved linked review remain in their usual position and carry a concise textual marker. Selecting or editing them uses the existing editor. A successful transaction edit resolves `needs_categorization`; it does not resolve other review types incidentally.

The existing Reviews route becomes review history and receipt intake. Open items are not duplicated there once Home owns daily triage.

## Data and state

- Add persisted review status `needs_categorization` for a Plaid item imported separately.
- Persist the created Actual transaction ID in its review resolution.
- Treat `needs_categorization` as open in storage/listing and expose it through the existing reviews API.
- Add a narrow resolve-by-transaction path used only after a successful saved edit, so the marker cannot disappear before Actual accepts the change.
- Never alter Actual merely to create, display, or clear a review marker.

## Interaction and layout

- Use one quiet, full-width attention section above the ledger; no nested cards or decorative badges.
- Each row leads with merchant, account, amount, and a textual reason. Evidence is secondary and actions are adjacent to that evidence.
- The linked Recent expenses row uses `Needs attention` text with a restrained accent, not an icon-only signal.
- Keep the current table editor and its keyboard behavior. After save, refresh both transaction data and review state.
- On mobile, preserve the same ordering: attention before recent activity, with actions readable and touch-sized.

## Constraints

- Actual remains the source of truth for transactions.
- Existing confirmed merge, import, ignore, receipt attach, and manual reminder behavior remains explicit and auditable.
- No new dependency or storage system.
- Completed review history and receipt uploading remain reachable through Reviews.
- Visual mode: Operate. Neutral surfaces, clear hierarchy, useful text, no gratuitous visual treatment.

## Anti-goals

- No bulk actions in this iteration.
- No automatic categorization or automatic review resolution.
- No removal of the Reviews history/intake route.
