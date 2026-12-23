import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { request } from '../frontend/src/lib/api.js';
import { pathForRoute, routeFromPath } from '../frontend/src/lib/router.js';
import * as router from '../frontend/src/lib/router.js';

test('reports an empty API response without exposing a JSON parse error', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 502, statusText: 'Bad Gateway' });
  try {
    await assert.rejects(() => request('/api/transcribe', { method: 'POST' }), /empty response/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('routes Connections as a first-class page', () => {
  assert.deepEqual(routeFromPath('/connections'), { view: 'connections', transactionId: '' });
  assert.equal(pathForRoute('connections'), '/connections');
});

test('routes Accounts as a first-class page with live balance data', async () => {
  assert.deepEqual(routeFromPath('/accounts'), { view: 'accounts', transactionId: '' });
  assert.equal(pathForRoute('accounts'), '/accounts');
  const [app, api, route] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/lib/api-client.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Accounts.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function loadAccounts\(\)/);
  assert.match(app, /import Accounts from '\.\/routes\/Accounts\.svelte'/);
  assert.match(api, /\/api\/accounts/);
  assert.match(route, /class="accounts-page"/);
});

test('routes Category Plan as a first-class page backed by Actual budgets', async () => {
  assert.deepEqual(routeFromPath('/categories'), { view: 'categories', transactionId: '' });
  assert.equal(pathForRoute('categories'), '/categories');
  const [app, api, route] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/lib/api-client.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/CategoryPlan.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /import CategoryPlan from '\.\/routes\/CategoryPlan\.svelte'/);
  assert.match(api, /\/api\/category-plan\?month=/);
  assert.match(route, /class="category-plan-page"/);
  assert.match(route, /Loading category plan…/);
});

test('routes an account to its dedicated detail page', () => {
  assert.deepEqual(routeFromPath('/accounts/cash-1'), { view: 'accounts', transactionId: '', accountId: 'cash-1' });
  assert.equal(pathForRoute('accounts', '', 'cash-1'), '/accounts/cash-1');
});

test('loads an account detail page with its reusable ledger', async () => {
  const [app, api, route] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/lib/api-client.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Accounts.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function loadAccountDetail\(accountId\)/);
  assert.match(api, /\/api\/transactions\?accountId=/);
  assert.match(route, /class="account-detail"/);
  assert.match(route, /<TransactionTable/);
  assert.match(route, /source="account"/);
});

test('routes Reviews as a first-class page', () => {
  assert.deepEqual(routeFromPath('/reviews'), { view: 'reviews', transactionId: '' });
  assert.equal(pathForRoute('reviews'), '/reviews');
});

test('keeps the Home review endpoint available for the dashboard banner', async () => {
  const api = await fs.readFile(new URL('../frontend/src/lib/api-client.js', import.meta.url), 'utf8');

  assert.match(api, /\/api\/reviews\?status=open&offset=\$\{offset\}&limit=\$\{limit\}&paged=true/);
});

test('gives shared balances a proportional visual comparison', async () => {
  const [app, route] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Shared.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function sharedBalancePercent\(balanceCents\)/);
  assert.match(route, /class="shared-balance-rail"/);
});

test('routes a transaction to its dedicated detail page', () => {
  assert.deepEqual(routeFromPath('/transactions/txn-42'), { view: 'transaction', transactionId: 'txn-42' });
  assert.equal(pathForRoute('transaction', 'txn-42'), '/transactions/txn-42');
});

test('renders transaction and category routes outside the application shell', async () => {
  const [app, transactionRoute, categoryPlanRoute] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/TransactionRoute.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/CategoryPlan.svelte', import.meta.url), 'utf8'),
  ]);

  assert.match(app, /import TransactionRoute/);
  assert.match(app, /import CategoryPlan/);
  assert.doesNotMatch(app, /class="transaction-detail"/);
  assert.doesNotMatch(app, /class="category-plan-page"/);
  assert.match(transactionRoute, /class="transaction-detail"/);
  assert.match(categoryPlanRoute, /class="category-plan-page"/);
});

test('explains a transaction split with its total and each recorded allocation', async () => {
  const [app, route] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/TransactionRoute.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function splitSharePercent\(share, totalCents\)/);
  assert.match(route, /Shared total/);
  assert.match(route, /Recorded allocation/);
});

test('offers item-level allocation fields when creating a shared expense', async () => {
  const [app, table] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/ledger/TransactionTable.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /let splitItems =/);
  assert.match(app, /function addSplitItem\(\)/);
  assert.match(table, /class="split-items"/);
  assert.match(app, /const items = splitItems\.length \? itemSplitPayload\(\) : null/);
});

