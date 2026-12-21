import assert from 'node:assert/strict';
import test from 'node:test';
import * as agent from '../agent.mjs';
import { RetryableError } from '../retry-queue.mjs';

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const createGenerator = (fetchImpl, options = {}) => {
  assert.equal(typeof agent.createOpenAiGenerate, 'function');
  return agent.createOpenAiGenerate({
    baseUrl: 'http://ollama.local/v1',
    apiKey: 'ollama',
    model: 'gemma4:e2b',
    fetchImpl,
    ...options,
  });
};

test('sends local vision requests in the OpenAI-compatible format', async () => {
  const requests = [];
  const generate = createGenerator(async (url, options) => {
    requests.push({ url, options });
    return response({ choices: [{ message: { content: '{"receipts":[]}' } }] });
  });

  const result = await generate({
    system: 'Return only receipt JSON.',
    declarations: [],
    contents: [{ role: 'user', parts: [
      { text: 'Read this receipt.' },
      { inlineData: { mimeType: 'image/heic', data: Buffer.from('receipt').toString('base64') } },
    ] }],
    signal: AbortSignal.timeout(1_000),
  });

  assert.deepEqual(result, { role: 'model', parts: [{ text: '{"receipts":[]}' }] });
  assert.deepEqual(requests, [{
    url: 'http://ollama.local/v1/chat/completions',
    options: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ollama' },
      signal: requests[0].options.signal,
      body: JSON.stringify({
        model: 'gemma4:e2b',
        messages: [
          { role: 'system', content: 'Return only receipt JSON.' },
          { role: 'user', content: [
            { type: 'text', text: 'Read this receipt.' },
            { type: 'image_url', image_url: { url: 'data:image/heic;base64,cmVjZWlwdA==' } },
          ] },
        ],
        tools: [],
        tool_choice: 'none',
        think: false,
        max_tokens: 1024,
        options: { num_predict: 1024 },
      }),
    },
  }]);
});

test('rejects an incomplete local response as retryable', async () => {
  const generate = createGenerator(async () => response({ choices: [{}] }));

  await assert.rejects(
    generate({ system: '', declarations: [], contents: [], signal: AbortSignal.timeout(1_000) }),
    (error) => error instanceof RetryableError && /incomplete response/.test(error.message),
  );
});

test('treats unsupported tools as a fallbackable local-model failure', async () => {
  const generate = createGenerator(async () => response({ error: { message: 'does not support tools' } }, 400));

  await assert.rejects(
    generate({ system: '', declarations: [{ name: 'lookup', description: 'Look up data', parameters: { type: 'object', properties: {} } }], contents: [], signal: AbortSignal.timeout(1_000) }),
    (error) => error instanceof RetryableError && /does not support tools/.test(error.message),
  );
});

test('uses a bounded output budget when configured for a local agent', async () => {
  const requests = [];
  const generate = createGenerator(async (_url, options) => {
    requests.push(options);
    return response({ choices: [{ message: { content: 'LOCAL_OK' } }] });
  }, { numPredict: 256 });

  await generate({ system: '', declarations: [], contents: [], signal: AbortSignal.timeout(1_000) });
  assert.equal(JSON.parse(requests[0].body).options.num_predict, 256);
});

test('maps retryable local HTTP failures to RetryableError', async () => {
  const generate = createGenerator(async () => response({ error: { message: 'busy' } }, 503));

  await assert.rejects(
    generate({ system: '', declarations: [], contents: [], signal: AbortSignal.timeout(1_000) }),
    (error) => error instanceof RetryableError && /503/.test(error.message),
  );
});
