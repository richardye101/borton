import assert from 'node:assert/strict';
import test from 'node:test';
import { RetryableError } from '../retry-queue.mjs';
import { createWebAiRouter } from '../web-ai-router.mjs';

test('falls back from a retryable Groq chat failure to Gemini', async () => {
  const seen = [];
  const router = createWebAiRouter({
    groq: { chat: async () => { seen.push('groq'); throw new RetryableError('Groq HTTP 429.'); } },
    gemini: { chat: async () => { seen.push('gemini'); return { text: 'Ready' }; } },
  });
  assert.deepEqual(await router.handlers.chat({ payload: { text: 'hello' } }), { text: 'Ready' });
  assert.deepEqual(seen, ['groq', 'gemini']);
});

test('does not fall through after a permanent provider failure', async () => {
  const router = createWebAiRouter({
    groq: { chat: async () => { throw Error('Groq HTTP 401.'); } },
    gemini: { chat: async () => assert.fail('permanent failures must not fall through') },
  });
  await assert.rejects(router.handlers.chat({ payload: { text: 'hello' } }), /Groq HTTP 401/);
});

test('routes receipt images only to Gemini', async () => {
  const router = createWebAiRouter({
    groq: { receipt: async () => assert.fail('the text-only Groq adapter must not receive receipt images') },
    gemini: { receipt: async (job) => ({ receipt: job.artifactPath }) },
  });
  assert.deepEqual(await router.handlers.receipt({ artifactPath: '/private/receipt.jpg' }), { receipt: '/private/receipt.jpg' });
});
