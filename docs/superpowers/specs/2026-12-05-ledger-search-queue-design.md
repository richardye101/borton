# Ledger Search and Receipt Queue Design

## Intent

Make it fast to find a transaction and safe to submit a receipt without waiting for an AI provider.

## Search

Replace the separate global field and column filters with one server-backed ledger query. Plain words match merchant, account, category, and notes. Optional terms narrow a field: `merchant:metro`, `account:scotia`, `category:transit`, `after:2026-11-01`, `before:2026-12-01`, and `amount:>20`.

Search updates after a short typing pause, shows the result count, and has one Clear action. The old per-column controls and submit button are removed so there is one source of truth.

## Receipt Queue

Receipt upload returns a job ID immediately. The interface confirms that the scan is queued and returns to normal work; it does not hold the page in a polling state or render temporary provider-rate-limit errors. A background status watcher applies successful extracted rows if the user remains on the add screen. Failed jobs remain visible through queue state and offer recovery without creating an Actual transaction.

## Constraints

- Keep Actual as the ledger source of truth.
- Do not send receipt images to the text-only Groq route.
- Preserve manual expense submission and explicit review boundaries.
- Use existing Node ESM, Svelte, and Node test tooling.