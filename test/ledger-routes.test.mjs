import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { compile } from 'svelte/compiler';
import { pathForRoute, routeFromPath } from '../frontend/src/lib/router.js';
import { createRouteState, routeTitle } from '../frontend/src/lib/routes.js';

test('routes ledger links and preserves summary filters in the browser URL', () => {
  assert.deepEqual(routeFromPath('/ledger'), { view: 'ledger', transactionId: '' });
  assert.equal(pathForRoute('ledger'), '/ledger');

  const browser = {
    location: { pathname: '/summary', search: '' },
    history: { pushState: (_state, _title, path) => {
      const [pathname, search = ''] = path.split('?');
      browser.location.pathname = pathname;
      browser.location.search = search ? `?${search}` : '';
    } },
    addEventListener() {},
    removeEventListener() {},
  };
  const state = createRouteState(browser, () => {});
  state.navigate('ledger', { filters: { start: '2026-10-01', accountId: 'cash' } });
  assert.equal(browser.location.pathname, '/ledger');
  assert.equal(browser.location.search, '?start=2026-10-01&accountId=cash');
});

test('financial routes compile around one shared transaction table', async () => {
  const root = new URL('../frontend/src/', import.meta.url);
  const read = (path) => fs.readFile(new URL(path, root), 'utf8');
  const [ledger, table, summary, accounts, categoryPlan, shared] = await Promise.all([
    read('routes/Ledger.svelte'),
    read('components/ledger/TransactionTable.svelte'),
    read('routes/Summary.svelte'),
    read('routes/Accounts.svelte'),
    read('routes/CategoryPlan.svelte'),
    read('routes/Shared.svelte'),
  ]);

  for (const [name, component] of [['Ledger', ledger], ['TransactionTable', table], ['Summary', summary], ['Accounts', accounts], ['CategoryPlan', categoryPlan], ['Shared', shared]]) {
    assert.equal(compile(component, { generate: 'client' }).warnings.length, 0, `${name} should compile without warnings`);
  }

  assert.match(ledger, /<TransactionTable/);
  assert.match(summary, /onOpenLedger/);
  assert.match(accounts, /<TransactionTable/);
  assert.match(table, /aria-label="Review later"/);
  assert.match(table, /purchase-group-select/);
  assert.match(table, /split-editor/);
  assert.match(table, /transaction-context/);
});
test('Home compiles as a non-editable dashboard', async () => {
  const root = new URL('../frontend/src/', import.meta.url);
  const home = await fs.readFile(new URL('routes/Home.svelte', root), 'utf8');

  assert.equal(compile(home, { generate: 'client' }).warnings.length, 0);
  assert.doesNotMatch(home, /Quick Add|split-editor|column-filters/);
});

test('Home lets people select a month, see its category breakdown, and continue to Ledger', async () => {
  const root = new URL('../frontend/src/', import.meta.url);
  const [home, css] = await Promise.all([
    fs.readFile(new URL('routes/Home.svelte', root), 'utf8'),
    fs.readFile(new URL('app.css', root), 'utf8'),
  ]);

  assert.match(home, /let selectedMonth = ''/);
  assert.match(home, /aria-pressed=\{selectedMonthData === row\}/);
  assert.match(home, /class="month-breakdown"/);
  assert.match(home, /on:click=\{\(\) => onOpenLedger\(selectedMonthData\.filters\)\}>View in Ledger<\/button>/);
  assert.match(css, /\.month-breakdown\{margin-top:1rem/);
  assert.match(css, /\.main > header\{display:flex/);
  assert.doesNotMatch(css, /\.main header\{display:flex/);
});

test('announces a route after its data load completes', async () => {
  const seen = [];
  const browser = {
    location: { pathname: '/home', search: '' },
    history: { pushState: (_state, _title, path) => { browser.location.pathname = path; } },
    addEventListener() {},
    removeEventListener() {},
  };
  const state = createRouteState(browser, async () => { seen.push('loaded'); }, (route) => { seen.push(`announced:${routeTitle(route.view)}`); });

  await state.navigate('ledger');

  assert.deepEqual(seen, ['loaded', 'announced:Ledger']);
  assert.equal(routeTitle('shared'), 'Shared');
});
