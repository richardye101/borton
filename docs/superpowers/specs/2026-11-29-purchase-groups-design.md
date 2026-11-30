# Purchase Groups

## Intent

Keep related transactions as separate Actual records while linking them to one purchase in Borton.

## Goals

- Select two to fifty existing expense transactions on Home and create a group without merging or hiding any transaction.
- Choose one shared category and enter a 1–1000 character shared comment. Apply the category to each selected Actual transaction and store the comment and membership in Borton.
- Show each transaction separately with a visible group marker and the shared comment. Leave Actual Notes untouched.
- Before writing to Actual, show each selected transaction’s current category and the new shared category, then require an explicit **Group & Apply Category** action.
- Validate that every selected transaction still exists, is an eligible expense, and is not already grouped. Do not group split or shared-debt transactions.
- If a category update fails, restore categories already changed where possible, do not report a completed group, and surface any rollback failure.
- Allow ungrouping only after confirming that the Borton group comment and membership will be removed; leave Actual transactions and categories as they are.

## Approach

Use row selection in the existing Home transaction table. Store group membership and comment in Borton’s existing local metadata-storage pattern; keep Actual as the source of truth for transaction records and categories. Do not add a new page or backend service.

## Interaction

Select at least two and no more than fifty eligible rows, choose a category and write a shared comment, review each member’s current category and the new shared category, then confirm **Group & Apply Category**. The group comment appears with each member in Borton, separately from its Actual Note. A member already in a group cannot be selected for another group. Ungrouping requires confirmation that the Borton association and shared comment will be removed; Actual categories and Notes remain unchanged. To change a group’s comment or category, ungroup it and create it again.

## Non-goals

- Combining transactions or creating a synthetic Actual transaction.
- Copying the shared comment into Actual Notes.
- Automatic grouping, group editing, or a separate Purchases page.
- Replacing or rebuilding the backend.