test('opens a single scanned receipt in the item split editor after saving', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /function startReceiptItemSplit\(row, result\)/);
  assert.match(app, /row\.receiptItems/);
  assert.match(app, /splitItems = row\.receiptItems\.map/);
});

test('keeps mobile transaction amounts and actions on one line', async () => {
  const css = await fs.readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.transactions \.amount \.cell-edit\{[^}]*white-space:nowrap/);
  assert.match(css, /\.transactions \.row-actions\{[^}]*white-space:nowrap/);
  assert.match(css, /\.transactions thead\{display:none/);
  assert.match(css, /\.transactions tbody>tr\[id\^="transaction-"\]:not\(\.editing\)\{display:grid/);
  assert.match(css, /tbody>tr\[id\^="transaction-"\]:not\(\.editing\)>td:nth-child\(3\),\.transactions tbody>tr\[id\^="transaction-"\]:not\(\.editing\)>td:nth-child\(4\),\.transactions tbody>tr\[id\^="transaction-"\]:not\(\.editing\)>td:nth-child\(5\)\{display:none!important/);
});

test('uses a minimal SVG for the ledger edit action', async () => {
  const [table, css] = await Promise.all([
    fs.readFile(new URL('../frontend/src/components/ledger/TransactionTable.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8'),
  ]);
  assert.match(table, /aria-label="Edit expense"[^>]*><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"\/><\/svg><\/button>/);
  assert.match(css, /\.row-action svg\{[^}]*width:1rem[^}]*height:1rem/);
});

test('opens a saved expense in its dedicated detail page', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /function viewSavedTransaction\(\)[\s\S]*show\('transaction', \{ transactionId: editNotice\.transactionId \}\)/);
});
test('uses SPA navigation only for unmodified primary clicks', () => {
  assert.equal(typeof router.isUnmodifiedPrimaryClick, 'function');
  assert.equal(router.isUnmodifiedPrimaryClick({ button: 0 }), true);

  for (const event of [
    { button: 0, ctrlKey: true },
    { button: 0, metaKey: true },
    { button: 0, shiftKey: true },
    { button: 0, altKey: true },
    { button: 1 },
    { button: 2 }
  ]) {
    assert.equal(router.isUnmodifiedPrimaryClick(event), false);
  }
});

test('keeps Reviews actions out of the title area', async () => {
  const reviews = await fs.readFile(new URL('../frontend/src/routes/Reviews.svelte', import.meta.url), 'utf8');
  assert.match(reviews, /class="reviews-heading"/);
  assert.match(reviews, /class="reviews-tools"/);
});

test('shows the signed-in account and version in the desktop sidebar', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /class="sidebar-account"/);
  assert.match(app, />Richard</);
  assert.match(app, /import \{ version as appVersion \} from '\.\.\/\.\.\/package\.json'/);
});

test('keeps the desktop account footer in the viewport beside long content', async () => {
  const css = await fs.readFile(new URL('../frontend/src/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.sidebar\{[^}]*position:sticky[^}]*top:0[^}]*height:100dvh/);
});

test('uses the mapped Actual account name when a Plaid review lacks one', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /itemName\(accounts, row\.accountId\) \|\| row\.account \|\| 'Account pending'/);
});

test('uses a note textarea and action-specific confirmation in the review panel', async () => {
  const [app, panel, form] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewPanel.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewDecisionForm.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function reviewConfirmLabel/);
  assert.match(panel, /<textarea bind:value=\{row\.instructionDraft\}/);
  assert.match(panel, /confirmLabel=\{confirmLabel\(row\)\}/);
});

test('exposes scoped keyboard shortcuts for review form actions', async () => {
  const [panel, form] = await Promise.all([
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewPanel.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewDecisionForm.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(panel, /on:keydown=\{propose\}/);
  assert.match(form, /on:keydown=\{shortcut\}/);
  assert.doesNotMatch(panel + form, /<kbd>/);
});


test('distinguishes an accepted generated category from an edited category', async () => {
  const form = await fs.readFile(new URL('../frontend/src/components/reviews/ReviewDecisionForm.svelte', import.meta.url), 'utf8');
  assert.match(form, /class:suggested=\{row\.proposal\?\.categoryId === row\.reviewDecision\.categoryId\}/);
  assert.match(form, /Suggested/);
});

test('keeps receipt candidate confirmation explicit in the focused review panel', async () => {
  const [app, form, reviews] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewDecisionForm.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Reviews.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function reviewConfirmLabel/);
  assert.match(form, /Attach Receipt/);
  assert.match(form, /Create a New Expense/);
  assert.match(reviews, /Completed Reviews/);
});

test('can queue a transaction for review later without changing its note', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /\/api\/reviews\/later/);
  assert.match(app, /Review later/);
  assert.match(app, /Waiting for repayment/);
});

