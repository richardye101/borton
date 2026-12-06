import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createWebAuth } from '../web-auth.mjs';
import { createWebServer } from '../web-server.mjs';

async function request(port, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: options.path || '/', method: options.method || 'GET', headers: options.headers }, (res) => {
      let body = ''; res.setEncoding('utf8'); res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject); if (options.body) req.write(options.body); req.end();
  });
}

async function withServer(options, run) {
  const server = createWebServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(server.address().port); } finally { await new Promise((resolve) => server.close(resolve)); }
}

test('rejects untrusted remotes before login or financial data', async () => {
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  await withServer({ auth, app: {}, staticDir: os.tmpdir(), allowedRemote: ['10.0.0.1'] }, async (port) => {
    const response = await request(port, { path: '/login' });
    assert.equal(response.status, 403);
    assert.equal(response.headers['set-cookie'], undefined);
  });
});

test('serves static assets and guards API routes with login, session and CSRF', async () => {
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-web-'));
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<main>Borton</main>');
  fs.writeFileSync(path.join(staticDir, 'client-state.mjs'), 'export const Borton = true;');
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  const app = { bootstrap: async () => ({ transactions: [] }), accounts: async () => ({ accounts: [{ id: 'cash', balanceCents: 41262 }] }), summary: async (query) => ({ days: Number(query.days), totalCents: 1234 }), transcribe: async ({ buffer, mime }) => ({ text: `${mime}:${buffer.toString()}` }), editTransaction: async (payload) => ({ status: 'complete', id: payload.id }), assistantMessages: async () => [{ id: 'job-1', text: 'Classify these', status: 'complete', response: 'Plan ready' }], plaidConnections: async () => ({ configured: true, connections: [] }), plaidSync: async ({ id }) => ({ id, added: 1 }), reviews: async (query) => query.paged === 'true' ? { rows: [{ id: 'plaid:one', status: query.status }], total: 41, attentionTransactionIds: ['actual-1'] } : [{ id: 'plaid:one', status: query.status }], resolveReview: async ({ id, resolution }) => ({ id, status: 'completed', resolution }), resolveCategorization: async ({ transactionId }) => ({ resolved: transactionId === 'actual-1' ? 1 : 0 }), stageReviewLater: async (payload) => ({ id: payload.transactionId, status: 'later' }), uploadReceipts: async ({ files }) => ({ rows: files.map((file) => ({ mime: file.mime, bytes: file.buffer.length })) }), auditReviewHistory: async () => ({ scanned: 2, matched: 1, staged: 1, existing: 0 }), resetImportedTuitionCategory: async () => ({ staged: 1, existing: 0 }) };
  app.proposeReview = async ({ id, instruction }) => ({ id, instruction });
  app.confirmReview = async ({ id, proposalId, resolution }) => ({ id, proposalId, resolution });
  const groupCalls = [];
  app.createPurchaseGroup = async (payload) => { groupCalls.push(['create', payload]); return { status: 'complete', group: { id: 'group-1' } }; };
  app.removePurchaseGroup = async (payload) => { groupCalls.push(['remove', payload]); return { status: 'complete', id: payload.id }; };
  await withServer({ auth, app, staticDir, allowedRemote: ['127.0.0.1'] }, async (port) => {
    const page = await request(port);
    assert.equal(page.status, 200);
    assert.match(page.body, /Borton/);
    const summaryPage = await request(port, { path: '/summary' });
    assert.equal(summaryPage.status, 200);
    assert.match(summaryPage.body, /Borton/);
    const ledgerPage = await request(port, { path: '/ledger?start=2026-10-01&accountId=cash' });
    assert.equal(ledgerPage.status, 200);
    assert.match(ledgerPage.body, /Borton/);
    assert.equal((await request(port, { path: '/connections' })).status, 200);
    assert.equal((await request(port, { path: '/reviews' })).status, 200);
    assert.equal(page.headers['cache-control'], 'no-store');
    const module = await request(port, { path: '/client-state.mjs' });
    assert.equal(module.status, 200);
    assert.match(module.headers['content-type'], /^text\/javascript/);
    assert.equal(module.headers['referrer-policy'], 'no-referrer');
    const clearedPasswordQuery = await request(port, { path: '/?password=should-not-be-here' });
    assert.equal(clearedPasswordQuery.status, 303);
    assert.equal(clearedPasswordQuery.headers.location, '/');
    assert.equal((await request(port, { path: '/api/bootstrap' })).status, 401);
    assert.equal((await request(port, { method: 'POST', path: '/api/purchase-groups', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);

    const login = await request(port, { method: 'POST', path: '/login', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'password' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const csrf = JSON.parse(login.body).csrf;
    const createPayload = { members: [{ id: 'one', accountId: 'a1', date: '2026-10-23' }, { id: 'two', accountId: 'a1', date: '2026-10-22' }], categoryId: 'c1', comment: 'Shared' };
    assert.equal((await request(port, { method: 'POST', path: '/api/purchase-groups', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(createPayload) })).status, 403);
    const restored = await request(port, { path: '/api/session', headers: { cookie } });
    assert.equal(restored.status, 200);
    assert.equal(JSON.parse(restored.body).csrf, csrf);
    const bootstrap = await request(port, { path: '/api/bootstrap', headers: { cookie } });
    assert.equal(bootstrap.status, 200);
    assert.deepEqual(JSON.parse(bootstrap.body), { transactions: [] });
    assert.deepEqual(JSON.parse((await request(port, { path: '/api/accounts', headers: { cookie } })).body), { accounts: [{ id: 'cash', balanceCents: 41262 }] });
    const assistantMessages = await request(port, { path: '/api/assistant/messages', headers: { cookie } });
    assert.deepEqual(JSON.parse(assistantMessages.body), [{ id: 'job-1', text: 'Classify these', status: 'complete', response: 'Plan ready' }]);
    assert.deepEqual(JSON.parse((await request(port, { path: '/api/plaid/connections', headers: { cookie } })).body), { configured: true, connections: [] });
    assert.deepEqual(JSON.parse((await request(port, { path: '/api/reviews?status=open', headers: { cookie } })).body), [{ id: 'plaid:one', status: 'open' }]);
    const reviewPage = await request(port, { path: '/api/reviews?status=open&offset=20&limit=20&paged=true', headers: { cookie } });
    assert.deepEqual(JSON.parse(reviewPage.body), { rows: [{ id: 'plaid:one', status: 'open' }], total: 41, attentionTransactionIds: ['actual-1'] });
    const proposed = await request(port, { method: 'POST', path: '/api/reviews/plaid%3Aone/propose', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ instruction: 'Split with Alex.' }) });
    assert.deepEqual(JSON.parse(proposed.body), { id: 'plaid:one', instruction: 'Split with Alex.' });
    const confirmed = await request(port, { method: 'POST', path: '/api/reviews/plaid%3Aone/confirm', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ proposalId: 'proposal-1', resolution: { action: 'import' } }) });
    assert.deepEqual(JSON.parse(confirmed.body), { id: 'plaid:one', proposalId: 'proposal-1', resolution: { action: 'import' } });
    assert.deepEqual(JSON.parse((await request(port, { method: 'POST', path: '/api/reviews/audit-history', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: '{}' })).body), { scanned: 2, matched: 1, staged: 1, existing: 0 });
    assert.deepEqual(JSON.parse((await request(port, { method: 'POST', path: '/api/reviews/plaid%3Aone/resolve', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ resolution: { action: 'ignore' } }) })).body), { id: 'plaid:one', status: 'completed', resolution: { action: 'ignore' } });
    assert.deepEqual(JSON.parse((await request(port, { method: 'POST', path: '/api/reviews/categorization/resolve', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ transactionId: 'actual-1' }) })).body), { resolved: 1 });
    assert.deepEqual(JSON.parse((await request(port, { method: 'POST', path: '/api/reviews/later', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ transactionId: 'actual-1', note: 'Waiting for repayment' }) })).body), { id: 'actual-1', status: 'later' });
    assert.deepEqual(JSON.parse((await request(port, { method: 'POST', path: '/api/plaid/connections/item-1/sync', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: '{}' })).body), { id: 'item-1', added: 1 });
    const getActionStatuses = await Promise.all([
      '/api/reviews/plaid%3Aone/propose?instruction=Split%20with%20Alex',
      '/api/reviews/plaid%3Aone/confirm?proposalId=proposal-1',
      '/api/plaid/connections/item-1/sync',
    ].map(async (path) => (await request(port, { path, headers: { cookie, origin: 'http://evil.example' } })).status));
    assert.deepEqual(getActionStatuses, [405, 405, 405]);
    const summary = await request(port, { path: '/api/summary?days=30', headers: { cookie } });
    assert.equal(summary.status, 200);
    assert.deepEqual(JSON.parse(summary.body), { days: 30, totalCents: 1234 });
    const edited = await request(port, { method: 'POST', path: '/api/transactions/edit', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ id: 'transaction-1' }) });
    assert.deepEqual(JSON.parse(edited.body), { status: 'complete', id: 'transaction-1' });
    const createdGroup = await request(port, { method: 'POST', path: '/api/purchase-groups', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify(createPayload) });
    assert.equal(createdGroup.status, 200);
    assert.deepEqual(JSON.parse(createdGroup.body), { status: 'complete', group: { id: 'group-1' } });
    const removedGroup = await request(port, { method: 'POST', path: '/api/purchase-groups/remove', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ id: 'group-1' }) });
    assert.equal(removedGroup.status, 200);
    assert.deepEqual(JSON.parse(removedGroup.body), { status: 'complete', id: 'group-1' });
    assert.deepEqual(groupCalls, [['create', createPayload], ['remove', { id: 'group-1' }]]);
    const logout = await request(port, { method: 'POST', path: '/logout', headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: '{}' });
    assert.deepEqual(JSON.parse(logout.body), { status: 'complete' });
    assert.match(logout.headers['set-cookie'][0], /borton_session=; Max-Age=0/);
    const boundary = 'borton-audio-boundary';
    const audioBody = `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="note.webm"\r\nContent-Type: audio/webm\r\n\r\nspoken note\r\n--${boundary}--\r\n`;
    const transcript = await request(port, { method: 'POST', path: '/api/transcribe', headers: { cookie, 'x-csrf-token': csrf, 'content-type': `multipart/form-data; boundary=${boundary}` }, body: audioBody });
    assert.equal(transcript.status, 200);
    assert.deepEqual(JSON.parse(transcript.body), { text: 'audio/webm:spoken note' });
    const receiptBoundary = 'borton-receipt-boundary';
    const receiptBody = `--${receiptBoundary}\r\nContent-Disposition: form-data; name="receipt"; filename="receipt.png"\r\nContent-Type: image/png\r\n\r\nreceipt bytes\r\n--${receiptBoundary}--\r\n`;
    const receipt = await request(port, { method: 'POST', path: '/api/reviews/receipts', headers: { cookie, 'x-csrf-token': csrf, 'content-type': `multipart/form-data; boundary=${receiptBoundary}` }, body: receiptBody });
    assert.deepEqual(JSON.parse(receipt.body), { rows: [{ mime: 'image/png', bytes: 13 }] });
    assert.equal((await request(port, { method: 'POST', path: '/api/duplicates', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal((await request(port, { method: 'POST', path: '/api/duplicates', headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': csrf, origin: 'http://evil.example' }, body: '{}' })).status, 403);
    assert.equal(bootstrap.headers['cache-control'], 'no-store');
  });
});

test('issues an automatic session only to configured trusted WireGuard remotes', async () => {
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  await withServer({ auth, app: {}, staticDir: os.tmpdir(), allowedRemote: ['127.0.0.1'], trustedRemotes: ['127.0.0.1'] }, async (port) => {
    const trusted = await request(port, { path: '/api/session' });
    assert.equal(trusted.status, 200);
    assert.ok(trusted.headers['set-cookie']);
    assert.ok(JSON.parse(trusted.body).csrf);
  });
  await withServer({ auth, app: {}, staticDir: os.tmpdir(), allowedRemote: ['127.0.0.1'], trustedRemotes: ['10.88.111.5'] }, async (port) => {
    assert.equal((await request(port, { path: '/api/session' })).status, 401);
  });
});

test('serves the authenticated category plan endpoint', async () => {
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  await withServer({ auth, app: { categoryPlan: async ({ month }) => ({ month, categories: [] }) }, staticDir: os.tmpdir(), allowedRemote: ['127.0.0.1'] }, async (port) => {
    const login = await request(port, { method: 'POST', path: '/login', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'password' }) });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    assert.deepEqual(JSON.parse((await request(port, { path: '/api/category-plan?month=2026-12', headers: { cookie } })).body), { month: '2026-12', categories: [] });
  });
});

test('shuts down despite an in-flight authenticated request', async () => {
  const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-web-'));
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<main>Borton</main>');
  const auth = createWebAuth({ password: 'password', sessionSecret: 'secret secret secret secret' });
  const app = { bootstrap: async () => new Promise(() => {}) };
  const server = createWebServer({ auth, app, staticDir, allowedRemote: ['127.0.0.1'] });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const login = await request(port, { method: 'POST', path: '/login', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'password' }) });
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const pending = new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/bootstrap', headers: { cookie } });
    req.on('error', resolve);
    req.on('response', resolve);
    req.end();
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(typeof server.shutdown, 'function');
  await new Promise((resolve) => server.shutdown(resolve));
  await pending;
});
