# Web AI Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run every web AI request through one durable, capability-aware queue with safe retries.

**Architecture:** A new `web-ai-queue.mjs` persists typed jobs and input artifacts, serializes provider calls, and exposes status/result records. A router dispatches each job through existing task validation and provider adapters; web routes and the Svelte client enqueue then poll instead of waiting on a provider request.

**Tech Stack:** Node.js ESM, built-in `node:fs`/`node:path`/`node:crypto`, Svelte, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-04-web-ai-queue-design.md`

## Global Constraints

- Web service only; do not change Telegram's durable retry queue.
- One in-flight AI provider request across the web service.
- Persist uploads as 0600 artifacts under the existing private web data directory; do not write binary data to JSON.
- Never persist credentials, provider bodies, or stacks.
- Receipt images use Gemini until a Groq vision adapter exists; text and audio use their configured eligible provider with a retryable fallback where one exists.
- Keep all Actual writes behind the current explicit submission/review confirmation paths.

## Review Focus

- Service restart while a receipt or audio artifact is processing restores the job and retains its artifact until settlement. Covered by Task 1.
- A `Retry-After` later than the backoff floor delays the next attempt until that later time. Covered by Task 1.
- A receipt-image job cannot be sent to the current text-only Groq adapter. Covered by Task 2.
- A repeated status poll exposes only safe status/result fields, never a payload, artifact path, or provider diagnostics. Covered by Task 3.
- A failed AI extraction never becomes an Actual write or auto-submitted expense. Covered by Task 3.

---

### Task 1: Durable Generic Queue

**Files:**
- Create: `web-ai-queue.mjs`
- Create: `test/web-ai-queue.test.mjs`
- Delete: `web-message-queue.mjs`
- Delete: `test/web-message-queue.test.mjs`

**Interfaces:**
- Produces `createWebAiQueue({ filePath, artifactDir, handlers, now? })` with `enqueue({ type, priority, payload, artifact? })`, `get(id)`, `list()`, `run()`, and `close()`.
- `handlers[type](job)` resolves to a JSON-safe public result or throws `RetryableError` for a retryable failure.

- [ ] **Step 1: Write failing queue tests**

Cover FIFO ordering within a priority, one-at-a-time execution, restart recovery of a running job, 24-hour retry cutoff, `retryAfterMs` precedence, 0600 artifact creation/deletion, and public records that omit payload/artifact fields.

- [ ] **Step 2: Run the queue test file to verify the missing module fails**

Run: `node --test test/web-ai-queue.test.mjs`
Expected: FAIL because `web-ai-queue.mjs` does not exist.

- [ ] **Step 3: Implement `createWebAiQueue`**

Persist a versioned ledger atomically, recover `running` jobs as retryable, schedule one eligible job at a time, and retain only bounded settled history. Write and remove binary artifacts only through queue-owned helpers.

- [ ] **Step 4: Run the queue test file**

Run: `node --test test/web-ai-queue.test.mjs`
Expected: PASS.

### Task 2: Typed AI Router

**Files:**
- Create: `web-ai-router.mjs`
- Create: `test/web-ai-router.test.mjs`
- Modify: `agent.mjs:25-157`
- Modify: `audio-transcriber.mjs:21-54`

**Interfaces:**
- Produces `createWebAiRouter({ gemini, groq, extractReceipt, transcribe, chat, suggestCategory, suggestReview })` whose handler map consumes queue jobs.
- Each handler declares an eligible provider set; receipt jobs are Gemini-only with the current adapters.

- [ ] **Step 1: Write failing router tests**

Assert a retryable eligible-provider failure uses the next eligible provider, a non-retryable failure does not fall through, and a receipt image uses Gemini even when Groq credentials exist.

- [ ] **Step 2: Run the router test file to verify it fails**

Run: `node --test test/web-ai-router.test.mjs`
Expected: FAIL because `web-ai-router.mjs` does not exist.

- [ ] **Step 3: Implement provider eligibility and fallback dispatch**

Expose the existing Gemini and Groq requests through injected task functions. Preserve each existing schema and result validator; do not make the router parse provider responses or add Groq vision support.

- [ ] **Step 4: Run the router test file**

Run: `node --test test/web-ai-router.test.mjs`
Expected: PASS.

### Task 3: Web-Service Integration

**Files:**
- Modify: `web.mjs:38-108`
- Modify: `web-app.mjs:5-59`
- Modify: `web-server.mjs:52-129`
- Modify: `frontend/src/App.svelte:622-716`
- Modify: `frontend/src/lib/api.js:1-13`
- Modify: `review-service.mjs:4-169`
- Delete: `receipt-review-queue.mjs`
- Delete: `category-suggestion-queue.mjs`
- Delete: `test/receipt-review-queue.test.mjs`
- Delete: `test/category-suggestion-queue.test.mjs`
- Modify: `test/web-app.test.mjs`
- Modify: `test/web-server.test.mjs`

**Interfaces:**
- Consumes `createWebAiQueue` and `createWebAiRouter` from Tasks 1–2.
- Produces `POST /api/ai/jobs` task-specific enqueue responses and `GET /api/ai/jobs/:id` safe status responses, while preserving the existing endpoint-specific authorization and input validation.

- [ ] **Step 1: Write failing web-flow tests**

Assert receipt extraction returns a queued job, job completion returns editable receipt rows without a write, chat/transcription/review requests enqueue their existing task payloads, and status endpoints never expose artifacts or provider details.

- [ ] **Step 2: Run the focused web tests to verify failure**

Run: `node --test test/web-app.test.mjs test/web-server.test.mjs`
Expected: FAIL because the queued status interface is absent.

- [ ] **Step 3: Route every web AI call through the generic queue**

Replace the three specialized web queues with typed queue jobs. Keep review-inbox rows as the source of truth for review state, use queue artifacts for browser receipt/audio uploads, and move Svelte’s direct receipt retry to status polling. Keep manual expense submission synchronous because it does not call AI.

- [ ] **Step 4: Run focused web-flow tests**

Run: `node --test test/web-ai-queue.test.mjs test/web-ai-router.test.mjs test/web-app.test.mjs test/web-server.test.mjs`
Expected: PASS.

### Task 4: Regression Verification

**Files:**
- Modify only files required by failures from Tasks 1–3.

- [ ] **Step 1: Run the project test suite**

Run: `npm test`
Expected: PASS with no failures.

- [ ] **Step 2: Build the Svelte client**

Run: `npm run build`
Expected: exit code 0.

- [ ] **Step 3: Commit**

Use the selective commit helper with subject `feat: queue web AI work`.