test('does not claim a duplicate review-later reminder was saved again', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /result\.existing \? 'Already saved for review later\.' : 'Saved for review later\.'/);
});

test('lets an open review-later item be completed from the focused panel', async () => {
  const [app, panel, inbox] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewPanel.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Inbox.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(panel, /row\.source === 'manual'/);
  assert.match(panel, /Mark Done/);
  assert.match(inbox, /on:complete=\{\(event\) => completeReview\(onComplete, event\.detail\)\}/);
  assert.match(app, /onComplete=\{\(row\) => resolveReview\(row, 'complete'\)\}/);
});

test('offers Review later from reusable transaction rows', async () => {
  const [app, table] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/ledger/TransactionTable.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /function openReviewLater\(row\)/);
  assert.match(app, /class="review-later-modal"/);
  assert.match(app, /<dialog bind:this=\{reviewLaterDialog\} class="review-later-modal" aria-modal="true"[\s\S]*?on:close=\{closeReviewLater\}/);
  assert.equal((table.match(/aria-label="Review later"/g) || []).length, 1);
});

test('shows an action-oriented empty state for Reviews instead of an empty table', async () => {
  const [inbox, reviews] = await Promise.all([
    fs.readFile(new URL('../frontend/src/routes/Inbox.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Reviews.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(inbox, /No Open Reviews/);
  assert.match(inbox, /New bank transactions and receipts appear here/);
  assert.match(reviews, /Add Receipts/);
  assert.doesNotMatch(reviews, /capture="environment"/);
});

test('lets the completed Reviews view audit and display verified historical imports', async () => {
  const [app, reviews] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Reviews.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /auditHistoricalReviews/);
  assert.match(app, /\/api\/reviews\/audit-history/);
  assert.match(reviews, /Review Past Imports/);
  assert.match(reviews, /Completed Reviews/);
});

test('renders the desktop sidebar navigation', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');
  assert.match(app, /<aside class="workspace-nav"><h1>Borton<\/h1>/);
  assert.match(app, /pathForRoute\('accounts'\)/);
  assert.match(app, /class:active=\{view === 'reviews'\}/);
  assert.match(app, /<span>Add Expense in Chat<\/span>/);
});

test('keeps Ledger directly after Home in desktop and mobile navigation', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /workspace-nav[\s\S]*?pathForRoute\('home'\)[\s\S]*?>Home<\/a>\s*<a\b[^>]*href=\{pathForRoute\('ledger'\)[\s\S]*?>Ledger<\/a>/);
  assert.match(app, /mobile-nav[\s\S]*?pathForRoute\('home'\)[\s\S]*?>Home<\/a>\s*<a\b[^>]*href=\{pathForRoute\('ledger'\)[\s\S]*?>Ledger<\/a>/);
});

test('keeps the focused Reviews queue reactive to loaded rows', async () => {
  const [app, reviews] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Reviews.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(app, /displayedReviews = reviewsData/);
  assert.match(reviews, /rows=\{openRows\}/);
  assert.match(app, /reviewsData = reviewsData\.filter/);
});

test('shows a staged AI suggestion with category and Note before import', async () => {
  const [app, form] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/components/reviews/ReviewDecisionForm.svelte', import.meta.url), 'utf8'),
  ]);
  assert.match(form, /Suggested/);
  assert.match(form, /Note<textarea/);
  assert.match(app, /categoryId: row\.reviewDecision\.categoryId/);
  assert.match(app, /row\.reviewDecision\.note/);
});

test('wires a category suggestion queue without directly importing Plaid transactions', async () => {
  const runtime = await fs.readFile(new URL('../web.mjs', import.meta.url), 'utf8');
  assert.match(runtime, /createCategorySuggestionQueue/);
  assert.match(runtime, /importTransactions: \(rows\) => reviews\.stagePlaid\(rows\)/);
});

