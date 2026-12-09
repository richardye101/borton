import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('chat receipt attachment opens a dismissible image preview without removing it', async () => {
  const [app, drawer, preview, css] = await Promise.all([
    readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/src/components/ChatDrawer.svelte', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/src/components/ReceiptPreview.svelte', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /let receiptPreviewOpen = false;/);
  assert.match(app, /onPreview=\{\(\) => receiptPreviewOpen = true\}/);
  assert.match(drawer, /on:click=\{onPreview\}/);
  assert.match(drawer, /on:click\|stopPropagation=\{onRemoveReceipt\}/);
  assert.match(preview, /class="receipt-preview-modal"/);
  assert.match(drawer, /class="chat-input-wrap"/);
  assert.match(css, /width:min\(34rem,calc\(100vw - 2rem\)\)/);
  assert.match(css, /height:min\(70vh,calc\(100vh - 2rem\)\);min-width:0;min-height:0/);
  assert.match(css, /\.receipt-preview-modal img\{display:block;width:100%;height:100%/);
  assert.match(css, /@media\(hover:hover\)\{\.chat-input-wrap \.chat-attachment>\.secondary\{opacity:0/);
  assert.match(css, /\.chat-input-wrap\.with-receipt textarea\{min-height:7rem;padding:6\.15rem \.7rem \.65rem\}/);
});

test('renders compact connection mapping cards with a secondary disconnect action', async () => {
  const css = await readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.connections-page\{max-width:70rem/);
  assert.match(css, /\.connection-map>label\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(12rem,18rem\)/);
  assert.match(css, /\.connection-card>button\{justify-self:start/);
  assert.match(css, /\.connection-card header>div:last-child button:last-child\{background:transparent/);
});

test('keeps Plaid recovery copy owner-facing', async () => {
  const [app, connections] = await Promise.all([
    readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/src/routes/Connections.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(connections, /Reconnect \{connection\.institution\}/);
  assert.match(connections, /Your sign-in information changed\. Reconnect to continue importing\./);
  assert.doesNotMatch(connections, /connection\.lastError/);
  assert.match(app, /Could not connect to this bank\. Try again\./);
  assert.doesNotMatch(app, /error\.error_code \|\| 'PLAID_LINK_ERROR'/);
});

test('explains what disconnecting changes', async () => {
  const app = await readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /Disconnect \${connection\.institution}\? Imports will stop, but existing records will stay in Actual\./);
});

test('tracks the connection currently syncing without using the Link busy state', async () => {
  const [app, connections] = await Promise.all([
    readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/src/routes/Connections.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /let plaidSyncing = new Set\(\);/);
  assert.match(app, /if \(isPlaidSyncing\(connection\.id\)\) return;/);
  assert.match(app, /plaidSyncing = new Set\(plaidSyncing\)\.add\(connection\.id\);/);
  assert.doesNotMatch(app, /async function syncPlaid\(connection\) \{ try \{ plaidBusy/);
  assert.match(connections, /disabled=\{isSyncing\(connection\.id\) \|\| !connection\.accounts\.some\(\(account\) => account\.actualAccountId\)\}/);
  assert.match(connections, /on:click=\{\(\) => onSaveMapping\(connection\)\} disabled=\{isSyncing\(connection\.id\)\}/);
});
