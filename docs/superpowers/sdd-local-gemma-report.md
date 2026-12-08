# Local Gemma Fallback Report

## Status

Added the OpenAI-compatible local Gemma fallback. Text requests try Groq, then local Gemma. Receipt requests try Gemini, then local Gemma. Transcription routes are unchanged.

The local provider reads `OPENAI_BASE_URL`, `OPENAI_API_KEY`, and `OPENAI_MODEL`. It sends `think: false` and `options: { "num_predict": 1024 }`, supports receipt image data URLs, and reports incomplete or retryable responses through the existing gateway behavior.

## Verification

- `node --test test/ai-gateway.test.mjs test/openai-provider.test.mjs` passed: 11 tests.
- `node --check agent.mjs && node --check ai-gateway.mjs && node --check bot.mjs && node --check web.mjs` passed.
- `npm run build` passed.

## Concerns

No live request was sent to the local provider. The focused tests use mocked provider responses.