test('keeps every public route in the route registry', async () => {
  const { routeDefinitions } = await import('../frontend/src/lib/routes.js').catch(() => ({}));

  assert.deepEqual(
    routeDefinitions?.map(({ view, path }) => ({ view, path })),
    [
      { view: 'home', path: '/home' },
      { view: 'home', path: '/home/transactions/:id' },
      { view: 'ledger', path: '/ledger' },
      { view: 'summary', path: '/summary' },
      { view: 'categories', path: '/categories' },
      { view: 'accounts', path: '/accounts' },
      { view: 'transaction', path: '/transactions/:id' },
      { view: 'receipts', path: '/receipts' },
      { view: 'reviews', path: '/reviews' },
      { view: 'shared', path: '/shared' },
      { view: 'add', path: '/add' },
      { view: 'check', path: '/check' },
    ]
  );
});

test('navigates a deep link without losing its account identifier', async () => {
  const { createRouteState } = await import('../frontend/src/lib/routes.js').catch(() => ({}));
  const listeners = new Map();
  const browser = {
    location: { pathname: '/accounts/cash-1' },
    history: { pushState: (_state, _title, path) => { browser.location.pathname = path; } },
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name),
  };
  const seen = [];
  const state = createRouteState?.(browser, (route) => {
    seen.push(route);
    return route;
  });

  assert.deepEqual(state?.start(), { view: 'accounts', transactionId: '', accountId: 'cash-1' });
  assert.deepEqual(state?.navigate('transaction', { transactionId: 'txn 42' }), { view: 'transaction', transactionId: 'txn 42' });
  assert.equal(browser.location.pathname, '/transactions/txn%2042');
  state?.stop();
  assert.equal(listeners.has('popstate'), false);
});

test('waits for route data loading after navigation', async () => {
  const { createRouteState } = await import('../frontend/src/lib/routes.js');
  const browser = {
    location: { pathname: '/home' },
    history: { pushState: (_state, _title, path) => { browser.location.pathname = path; } },
    addEventListener() {},
    removeEventListener() {},
  };
  const loading = Promise.resolve('loaded');
  const state = createRouteState(browser, () => loading);

  assert.equal(state.navigate('summary'), loading);
});

test('loads route data through the shared API client with unchanged endpoints', async () => {
  const { createApiClient } = await import('../frontend/src/lib/api-client.js').catch(() => ({}));
  const calls = [];
  const api = createApiClient?.(async (path, options) => {
    calls.push({ path, options });
    return path === '/api/accounts' ? { accounts: [{ id: 'cash-1' }] } : [];
  }, () => 'csrf-token');

  await api?.account('cash-1');
  await api?.categoryPlan('2026-12');
  await api?.transaction('txn 42');

  assert.deepEqual(calls.map(({ path }) => path), [
    '/api/accounts',
    '/api/transactions?accountId=cash-1&limit=50',
    '/api/category-plan?month=2026-12',
    '/api/transactions?transactionId=txn%2042',
  ]);
  assert.ok(calls.every(({ options }) => options.csrf === 'csrf-token'));
});

test('builds Home as a focused dashboard with review, chart, and recent-transaction paths', async () => {
  const [app, home] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Home.svelte', import.meta.url), 'utf8').catch(() => ''),
  ]);

  assert.match(app, /import Home from '\.\/routes\/Home\.svelte'/);
  assert.match(app, /<Home/);
  assert.match(app, /onOpenReviews={openReviews}/);
  assert.match(app, /document\.querySelector\('\[aria-label="Review status"\]'\)\?\.focus\(\)/);
  assert.match(home, /Review Transactions/);
  assert.match(home, /Spending by category/);
  assert.match(home, /Monthly spending/);
  assert.match(home, /Recent Transactions/);
  assert.match(home, /onOpenLedger\(row\.filters\)/);
  assert.match(home, /onOpenTransaction\(event, row\.id\)/);
});

test('opens the Home review banner in the open review workspace', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /async function openReviews\(\) \{\s+reviewsStatus = 'open';\s+await show\('reviews'\);/);
});

test('keeps Home recent transactions independent from Ledger results', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /let homeTransactions = \[\];/);
  assert.match(app, /homeTransactions = data\.transactions;/);
  assert.match(app, /rows=\{homeTransactions\.slice\(0, 5\)\}/);
});

