import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { compile } from 'svelte/compiler';

const root = new URL('../frontend/src/', import.meta.url);

async function source(path) {
  return fs.readFile(new URL(path, root), 'utf8');
}

test('shared design components compile for desktop and compact navigation fixtures', async () => {
  const [shell, surface, tokens] = await Promise.all([
    source('lib/components/AppShell.svelte'),
    source('lib/components/SectionSurface.svelte'),
    source('lib/design/tokens.css'),
  ]);

  for (const [name, component] of [['AppShell', shell], ['SectionSurface', surface]]) {
    const result = compile(component, { generate: 'client' });
    assert.equal(result.warnings.length, 0, `${name} should compile without warnings`);
  }

  assert.match(shell, /<nav aria-label="Main navigation">/);
  assert.match(shell, /class="app-shell-account"/);
  assert.match(shell, /class="app-shell-mobile-nav"/);
  assert.match(surface, /<section/);
  assert.match(tokens, /--space-4:/);
  assert.match(tokens, /body\s*\{[^}]*font-family/);
  assert.match(tokens, /prefers-reduced-motion: no-preference/);
});

test('cutover removes styles for the replaced review queue', async () => {
  const css = await source('app.css');

  for (const selector of ['attention-list', 'attention-row', 'attention-review-form', 'attention-pagination', 'review-keyboard-hint', 'ai-suggestion']) {
    assert.doesNotMatch(css, new RegExp(`\\.${selector}\\b`));
  }
});


test('keeps Check Expense reachable in the mobile More menu and review changes instant with reduced motion', async () => {
  const [app, inbox] = await Promise.all([
    source('App.svelte'),
    source('routes/Inbox.svelte'),
  ]);

  assert.match(app, /class="mobile-more"[\s\S]*?pathForRoute\('check'\)[\s\S]*?>Check Expense<\/a>/);
  assert.match(inbox, /duration: reduced \? 0 : 350/);
  assert.match(inbox, /duration: reduced \? 0 : 150/);
});
test('reviews keep the selected panel readable on a phone', async () => {
  const inbox = await source('routes/Inbox.svelte');
  assert.match(inbox, /@media \(max-width: 48rem\).*?\.review-inbox-detail \{ display: none; \}.*?\.review-inbox\.mobile-panel-open \.review-inbox-detail \{ display: block; \}/);
});

test('uses labelled native amount and refresh controls that wrap in the Ledger toolbar', async () => {
  const [ledger, css] = await Promise.all([
    source('routes/Ledger.svelte'),
    source('app.css'),
  ]);

  assert.match(ledger, /aria-pressed=\{hideAmounts\}/);
  assert.match(ledger, /aria-label=\{hideAmounts \? 'Show amounts' : 'Hide amounts'\}/);
  assert.match(ledger, /<svg[^>]*aria-hidden="true"[\s\S]*?<path d="M2 12s3\.5-6 10-6 10 6 10 6-3\.5 6-10 6S2 12 2 12Z"/);
  assert.match(ledger, />Refresh<\/button>/);
  assert.match(css, /\.ledger-toolbar-actions\{margin-inline-start:auto/);
  assert.match(css, /@media\(max-width:760px\)\{\.ledger-toolbar-actions\{width:100%;justify-content:flex-end/);
});

test('keeps direct mobile routes compact and exposes the remaining navigation in More', async () => {
  const [app, css] = await Promise.all([
    source('App.svelte'),
    source('app.css'),
  ]);

  assert.match(app, /class="mobile-nav"[\s\S]*?pathForRoute\('home'\)[\s\S]*?pathForRoute\('ledger'\)[\s\S]*?pathForRoute\('reviews'\)/);
  assert.match(app, /<details class="mobile-more"[\s\S]*?<summary>More<\/summary>[\s\S]*?pathForRoute\('summary'\)[\s\S]*?pathForRoute\('connections'\)[\s\S]*?addExpenseInChat[\s\S]*?pathForRoute\('check'\)/);
  assert.match(css, /\.mobile-nav\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /\.mobile-more\[open\]\{display:block;grid-column:1\/-1;width:100%/);
  assert.match(css, /\.mobile-more-links\{display:grid;width:100%;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('limits chat drawer movement to users without a reduced-motion preference', async () => {
  const css = await source('app.css');

  assert.match(css, /@media\(prefers-reduced-motion:no-preference\)\{\.chat\{animation:chat-slide-in \.2s ease-out\}\}/);
});
