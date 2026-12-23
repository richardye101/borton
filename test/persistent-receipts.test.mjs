import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compile } from 'svelte/compiler';
import { createReviewInbox } from '../review-inbox.mjs';
import { createReviewService } from '../review-service.mjs';

import { createWebAuth } from '../web-auth.mjs';
import { createWebServer } from '../web-server.mjs';
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'borton-receipt-archive-'));

test('keeps receipt archive metadata safe while retaining private image bytes and retry control', () => {
  let time = 1_000;
  const directory = temp();
  const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => time });
  const staged = inbox.stageReceipt({ buffer: Buffer.from('private receipt'), mime: 'image/png' });
  inbox.updateReceiptProgress(staged.id, { stage: 'ready', elapsedMs: 420, startedAt: '2026-12-10T10:00:00Z', completedAt: '2026-12-10T10:00:01Z' });
  inbox.completeReceipt(staged.id, { merchant: 'Corner Store', date: '2026-12-10', total: 12.34, amountCents: 1234, card_last4: '4242', account: 'Visa', candidates: [{ id: 'actual-1', merchant: 'Corner Store', date: '2026-12-10', amountCents: -1234, confidence: 'strong', evidence: { sameAmount: true, merchant: 'exact' } }] });
  let retried = '';
  const reviews = createReviewService({ actual: {}, inbox, receiptQueue: { retry(id) { retried = id; return inbox.retryReceipt(id, '', time); } } });

  const receipt = reviews.receipts()[0];
  assert.deepEqual(receipt, {
    id: staged.id,
    status: 'match',
    stage: 'ready',
    uploadedAt: 1_000,
    updatedAt: 1_000,
    processing: { elapsedMs: 420, startedAt: '2026-12-10T10:00:00Z', completedAt: '2026-12-10T10:00:01Z' },
    extraction: { merchant: 'Corner Store', date: '2026-12-10', amountCents: 1234, cardLast4: '4242', account: 'Visa' },
    match: { candidates: [{ id: 'actual-1', merchant: 'Corner Store', date: '2026-12-10', amountCents: -1234, confidence: 'strong', evidence: { sameAmount: true, merchant: 'exact' } }] },
    image: { available: true },
  });
  assert.deepEqual(reviews.receiptImage({ id: staged.id }), { buffer: Buffer.from('private receipt'), mime: 'image/png' });
  assert.throws(() => reviews.retryReceipt(staged.id), /failed receipt/i);

  inbox.failReceipt(staged.id, 'OCR service unavailable.');
  reviews.retryReceipt({ id: staged.id });
  assert.equal(retried, staged.id);

  inbox.resolve(staged.id, { action: 'ignore', status: 'complete' });
  assert.deepEqual(reviews.receipts()[0].resolution, { action: 'ignore', transactionId: '', status: 'complete' });
  time += 7 * 86_400_000;
  inbox.cleanup();
  assert.deepEqual(reviews.receipts()[0].image, { available: false, expiredAt: time });
});

