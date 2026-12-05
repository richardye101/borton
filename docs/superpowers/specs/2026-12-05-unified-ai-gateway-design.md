# Unified AI Gateway Design

## Intent

Send every Borton AI request through one capability-aware gateway so provider selection, fallback, retries, and user-facing errors are consistent across the web app and Telegram bot.

## Goals

- Route receipt extraction, chat, transcription, category suggestions, review proposals, and Telegram agent calls through one gateway interface.
- Configure provider order and model names by request type without code changes.
- Keep receipt images on Gemini until a configured provider supports images.
- Prefer Groq for text and audio work when configured; use Gemini only after a retryable Groq failure.
- Preserve the web and Telegram durable queues. The gateway chooses a provider; queues keep ownership of scheduling, persistence, and delivery.
- Return task-specific busy errors. A review suggestion must never report a receipt-scanning failure.

## Non-Goals

- Add a provider service or a cross-process queue.
- Send receipt images to Groq without a vision-capable adapter.
- Change Actual write and confirmation flows.
- Persist provider credentials, raw responses, or stack traces.

## Approaches

1. Patch each direct Gemini call. Small diff, but provider policy drifts again. Rejected.
2. Add one shared gateway module used by the existing web and Telegram queues. Selected. It centralizes provider policy without replacing working delivery queues.
3. Add a new shared AI daemon. It would serialize calls across processes, but introduces a new service and failure mode without solving the reported routing defect. Rejected.

## Design

`ai-gateway.mjs` owns typed provider routing. Callers invoke it with a request type and task-specific adapter functions; only the gateway invokes Groq or Gemini adapters.

| Request type | Provider order |
| --- | --- |
| Receipt image | Gemini |
| Chat, category, review proposal, Telegram agent | Groq, then Gemini after a retryable failure |
| Transcription | Groq, then Gemini after a retryable failure |

The web queue and Telegram queue remain independent. Each passes work to the same gateway module, so they share provider rules and error normalization without introducing a daemon or cross-process state.

## Configuration

`config.json` defines ordered provider/model routes. A route can use any configured provider model and omitting a provider leaves it out of that route.

```json
{
  "ai": {
    "routes": {
      "receipt": [{ "provider": "gemini", "model": "gemini-flash-latest" }],
      "text": [
        { "provider": "groq", "model": "openai/gpt-oss-20b" },
        { "provider": "gemini", "model": "gemini-flash-latest" }
      ],
      "transcription": [
        { "provider": "groq", "model": "whisper-large-v3-turbo" },
        { "provider": "gemini", "model": "gemini-flash-latest" }
      ]
    }
  }
}
```

For now, Groq is first for every text and audio route. The gateway rejects an image route that names a text-only provider.

The gateway classifies retryable rate limits, timeouts, connection failures, and 5xx responses. It retains provider retry timing for the owning queue. Permanent failures stop immediately. Task wrappers supply concise task-specific busy messages.

Existing web call sites that currently call Gemini directly, including review proposals and category suggestions, become gateway calls. The Telegram agent generator becomes a gateway call with the same tool and response contract it has today.

## Verification

- Unit tests cover provider selection, retryable fallback, permanent-failure stop, task-specific busy messages, and Gemini-only receipt routing.
- Web and Telegram call-site tests prove no provider adapter bypasses the gateway.
- A deployed review proposal is exercised against the configured Groq provider; receipt scanning remains a Gemini-only queued job.
