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
  assert.match(routes[0], /Import with changes/);
  assert.match(routes[1], /Don't import/);
  assert.match(routes[1], /Sync now/);
  assert.match(routes[2], /Save expenses/);
  assert.match(routes[3], /Read receipt/);
  assert.match(routes[3], /Add in Chat/);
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
