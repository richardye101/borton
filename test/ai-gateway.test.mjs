import assert from 'node:assert/strict';
import test from 'node:test';
import { RetryableError } from '../retry-queue.mjs';
import { createAiFallbackRoutes, createAiGateway, mergeAiRoutes } from '../ai-gateway.mjs';

const routes = {
  text: [{ provider: 'groq', model: 'groq-first' }, { provider: 'gemini', model: 'gemini-fallback' }],
  receipt: [{ provider: 'groq', model: 'text-only' }, { provider: 'gemini', model: 'gemini-vision' }],
};

test('uses the configured first provider and model', async () => {
  const calls = [];
  const gateway = createAiGateway({ routes, providers: { groq: { text: async (request, model) => { calls.push({ request, model }); return { provider: 'groq' }; } } } });
  assert.deepEqual(await gateway.run('text', { prompt: 'categorize this' }), { provider: 'groq' });
  assert.deepEqual(calls, [{ request: { prompt: 'categorize this' }, model: 'groq-first' }]);
});

test('falls back after a retryable provider failure', async () => {
  const calls = [];
  const gateway = createAiGateway({ routes, providers: {
    groq: { text: async () => { calls.push('groq'); throw new RetryableError('Groq HTTP 429.'); } },
    gemini: { text: async () => { calls.push('gemini'); return { provider: 'gemini' }; } },
  } });
  assert.deepEqual(await gateway.run('text', {}), { provider: 'gemini' });
  assert.deepEqual(calls, ['groq', 'gemini']);
});

test('does not fall back after a permanent provider failure', async () => {
  const gateway = createAiGateway({ routes, providers: {
    groq: { text: async () => { throw Error('Groq HTTP 401.'); } },
    gemini: { text: async () => assert.fail('must not call fallback after a permanent failure') },
  } });
  await assert.rejects(gateway.run('text', {}), /Groq HTTP 401/);
});

test('skips unavailable providers', async () => {
  const gateway = createAiGateway({ routes, providers: { gemini: { text: async () => ({ provider: 'gemini' }) } } });
  assert.deepEqual(await gateway.run('text', {}), { provider: 'gemini' });
});

test('keeps receipt images away from text-only providers', async () => {
  const gateway = createAiGateway({ routes, providers: {
    groq: { text: async () => assert.fail('receipt images must not use Groq text generation') },
    gemini: { receipt: async (_request, model) => ({ provider: 'gemini', model }) },
  } });
  assert.deepEqual(await gateway.run('receipt', { image: Buffer.from('image') }), { provider: 'gemini', model: 'gemini-vision' });
});

test('falls back after a rate-limit error from a provider adapter', async () => {
  const gateway = createAiGateway({ routes, providers: {
    groq: { text: async () => { throw Error('Groq HTTP 429.'); } },
    gemini: { text: async () => ({ provider: 'gemini' }) },
  } });
  assert.deepEqual(await gateway.run('text', {}), { provider: 'gemini' });
});

test('orders local Gemma after Groq text and Gemini receipt providers', async () => {
  const routes = createAiFallbackRoutes({
    groqModel: 'groq-first',
    geminiModels: ['gemini-first'],
    localModel: 'gemma4:e2b',
  });
  const calls = [];
  const gateway = createAiGateway({ routes, providers: {
    groq: { text: async () => { calls.push('groq'); throw new RetryableError('Groq HTTP 503.'); } },
    gemini: { receipt: async () => { calls.push('gemini'); throw new RetryableError('Gemini HTTP 503.'); } },
    openai: {
      text: async () => { calls.push('local text'); return { provider: 'openai' }; },
      receipt: async () => { calls.push('local receipt'); return { provider: 'openai' }; },
    },
  } });

  assert.deepEqual(await gateway.run('text', {}), { provider: 'openai' });
  assert.deepEqual(await gateway.run('receipt', {}), { provider: 'openai' });
  assert.deepEqual(calls, ['groq', 'local text', 'gemini', 'local receipt']);
});

test('does not change fallback routes without local configuration', () => {
  assert.deepEqual(createAiFallbackRoutes({
    groqModel: 'groq-first',
    geminiModels: ['gemini-first', 'gemini-second'],
  }), {
    text: [
      { provider: 'groq', model: 'groq-first' },
      { provider: 'gemini', model: 'gemini-first' },
      { provider: 'gemini', model: 'gemini-second' },
    ],
    receipt: [
      { provider: 'gemini', model: 'gemini-first' },
      { provider: 'gemini', model: 'gemini-second' },
    ],
  });
});

test('keeps default receipt routes when text routing is overridden', () => {
  assert.deepEqual(mergeAiRoutes({
    text: [{ provider: 'groq', model: 'groq-first' }],
    receipt: [{ provider: 'gemini', model: 'gemini-vision' }],
  }, {
    text: [{ provider: 'openai', model: 'qwen2.5:3b' }],
  }), {
    text: [{ provider: 'openai', model: 'qwen2.5:3b' }],
    receipt: [{ provider: 'gemini', model: 'gemini-vision' }],
  });
});
