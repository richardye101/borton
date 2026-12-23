import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmmyReceiptExtractor, createReceiptExtractor } from '../receipt-extractor.mjs';

test('extracts JPEG and HEIC images with the shared multi-receipt request', async () => {
  const calls = [];
  const extractor = createReceiptExtractor({
    generate: async (parts, schema) => {
      calls.push({ parts, schema });
      return { receipts: [{ merchant: 'Corner Store', date: '2026-10-24', total: 12.34, currency: 'CAD', tax: 1.61, card_last4: '1234', line_items: ['Milk'] }] };
    },
  });

  const result = await extractor.extractImage(Buffer.from('receipt'), 'image/heic');

  assert.equal(result.receipts[0].merchant, 'Corner Store');
  assert.equal(calls.length, 1);
  assert.match(calls[0].parts[0].text, /every separate purchase receipt/i);
  assert.equal(calls[0].parts[1].inlineData.mimeType, 'image/heic');
  assert.equal(calls[0].parts[1].inlineData.data, Buffer.from('receipt').toString('base64'));
  assert.equal(calls[0].schema.properties.receipts.type, 'ARRAY');
});

test('rejects unsupported or oversized uploads before calling Gemini', async () => {
  let calls = 0;
  const extractor = createReceiptExtractor({ generate: async () => { calls += 1; return {}; } });

  await assert.rejects(() => extractor.extractImage(Buffer.from('receipt'), 'application/pdf'), /Unsupported image type/);
  await assert.rejects(() => extractor.extractImage(Buffer.alloc(10 * 1024 * 1024 + 1), 'image/jpeg'), /10 MB/);
  assert.equal(calls, 0);
});

test('waits five minutes for an Emmy OCR request by default', async () => {
  const originalTimeout = AbortSignal.timeout; const timeouts = [];
  AbortSignal.timeout = (milliseconds) => {
    timeouts.push(milliseconds);
    return new AbortController().signal;
  };
  try {
    const localExtract = createEmmyReceiptExtractor({
      url: 'http://emmy.test/extract',
      token: 'shared-token',
      fetchImpl: async (url, options) => options.method === 'POST'
        ? Response.json({ id: 'job-1' }, { status: 202 })
        : Response.json({ stage: 'ready', result: { receipts: [{ merchant: 'Local shop', total: 5 }] } }),
    });
    await localExtract(Buffer.from('receipt'), 'image/jpeg');
    assert.deepEqual(timeouts, [300_000, 300_000]);
  } finally {
    AbortSignal.timeout = originalTimeout;
  }
});

test('uses the Emmy job first and falls back to Gemini after a failed local job', async () => {
  const requests = []; const progress = []; let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    pollIntervalMs: 0,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (options.method === 'POST') return Response.json({ id: 'job-1' }, { status: 202 });
      return Response.json({ stage: 'failed', elapsedMs: 42, error: 'OCR failed.' });
    },
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [{ merchant: 'Gemini fallback', total: 12.34 }] }; },
  });

  const result = await extractor.extractImage(Buffer.from('receipt'), 'image/jpeg', { onProgress: (status) => progress.push(status) });

  assert.equal(result.receipts[0].merchant, 'Gemini fallback');
  assert.equal(geminiCalls, 1);
  assert.deepEqual(requests.map(({ url, options }) => [url, options.method, options.headers.Authorization]), [
    ['http://emmy.test/extract', 'POST', 'Bearer shared-token'],
    ['http://emmy.test/jobs/job-1', 'GET', 'Bearer shared-token'],
  ]);
  assert.deepEqual(progress, [{ stage: 'queued' }, { stage: 'failed', elapsedMs: 42 }]);
});

test('does not fall back from an Emmy request rejected as invalid', async () => {
  let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    fetchImpl: async () => new Response('', { status: 400 }),
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [] }; },
  });

  await assert.rejects(() => extractor.extractImage(Buffer.from('receipt'), 'image/jpeg'), /Emmy OCR HTTP 400/);
  assert.equal(geminiCalls, 0);
});

test('does not fall back when Emmy rejects a job poll as unauthorized', async () => {
  let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    pollIntervalMs: 0,
    fetchImpl: async (url, options) => options.method === 'POST'
      ? Response.json({ id: 'job-1' }, { status: 202 })
      : new Response('', { status: 401 }),
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [] }; },
  });

  await assert.rejects(() => extractor.extractImage(Buffer.from('receipt'), 'image/jpeg'), /Emmy OCR HTTP 401/);
  assert.equal(geminiCalls, 0);
});

test('uses a ready Emmy job result without sending the image to Gemini', async () => {
  let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    pollIntervalMs: 0,
    fetchImpl: async (url, options) => options.method === 'POST'
      ? Response.json({ id: 'job-1' }, { status: 202 })
      : Response.json({ stage: 'ready', elapsedMs: 14, result: { receipts: [{ merchant: 'Local shop', total: 5 }] } }),
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [] }; },
  });

  const result = await extractor.extractImage(Buffer.from('receipt'), 'image/png');

  assert.equal(result.receipts[0].merchant, 'Local shop');
  assert.equal(geminiCalls, 0);
});

test('falls back to Gemini when Emmy returns a malformed ready result', async () => {
  let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    pollIntervalMs: 0,
    fetchImpl: async (url, options) => options.method === 'POST'
      ? Response.json({ id: 'job-1' }, { status: 202 })
      : Response.json({ stage: 'ready', result: null }),
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [{ merchant: 'Gemini fallback', total: 5 }] }; },
  });

  const result = await extractor.extractImage(Buffer.from('receipt'), 'image/png');

  assert.equal(result.receipts[0].merchant, 'Gemini fallback');
  assert.equal(geminiCalls, 1);
});

test('falls back to Gemini when Emmy returns an incomplete receipt', async () => {
  let geminiCalls = 0;
  const localExtract = createEmmyReceiptExtractor({
    url: 'http://emmy.test/extract',
    token: 'shared-token',
    pollIntervalMs: 0,
    fetchImpl: async (url, options) => options.method === 'POST'
      ? Response.json({ id: 'job-1' }, { status: 202 })
      : Response.json({ stage: 'ready', result: { receipts: [{}] } }),
  });
  const extractor = createReceiptExtractor({
    localExtract,
    generate: async () => { geminiCalls += 1; return { receipts: [{ merchant: 'Gemini fallback', total: 5 }] }; },
  });

  const result = await extractor.extractImage(Buffer.from('receipt'), 'image/png');

  assert.equal(result.receipts[0].merchant, 'Gemini fallback');
  assert.equal(geminiCalls, 1);
});
