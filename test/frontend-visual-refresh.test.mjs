import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';

test('uses the refreshed application shell and visual tokens', async () => {
  const [app, css] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8'),
  ]);

  assert.match(app, /class="app-shell"/);
  assert.match(app, /class="workspace-nav"/);
  assert.match(css, /--borton-ink/);
  assert.match(css, /\.app-shell\{/);
  assert.match(css, /\.quick-add\{/);
  assert.match(css, /\.summary-total::before\{/);
  assert.match(css, /\.shared-person header strong\{/);
  assert.match(css, /\.transactions \.column-filters\{/);
  assert.match(css, /\.quick-add \.notes-field\{/);
  assert.match(app, /class="transaction-detail"/);
  assert.match(css, /\.transaction-detail-heading\{/);
});
