# Web AI Queue Design

## Intent

Make every web-initiated AI task durable, serialized, observable, and retryable so a Gemini or Groq rate limit never loses an expense, message, transcription, or review suggestion.

## Goals

- One persistent queue for web chat, receipt extraction, audio transcription, category suggestions, and review proposals.
- At most one provider request at a time across the web service.
- Retry rate limits, timeouts, connection failures, and 5xx responses with provider `Retry-After` respected.
- Preserve user inputs and binary uploads across service restarts until each job settles.
- Use Groq when the task and configured model support it; fall back to Gemini for retryable text failures. Keep image extraction on Gemini because the current Groq adapter is text-only.
- Expose queued, running, retrying, completed, and failed jobs to the browser without exposing secrets or raw provider errors.

## Non-goals

- Change Telegram's separate durable retry queue.
- Send receipt images to Groq without a configured vision-capable adapter.
- Automatically submit or modify an Actual transaction.
- Add a database or a worker service.

## Approaches

1. Keep separate queue implementations and patch the direct receipt path. Smallest immediate patch, but retry rules, persistence, and provider routing remain inconsistent.
2. Add a generic durable web AI queue with typed jobs and file-backed artifacts. Selected. It consolidates scheduling and retry policy while each task retains its existing business validation.
3. Build one cross-service queue shared by web and Telegram. Rejected for this first pass: it needs inter-process locking and changes the working Telegram flow.

## Design

`web-ai-queue.mjs` owns a versioned JSON job ledger and a private artifact directory. Jobs carry a type, priority, attempt count, next run time, safe payload metadata, and public result/error fields. Receipt and audio bytes are stored in 0600 artifacts and referenced by job ID; text payloads remain in the ledger. Jobs that were running at shutdown return to the retry state.

The queue runs one job at a time. Interactive receipt, chat, and transcription jobs run before background category and review-proposal jobs. Retryable provider failures use an exponential floor of one minute, honor `retryAfterMs`, and retain jobs for 24 hours. Validation failures and malformed provider output fail permanently. Completed and failed history is bounded, and settlement deletes the private artifact.

A web AI router exposes typed handlers. Text tasks attempt the configured Groq chat route first when it supports their task, then Gemini on a retryable Groq failure. Gemini remains the only receipt-image route. Transcription keeps its configured Groq-or-Gemini implementation. Provider adapters must preserve existing schemas and validation; the queue chooses a provider, it does not bypass task-specific parsing.

`web-app.mjs` changes asynchronous AI endpoints to enqueue jobs and return a job descriptor. A job-status endpoint lets the Svelte client poll until completion, then apply the existing extracted rows, transcript, chat message, category suggestion, or review proposal. Existing Actual write endpoints remain synchronous and unchanged.

## Constraints

- Node ESM and built-in Node modules only.
- Store artifacts under the existing private web data directory with mode 0600.
- Never persist API keys, headers, raw provider response bodies, or full stacks.
- Keep receipt and transaction writes behind the existing explicit review/confirmation paths.
- Keep current public validation messages where possible; provider errors become concise status text.