test('serves receipt images only through the authenticated archive endpoint', async () => {
  const directory = temp();
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  const login = auth.login('password');
  const server = createWebServer({
    auth,
    app: {
      receipts: async () => [{ id: 'receipt:one', image: { available: true } }],
      receiptImage: async ({ id }) => ({ buffer: Buffer.from(`private:${id}`), mime: 'image/png' }),
      retryReceipt: async ({ id }) => ({ id, status: 'retrying' }),
    },
    staticDir: directory,
    allowedRemote: ['127.0.0.1'],
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const cookie = login.cookie.split(';')[0];
  try {
    assert.equal((await fetch(`${origin}/api/receipts`)).status, 401);
    assert.deepEqual(await (await fetch(`${origin}/api/receipts`, { headers: { cookie } })).json(), [{ id: 'receipt:one', image: { available: true } }]);
    const image = await fetch(`${origin}/api/receipts/receipt%3Aone/image`, { headers: { cookie } });
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(await image.text(), 'private:receipt:one');
    assert.deepEqual(await (await fetch(`${origin}/api/receipts/receipt%3Aone/retry`, { method: 'POST', headers: { cookie, 'x-csrf-token': login.csrf, 'content-type': 'application/json' }, body: '{}' })).json(), { id: 'receipt:one', status: 'retrying' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('adds receipt scanning to the archive header and empty state without duplicating upload handling', async () => {
  const [app, router, routes, api, receiptPage, inbox] = await Promise.all([
    fs.promises.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.promises.readFile(new URL('../frontend/src/lib/router.js', import.meta.url), 'utf8'),
    fs.promises.readFile(new URL('../frontend/src/lib/routes.js', import.meta.url), 'utf8'),
    fs.promises.readFile(new URL('../frontend/src/lib/api-client.js', import.meta.url), 'utf8'),
    fs.promises.readFile(new URL('../frontend/src/routes/Receipts.svelte', import.meta.url), 'utf8'),
    fs.promises.readFile(new URL('../frontend/src/routes/Inbox.svelte', import.meta.url), 'utf8'),
  ]);
  compile(app, { generate: 'client' });
  compile(inbox, { generate: 'client' });
  compile(receiptPage, { generate: 'client' });

  assert.match(router, /'receipts'/);
  assert.match(routes, /\{ view: 'receipts', path: '\/receipts' \}/);
  assert.match(api, /\/api\/receipts/);
  assert.match(app, /import Receipts from '\.\/routes\/Receipts\.svelte'/);
  assert.match(receiptPage, /import \{ Camera, ExternalLink, RotateCcw \} from '@lucide\/svelte'/);
  assert.match(receiptPage, /export let uploading = false;/);
  assert.match(receiptPage, /export let onUpload;/);
  assert.match(receiptPage, /Add Receipts/g);
  assert.match(receiptPage, /<output class="receipt-queue-status" aria-live="polite">/);
  assert.match(receiptPage, /accept="image\/jpeg,image\/png,image\/webp,image\/heic,image\/heif" multiple disabled=\{uploading\} on:change=\{onUpload\}/);
  assert.doesNotMatch(receiptPage, /capture="environment"/);
  assert.match(app, /<Receipts rows=\{receiptsData\} error=\{receiptsError\} \{money\} uploading=\{reviewUploading\} onUpload=\{uploadReviewReceipts\} onRefresh=\{loadReceipts\} onRetry=\{retryReceipt\} \/>/);
  assert.match(receiptPage, /const imageUrl = \(row\) => `\/api\/receipts\/\$\{encodeURIComponent\(row\.id\)\}\/image`/);
  assert.match(receiptPage, /const uploadedAt = \(value\) =>/);
  assert.match(receiptPage, /Open in Reviews/);
  assert.match(receiptPage, /Retry OCR/);
  assert.match(receiptPage, /<dialog/);
  assert.match(receiptPage, /@media\(max-width:360px\)\{\.receipt-list>li\{grid-template-columns:5rem minmax\(0,1fr\);gap:\.65rem\}\}/);
  assert.match(receiptPage, /@media\(max-width:360px\)\{\.receipt-details dd\{font-size:\.85rem\}\}/);
  assert.match(receiptPage, /Receipt image for/);
  assert.match(receiptPage, /\/reviews\?receipt=\$\{encodeURIComponent\(row\.id\)\}/);
  assert.match(app, /reviewReceiptId = next === 'reviews' \? new URLSearchParams\(window\.location\.search\)\.get\('receipt'\) \|\| '' : ''/);
  assert.match(app, /if \(next === 'reviews' && reviewReceiptId\) reviewsStatus = 'open';/);
  assert.match(app, /selectedId=\{reviewReceiptId\}/);
  assert.match(inbox, /export let selectedId = ''/);
  assert.match(inbox, /void openLinkedReview\(\)/);
});
