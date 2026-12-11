# Persistent Receipts Page Design

## Intent

Make receipt intake a persistent, inspectable workspace rather than a transient status line in Reviews.

## Design

Add a first-class **Receipts** destination in desktop and mobile navigation.

The page shows every uploaded receipt through its private Borton retention window:

- Photo thumbnail and full preview.
- Upload time, OCR stage, elapsed processing time, extracted merchant/date/total/card suffix.
- Proposed match, match confidence/evidence, and direct path to the linked review.
- Failed state with error and Retry.
- Settled state with action/result and remaining image-retention time.

Receipts remain stored only in Borton. After seven days from settlement, remove image bytes but retain the receipt’s extraction and audit metadata as an image-expired history row.

Reviews stays focused on bank/import decisions. Receipt items link into Reviews for the explicit final action.

## Constraints

Keep existing receipt queue, private bytes, OCR service, APIs, and confirmation behavior. Add no external UI dependency. Use keyboard-accessible thumbnails/previews and mobile rows.

## Verification

Fixture covers queued, OCR, structuring, validating, ready, failed, matched, unmatched, settled, image-expired, preview, Retry, linked-review navigation, desktop, 390px, and 320px.