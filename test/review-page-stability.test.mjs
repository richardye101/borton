import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

const source = (path) => fs.readFile(new URL(path, import.meta.url), 'utf8');

const reviewFixture = Array.from({ length: 10 }, (_, index) => ({
  id: `review-${index + 1}`,
  merchant: `Fixture merchant ${index + 1}`,
  account: 'Daily spending',
  amountCents: 1000 + index,
  source: index % 2 ? 'receipt' : 'plaid',
}));

test('keeps the queue visible until a review is selected', async () => {
  const [inbox, queue, panel] = await Promise.all([
    source('../frontend/src/routes/Inbox.svelte'),
    source('../frontend/src/components/reviews/ReviewQueue.svelte'),
    source('../frontend/src/components/reviews/ReviewPanel.svelte'),
  ]);

  assert.equal(reviewFixture.length, 10);
  assert.match(inbox, /bind:selectedId/);
  assert.doesNotMatch(inbox, /selectedId = rows\[0\]\.id/);
  assert.match(inbox, /class:has-selection=\{selected\}/);
  assert.match(inbox, /\{#if selected\}/);
  assert.match(queue, /export let rows = \[\]/);
  assert.match(queue, /aria-current=\{row\.id === selectedId \? 'true' : undefined\}/);
  assert.match(panel, /\{#if row\}/);
  assert.match(panel, /dispatch\('back'/);
});

test('keeps proposal and confirmation flows explicit inside the selected review', async () => {
  const [inbox, form] = await Promise.all([
    source('../frontend/src/routes/Inbox.svelte'),
    source('../frontend/src/components/reviews/ReviewDecisionForm.svelte'),
  ]);

  assert.match(inbox, /on:propose/);
  assert.match(inbox, /on:confirm/);
  assert.match(form, /proposalId/);
  assert.match(form, /Choose a category before confirming/);
  assert.match(form, /confirmLabel/);
});

test('keeps Ignore available for open bank and legacy reviews', async () => {
  const panel = await source('../frontend/src/components/reviews/ReviewPanel.svelte');

  assert.match(panel, /\['receipt', 'plaid', 'legacy_import'\]\.includes\(row\.source\)/);
  assert.match(panel, /dispatch\('ignore', row\)/);
});

test('uses a reduced-motion-safe Svelte panel transition', async () => {
  const inbox = await source('../frontend/src/routes/Inbox.svelte');

  assert.match(inbox, /in:panelEnter/);
  assert.match(inbox, /out:panelExit/);
  assert.match(inbox, /prefers-reduced-motion: reduce/);
});

test('moves focus between the mobile queue and panel', async () => {
  const [inbox, queue, panel] = await Promise.all([
    source('../frontend/src/routes/Inbox.svelte'),
    source('../frontend/src/components/reviews/ReviewQueue.svelte'),
    source('../frontend/src/components/reviews/ReviewPanel.svelte'),
  ]);

  assert.match(inbox, /reviewPanel\?\.focusBack\(\)/);
  assert.match(inbox, /reviewQueue\?\.focusSelected\(\)/);
  assert.match(queue, /export function focusSelected\(\)/);
  assert.match(panel, /export function focusBack\(\)/);
});

test('keeps queued-page loads stable while confirmations settle', async () => {
  const helper = await import('../frontend/src/lib/review-page-stability.js');
  const stability = helper.createReviewPageStability();
  let offset = 0;
  let complete;
  const completion = new Promise((resolve) => { complete = resolve; });
  const pending = stability.trackCompletion(() => completion);
  const page = stability.loadPage((currentOffset) => ({ rows: reviewFixture.slice(currentOffset), total: reviewFixture.length }), () => offset);

  offset = 5;
  complete();
  await pending;

  assert.deepEqual(await page, { rows: reviewFixture.slice(5), total: reviewFixture.length });
});

test('uses the focused inbox for open Reviews and keeps the selected row stable', async () => {
  const reviews = await source('../frontend/src/routes/Reviews.svelte');

  assert.match(reviews, /import Inbox from '\.\/Inbox\.svelte'/);
  assert.match(reviews, /rows=\{openRows\}/);
  assert.match(reviews, /onConfirm=\{onConfirm\}/);
});

test('keeps a receipt deep link selected while review rows are still loading', async () => {
  const inbox = await source('../frontend/src/routes/Inbox.svelte');

  assert.match(inbox, /if \(selectedId && rows\.length && !rows\.some\(\(row\) => row\.id === selectedId\)\)/);
});

test('shows terminal receipt failures in the active panel with an ignore action', async () => {
  const [reviews, panel] = await Promise.all([
    source('../frontend/src/routes/Reviews.svelte'),
    source('../frontend/src/components/reviews/ReviewPanel.svelte'),
  ]);

  assert.match(reviews, /Receipt queue:/);
  assert.match(reviews, /\$: openRows = rows;/);
  assert.match(panel, /\{#if row\.status === 'failed'\}[\s\S]*dispatch\('ignore', row\)[\s\S]*\{\/if\}\s*\{:else\}/);
});

test('returns to the mobile queue after the focused review panel closes', async () => {
  const inbox = await source('../frontend/src/routes/Inbox.svelte');

  assert.match(inbox, /on:back=\{closeMobilePanel\}/);
  assert.match(inbox, /reviewQueue\?\.focusSelected\(\)/);
});

test('moves focus into the replacement active panel after completing a review', async () => {
  const [inbox, panel] = await Promise.all([
    source('../frontend/src/routes/Inbox.svelte'),
    source('../frontend/src/components/reviews/ReviewPanel.svelte'),
  ]);

  assert.match(inbox, /await tick\(\);\s*reviewPanel\?\.focusPanel\(\)/);
  assert.match(panel, /export function focusPanel\(\)/);
  assert.match(panel, /tabindex="-1"/);
});

test('shows the transaction date in the review queue and active panel', async () => {
  const [queue, panel] = await Promise.all([
    source('../frontend/src/components/reviews/ReviewQueue.svelte'),
    source('../frontend/src/components/reviews/ReviewPanel.svelte'),
  ]);

  assert.match(queue, /\{row\.date\}/);
  assert.match(panel, /\{row\.date\}/);
});

test('shows the OCR receipt crop and provides an accessible full-size preview', async () => {
  const panel = await source('../frontend/src/components/reviews/ReviewPanel.svelte');

  assert.match(panel, /row\.image\?\.available/);
  assert.match(panel, /\/api\/receipts\/\$\{encodeURIComponent\(row\.id\)\}\/image/);
  assert.match(panel, /OCR crop/);
  assert.match(panel, /View full-size crop/);
  assert.match(panel, /on:error=\{onReceiptImageError\}/);
  assert.match(panel, /Could not load the receipt image\./);
  assert.match(panel, />Try again<\/button>/);
  assert.match(panel, /receiptImageRetry \+= 1/);
  assert.match(panel, /on:close=\{restoreReceiptFocus\}/);
});