test('provides a textual category breakdown for the monthly chart', async () => {
  const home = await fs.readFile(new URL('../frontend/src/routes/Home.svelte', import.meta.url), 'utf8');

  assert.match(home, /<section class="month-breakdown" aria-labelledby="month-breakdown-title">[\s\S]*?<h4 id="month-breakdown-title">\{monthLongLabel\(selectedMonthData\.name\)\} Category Breakdown<\/h4>/);
  assert.match(home, /#each row\.categories as category/);
});

test('announces completed client navigation through the primary main target', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /createRouteState\(window, \(route\) => applyView\(route\.view, route\.transactionId, route\.accountId \|\| ''\), announceRoute\)/);
  assert.match(app, /document\.title = `Borton — \$\{routeTitle\(route\.view\)\}`/);
  assert.match(app, /document\.getElementById\('route-content'\)\?\.focus\(\)/);
  assert.match(app, /<main class="app-shell" id="route-content" tabindex="-1" aria-label=\{routeTitle\(view\)\}>/);
});

test('offers named in-flow retry states for failed Home, Ledger, and Shared loads', async () => {
  const [app, home, ledger, shared] = await Promise.all([
    fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Home.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Ledger.svelte', import.meta.url), 'utf8'),
    fs.readFile(new URL('../frontend/src/routes/Shared.svelte', import.meta.url), 'utf8'),
  ]);

  assert.match(app, /let homeError = '';/);
  assert.match(app, /let ledgerError = '';/);
  assert.match(app, /let sharedError = '';/);
  assert.match(app, /<Home[\s\S]*?error=\{homeError\}[\s\S]*?onRetry=\{loadHome\}/);
  assert.match(app, /<Ledger[\s\S]*?error=\{ledgerError\}[\s\S]*?onRetry=\{loadLedger\}/);
  assert.match(app, /<Shared data=\{sharedData\} error=\{sharedError\}[\s\S]*?onRetry=\{loadShared\}/);

  for (const [name, route] of [['Home', home], ['Ledger', ledger], ['Shared', shared]]) {
    assert.match(route, new RegExp(`Unable to load ${name}`));
    assert.match(route, /on:click=\{onRetry\}>Retry<\/button>/);
  }
});

test('keeps focus during ordinary boot refreshes', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /async function loadBoot\(\{ refreshView = true, announce = false \} = \{\}\)/);
  assert.match(app, /if \(refreshView\) await applyView\(view, routeTransactionId, routeAccountId\);\s+if \(announce\) await announceRoute\(/);
  assert.match(app, /if \(session\.ok\) \{ csrf = \(await session\.json\(\)\)\.csrf; await loadBoot\(\{ announce: true \}\);/);
  assert.match(app, /csrf = data\.csrf; await loadBoot\(\{ announce: true \}\); await loadAssistantJobs\(\);/);
  assert.match(app, /await loadPlaid\(\); await loadBoot\(\);/);
});

test('restores the account deep link when boot refreshes the signed-in route', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /if \(refreshView\) await applyView\(view, routeTransactionId, routeAccountId\);/);
});

test('keeps a failed Review later save inside its open dialog', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /let reviewLaterError = '';/);
  assert.match(app, /reviewLaterBusy = true; reviewLaterError = '';/);
  assert.match(app, /catch \(error\) \{ reviewLaterError = error\.message; \}/);
  assert.match(app, /<output class="error" role="alert">\{reviewLaterError\}<\/output>/);
});

test('offers named retry actions when Summary or Category Plan cannot load', async () => {
  const root = new URL('../frontend/src/', import.meta.url);
  const [app, summary, categoryPlan] = await Promise.all([
    fs.readFile(new URL('App.svelte', root), 'utf8'),
    fs.readFile(new URL('routes/Summary.svelte', root), 'utf8'),
    fs.readFile(new URL('routes/CategoryPlan.svelte', root), 'utf8'),
  ]);

  assert.match(app, /<CategoryPlan data=\{categoryPlanData\} error=\{categoryPlanError\}[\s\S]*?onRetry=\{loadCategoryPlan\}/);
  assert.match(app, /<Summary[\s\S]*?error=\{summaryError\}[\s\S]*?onRetry=\{\(\) => loadSummary\(true\)\}/);
  assert.match(summary, /Unable to load Summary/);
  assert.match(summary, /on:click=\{onRetry\}>Retry Summary<\/button>/);
  assert.match(categoryPlan, /Unable to load Category Plan/);
  assert.match(categoryPlan, /on:click=\{onRetry\}>Retry Category Plan<\/button>/);
});

test('keeps Summary failures recoverable without leaking an unhandled route error', async () => {
  const app = await fs.readFile(new URL('../frontend/src/App.svelte', import.meta.url), 'utf8');

  assert.match(app, /if \(homeReviewError \|\| summaryError\) throw Error\(homeReviewError \|\| summaryError\);/);
  assert.doesNotMatch(app, /summaryError = error\.message \|\| 'Unable to load Summary\.';\s+throw error;/);
});
