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
