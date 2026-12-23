import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { compile } from 'svelte/compiler';

const root = new URL('../frontend/src/', import.meta.url);

async function source(path) {
  return fs.readFile(new URL(path, root), 'utf8');
}

test('supporting workflow routes compile with their real controls', async () => {
  const routes = await Promise.all([
    source('routes/Reviews.svelte'),
    source('routes/Connections.svelte'),
    source('routes/Add.svelte'),
    source('routes/Check.svelte'),
  ]);

  for (const [name, component] of [['Reviews', routes[0]], ['Connections', routes[1]], ['Add', routes[2]], ['Check', routes[3]]]) {
    const result = compile(component, { generate: 'client' });
    assert.equal(result.warnings.length, 0, `${name} should compile without warnings`);
  }

  assert.match(routes[0], /accept="image\/jpeg,image\/png,image\/webp,image\/heic,image\/heif"/);
  assert.match(routes[0], /Add Receipts/);
  assert.match(routes[1], /Don't import/);
  assert.match(routes[1], /Sync now/);
  assert.match(routes[2], /Save expenses/);
  assert.match(routes[3], /Read receipt/);
  assert.match(routes[3], /Add in Chat/);
});

test('makes repeated and destructive review actions clear and keyboard-safe', async () => {
  const [app, reviews, connections, transactions, css] = await Promise.all([
    source('App.svelte'),
    source('routes/Reviews.svelte'),
    source('routes/Connections.svelte'),
    source('components/ledger/TransactionTable.svelte'),
    source('app.css'),
  ]);

  assert.match(reviews, /import \{ Camera \} from '@lucide\/svelte';/);
  assert.match(reviews, /<div class="reviews-heading"><div><h1>Reviews<\/h1><p>[^<]*<\/p><\/div><div class="reviews-heading-actions"><label class="receipt-upload"><Camera aria-hidden="true" size=\{20\} strokeWidth=\{2\.5\}/);
  assert.match(reviews, /type="file"[^>]*multiple[^>]*disabled=\{uploading\}/);
  assert.doesNotMatch(reviews, /capture="environment"/);
  assert.match(reviews, /<div class="reviews-tools">[\s\S]*?<select bind:value={status}/);
  assert.match(reviews, /class="receipt-status" aria-live="polite"/);
  assert.match(app, /action === 'ignore' && !confirm\('Ignore this review\? It will remain in completed history\.'\)/);
  assert.match(app, /<span>Add Expense in Chat<\/span>/);
  assert.match(connections, /<button class="danger"/);
  assert.match(connections, /Save accounts<\/button><button class="danger"/);
  assert.match(transactions, /aria-label="Review later"[^>]*><svg/);
  assert.match(css, /\.cell-edit:focus-visible,\s*\.row-action:focus-visible\{[^}]*outline:/);
});

test('keeps refreshing staged receipts only while Reviews is open and preserves desktop focus', async () => {
  const [app, css] = await Promise.all([
    source('App.svelte'),
    source('app.css'),
  ]);

  assert.match(app, /let reviewRefreshTimer = null/);
  assert.match(app, /function scheduleReviewRefresh\(\)[\s\S]*?view !== 'reviews'[\s\S]*?setTimeout\(async \(\) => \{[\s\S]*?await loadReviews\(\)/);
  assert.match(app, /if \(next !== 'reviews'\) stopReviewRefresh\(\)/);
  assert.match(app, /if \(reviewRefreshTimer\) clearTimeout\(reviewRefreshTimer\)/);
  assert.match(css, /\.cell-edit:hover\{[^}]*\}\.cell-edit:focus-visible,\s*\.row-action:focus-visible\{[^}]*outline:[\s\S]*\}\s*$/);
});

test('chat and receipt overlays compile with keyboard-safe controls', async () => {
  const [drawer, preview] = await Promise.all([
    source('components/ChatDrawer.svelte'),
    source('components/ReceiptPreview.svelte'),
  ]);

  for (const [name, component] of [['ChatDrawer', drawer], ['ReceiptPreview', preview]]) {
    const result = compile(component, { generate: 'client' });
    assert.equal(result.warnings.length, 0, `${name} should compile without warnings`);
  }

  assert.match(drawer, /type="button"/);
  assert.match(drawer, /aria-label="Close chat"/);
  assert.match(drawer, /aria-label="Preview receipt"/);
  assert.match(preview, /<dialog/);
  assert.match(preview, /aria-label="Close receipt preview"/);
});

test('shared overlays use native modal lifecycle controls and visible receipt labels', async () => {
  const [app, drawer, preview] = await Promise.all([
    source('App.svelte'),
    source('components/ChatDrawer.svelte'),
    source('components/ReceiptPreview.svelte'),
  ]);

  for (const component of [drawer, preview]) {
    assert.match(component, /onMount\(\(\) => dialog\.showModal\(\)\)/);
    assert.match(component, /on:close=\{onClose\}/);
    assert.match(component, /on:click=\{closeOnBackdrop\}/);
  }

  assert.match(app, /reviewLaterDialog\?\.showModal\(\)/);
  assert.match(app, /on:close=\{closeReviewLater\}/);
  assert.match(app, /<label for="login-password">Password<input id="login-password"/);
  assert.match(drawer, /<label class="chat-photo" for="chat-receipt">[\s\S]*?Upload receipt/);
});
