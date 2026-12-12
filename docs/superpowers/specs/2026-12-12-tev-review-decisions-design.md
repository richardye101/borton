# Tev Review Decisions Design

## Intent

Use Emmy’s tev System One model for fast constrained suggestions while leaving all financial decisions explicit.

## Behavior

- Category: choose only from Borton’s allowed categories; return choice, probability distribution, and confidence.
- Receipt match: return probability that a receipt and candidate transaction are the same purchase.
- Duplicate: return probability that a staged transaction duplicates an existing candidate.
- Display results as suggestions with confidence/probability. Never auto-import, merge, ignore, categorize, or write Actual.

## Integration

Use `POST http://10.88.111.32:11434/v1/systemone` with `model: tev1:0.8b`; model decisions are transient. Configure private endpoint through environment. On unavailable, malformed, timeout, or low confidence, preserve existing deterministic/Gemini behavior without an error visible to the owner.

## Verification

Mock System One contract, allowed-category bounds, response validation, fallback, no-write proof, and UI confidence display. Exercise category, receipt match, and duplicate decisions against the live Emmy endpoint before deployment.