# Unified AI Gateway Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route every web and Telegram AI request through one configurable provider gateway.

**Architecture:** A shared gateway owns configured provider/model ordering, capability checks, retryable fallback, and task-specific busy errors. Web and Telegram retain their own durable queues and invoke the shared gateway instead of their own Gemini or Groq selection.

**Tech Stack:** Node.js ESM, existing Groq and Gemini adapters, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-05-unified-ai-gateway-design.md`

## Global Constraints

- Provider/model order is configured by route in `config.json`.
- Groq is first for text and audio routes; receipt images remain Gemini-only.
- The gateway rejects a text-only provider configured for an image route.
- Do not add a service, database, or cross-process queue.
- Preserve explicit Actual review and confirmation flows.
- Never persist credentials, raw provider responses, or stacks.

## Review Focus

- A Groq 429 must fall through to the configured Gemini model for text work. Task 1.
- A Gemini 429 for a review proposal must report a review-suggestion busy error, never a receipt error. Task 2.
- Receipt image routes must not invoke Groq even when configured first by mistake. Task 1.
- A missing provider credential must skip that provider and try the next configured route. Task 1.
- Telegram tool calls must retain their current structured response contract after moving behind the gateway. Task 3.

---

### Task 1: Configurable Provider Gateway

**Files:**
- Create: `ai-gateway.mjs`
- Create: `test/ai-gateway.test.mjs`
- Modify: `agent.mjs:25-157`
- Modify: `config.example.json`

**Interfaces:**
- Produces `createAiGateway({ routes, providers })` with `run(type, request)`.
- `routes[type]` is an ordered `{ provider, model }[]` list.
- Provider adapters expose typed methods for receipt image extraction, structured text generation, agent/tool generation, and transcription.

- [ ] **Step 1: Write failing gateway tests**

Cover Groq-first text routing, retryable fallback to Gemini, immediate stop on a permanent failure, configured model forwarding, missing-provider skip, and Gemini-only receipt routing.

- [ ] **Step 2: Run the new test file**

Run: `node --test test/ai-gateway.test.mjs`

Expected: FAIL because the gateway module does not exist.

- [ ] **Step 3: Implement the gateway and provider adapters**

Create `createAiGateway({ routes, providers })`; it validates route capability before dispatch, calls providers in configured order, retries only through the next provider after a `RetryableError`, and returns task-specific error messages. Refactor the existing Groq and Gemini adapters to accept the configured model for each call rather than closing over one model.

- [ ] **Step 4: Add documented defaults**

Add `ai.routes` to `config.example.json`: Gemini for `receipt`; Groq then Gemini for `text` and `transcription`.

- [ ] **Step 5: Run focused tests**

Run: `node --test test/ai-gateway.test.mjs test/web-ai-router.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit**

Use the selective commit helper with subject `feat: add configurable AI gateway`.

### Task 2: Route Every Web AI Request Through the Gateway

**Files:**
- Modify: `web.mjs:39-100`
- Modify: `web-ai-router.mjs:1-20`
- Modify: `test/web-ai-router.test.mjs`
- Modify: `test/review-service.test.mjs`

**Interfaces:**
- Consumes `createAiGateway` from Task 1.
- Produces gateway-backed receipt, chat, transcription, category, and review handlers.

- [ ] **Step 1: Write failing web routing tests**

Assert category and review handlers invoke the text route, receipts invoke the receipt route, and a text-route rate limit reports a suggestion-specific busy message.

- [ ] **Step 2: Run focused tests**

Run: `node --test test/web-ai-router.test.mjs test/review-service.test.mjs`

Expected: FAIL because category and review suggestions still invoke the direct Gemini helper.

- [ ] **Step 3: Replace direct provider calls in `web.mjs`**

Build provider adapters once, construct the shared gateway from `cfg.ai.routes`, and route every web AI handler through it. Remove the receipt-specific error rewrite from the generic generation path.

- [ ] **Step 4: Run focused tests**

Run: `node --test test/web-ai-router.test.mjs test/review-service.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

Use the selective commit helper with subject `refactor: route web AI through gateway`.

### Task 3: Route Telegram Through the Same Gateway

**Files:**
- Modify: `bot.mjs:25-90,726-740`
- Modify: `test/agent.test.mjs`
- Modify: `test/retry-queue.test.mjs`

**Interfaces:**
- Consumes the configured `createAiGateway` from Task 1.
- Produces the existing agent generation contract through the `text` route.

- [ ] **Step 1: Write failing Telegram gateway tests**

Assert the agent receives a structured tool-response payload through the gateway and that a retryable Groq error falls back to Gemini without losing queued message state.

- [ ] **Step 2: Run focused tests**

Run: `node --test test/agent.test.mjs test/retry-queue.test.mjs`

Expected: FAIL because Telegram selects its provider directly.

- [ ] **Step 3: Replace direct Telegram provider selection**

Construct the same route configuration and provider adapters used by the web service, then inject the gateway-backed agent generator. Preserve the current Telegram queue and its retry behavior.

- [ ] **Step 4: Run focused tests**

Run: `node --test test/agent.test.mjs test/retry-queue.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

Use the selective commit helper with subject `refactor: route Telegram AI through gateway`.

### Task 4: End-to-End Configuration and Deployment Verification

**Files:**
- Modify: `README.md:provider configuration section`
- Test: `test/ai-gateway.test.mjs`

**Interfaces:**
- Documents the `ai.routes` model/provider configuration and configured defaults.

- [ ] **Step 1: Document route configuration**

Explain the configured provider order, Groq-first text/audio default, Gemini-only receipt restriction, and fallback behavior without exposing credentials.

- [ ] **Step 2: Run full verification**

Run: `npm test && npm run build`

Expected: PASS.

- [ ] **Step 3: Deploy and exercise configured routes**

Deploy through the timer-based service. Exercise a text review proposal and confirm it settles through Groq; exercise a queued image receipt and confirm it remains Gemini-only.

- [ ] **Step 4: Commit**

Use the selective commit helper with subject `docs: configure AI provider routes`.

## Self-Review

- Configuration, routing, fallback, task-specific errors, web integration, Telegram integration, documentation, and deployment each have a task.
- Every configured route uses the same `{ provider, model }` shape.
- The review-focus conditions are covered by Tasks 1–3.
- The plan preserves the existing queues and adds no service, matching the selected design.
