import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createActualWeb } from '../actual-web.mjs';

function fakeActual(extraTransactions = []) {
  const transactions = [{ id: 'old', account: 'a1', date: '2026-10-23', amount: -1234, payee: 'p1', category: 'c1', notes: '' }, { id: 'old-2', account: 'a1', date: '2026-10-22', amount: -200, payee: 'p1', category: 'c1', notes: '' }, { id: 'closed-expense', account: 'a2', date: '2024-01-02', amount: -500, payee: 'p1', category: 'c1', notes: '' }, { id: 'transfer', account: 'a1', date: '2026-10-24', amount: -500, payee: 'transfer', transfer_id: 'x' }, ...extraTransactions];
  const payees = [{ id: 'p1', name: 'Corner Store' }, { id: 'transfer', name: 'Transfer', transfer_acct: 'a2' }];
  const writes = [];
  return {
    writes,
    transactions,
    async sync() {},
    async getAccounts() { return [{ id: 'a1', name: 'Visa', closed: false }, { id: 'a2', name: 'Closed', closed: true }, { id: 'a3', name: 'Tias Mastercard', closed: false, offbudget: true }]; },
    async getCategories() { return [{ id: 'c1', name: 'Groceries', hidden: false }, { id: 'income', name: 'Salary', hidden: false, is_income: true }]; },
    async getPayees() { return payees; },
    async getTransactions(account) { return transactions.filter((row) => row.account === account); },
    async getAccountBalance(account) { return transactions.filter((row) => row.account === account).reduce((total, row) => total + row.amount, 0); },
    async createPayee({ name }) { const payee = { id: `p${payees.length + 1}`, name }; payees.push(payee); return payee.id; },
    async addTransactions(account, rows) {
      writes.push({ account, rows });
      rows.forEach((row, index) => transactions.push({ ...row, id: `created-${writes.length}-${index}`, account }));
    },
    async updateTransaction(id, fields) {
      writes.push({ id, fields });
      const row = transactions.find((transaction) => transaction.id === id) || transactions.flatMap((transaction) => transaction.subtransactions || []).find((line) => line.id === id);
      if (!row) return [];
      Object.assign(row, fields);
      return [{ id, ...fields }];
    },
    async deleteTransaction(id) {
      writes.push({ delete: id });
      const index = transactions.findIndex((row) => row.id === id);
      if (index >= 0) transactions.splice(index, 1);
    },
  };
}

test('returns newest non-transfer transactions and finds likely duplicates', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const boot = await web.bootstrap();
  assert.deepEqual(boot.transactions.map((row) => row.id), ['old', 'old-2']);
  assert.deepEqual(boot.accounts.map((row) => row.name), ['Visa', 'Tias Mastercard']);
  assert.deepEqual(boot.categories.map((row) => row.name), ['Groceries']);
  const duplicates = await web.checkDuplicates({ merchant: 'Corner Store', amountCents: 1234, date: '2026-10-24' });
  assert.equal(duplicates.length, 1);
  const invalid = await web.validateBatch({ rows: [{ clientId: 'x', merchant: '', amountCents: -1, date: 'not-a-date', accountId: 'missing', categoryId: 'missing' }] });
  assert.equal(invalid.rows[0].status, 'invalid');
});

test('searches ledger fields and scoped query terms together', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'metro', account: 'a1', date: '2026-10-24', amount: -2000, payee: 'p2', category: 'c2', notes: 'monthly pass' }]);
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'p2', name: 'Metrolinx Go Transit' }];
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries', hidden: false }, { id: 'c2', name: 'Transit', hidden: false }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  assert.deepEqual((await web.findTransactions({ query: 'metro account:visa category:transit amount:>10 after:2026-10-01' })).map((row) => row.id), ['metro']);
  assert.deepEqual((await web.findTransactions({ query: 'metro before:2026-10-24' })).map((row) => row.id), []);
});

test('lists open accounts with their current Actual balances', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });

  assert.deepEqual(await web.accounts(), {
    accounts: [
      { id: 'a1', name: 'Visa', owner: null, onBudget: true, balanceCents: -1934 },
      { id: 'a3', name: 'Tias Mastercard', owner: 'Tia', onBudget: false, balanceCents: 0 },
    ],
  });
});

test('returns a monthly category plan from Actual budgeted amounts and ledger spending', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  api.getBudgetMonth = async (month) => ({ categoryGroups: [{ id: 'g1', name: 'Living', categories: [{ id: 'c1', name: 'Groceries', budgeted: 2000 }] }] });
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });

  assert.deepEqual(await web.categoryPlan({ month: '2026-10' }), {
    month: '2026-10',
    categories: [{ id: 'c1', name: 'Groceries', group: 'Living', budgetedCents: 2000, spentCents: 1434, remainingCents: 566 }],
  });
});

test('imports Plaid rows idempotently and only changes unreconciled amount details', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'plaid-old', account: 'a1', date: '2026-11-05', amount: -100, payee: 'p1', category: 'c1', notes: 'kept', imported_id: 'plaid-1', reconciled: false }]);
  const getTransactions = api.getTransactions.bind(api);
  api.getTransactions = async (account, start, end) => (await getTransactions(account)).filter((row) => (!start || row.date >= start) && (!end || row.date <= end));
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-11-07T12:00:00Z') });
  const result = await web.importTransactions([
    { importedId: 'plaid-1', accountId: 'a1', date: '2026-11-06', amountCents: -1234, merchant: 'New shop', modified: true, cleared: true },
    { importedId: 'plaid-2', accountId: 'a1', date: '2026-11-07', amountCents: 456, merchant: 'Refund', cleared: true },
  ]);
  assert.deepEqual(result, { added: 1, modified: 1 });
  assert.deepEqual(api.writes, [
    { id: 'plaid-old', fields: { date: '2026-11-06', amount: -1234, payee: 'p3', cleared: true } },
    { account: 'a1', rows: [{ account: 'a1', date: '2026-11-07', amount: 456, payee: 'p4', cleared: true, imported_id: 'plaid-2' }] },
  ]);
  assert.equal(api.transactions.filter((row) => row.imported_id === 'plaid-1').length, 1);
  assert.deepEqual(await web.importTransactions([{ importedId: 'plaid-1', accountId: 'a1', date: '2026-11-06', amountCents: -1234, merchant: 'New shop', modified: true, cleared: true }]), { added: 0, modified: 1 });
  assert.equal(api.transactions.filter((row) => row.imported_id === 'plaid-1').length, 1);
});

test('applies reviewed merges, imports, and ignores explicitly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'existing', account: 'a1', date: '2026-10-21', amount: -5628, payee: 'p1', category: 'c1', notes: 'keep me', imported_id: 'old-source', cleared: false, reconciled: true }]);
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries', hidden: false }, { id: 'c2', name: 'Travel', hidden: false }, { id: 'income', name: 'Salary', hidden: false, is_income: true }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-11-07T12:00:00Z') });
  assert.deepEqual(await web.applyReview({ importedId: 'plaid-match', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo', resolution: { action: 'merge', transactionId: 'existing', categoryId: 'c2', note: 'Do not overwrite.' } }), { status: 'complete', transactionId: 'existing' });
  assert.deepEqual(api.writes.at(-1), { id: 'existing', fields: { imported_id: 'plaid-match', cleared: true, category: 'c2', notes: 'Do not overwrite.' } });
  assert.deepEqual(api.transactions.find((row) => row.id === 'existing'), { id: 'existing', account: 'a1', date: '2026-10-21', amount: -5628, payee: 'p1', category: 'c2', notes: 'Do not overwrite.', imported_id: 'plaid-match', cleared: true, reconciled: true });
  assert.deepEqual(await web.applyReview({ importedId: 'plaid-new', accountId: 'a1', date: '2026-10-22', amountCents: -200, merchant: 'New shop', resolution: { action: 'import', categoryId: 'c1', note: 'Dinner with Tia' } }), { status: 'complete', transactionId: 'created-2-0' });
  assert.deepEqual(api.writes.at(-1), { account: 'a1', rows: [{ account: 'a1', date: '2026-10-22', amount: -200, payee: 'p3', category: 'c1', notes: 'Dinner with Tia', cleared: true, imported_id: 'plaid-new' }] });
  const writes = api.writes.length;
  assert.deepEqual(await web.applyReview({ importedId: 'plaid-ignore', accountId: 'a1', resolution: { action: 'ignore' } }), { status: 'complete', transactionId: null });
  assert.equal(api.writes.length, writes);
});
test('retries a reviewed Plaid import after a write acknowledgement is lost', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  const addTransactions = api.addTransactions.bind(api);
  let rejectAfterWrite = true;
  api.addTransactions = async (account, rows, options) => {
    await addTransactions(account, rows, options);
    if (rows.some((row) => row.imported_id === 'plaid-retry') && rejectAfterWrite) {
      rejectAfterWrite = false;
      throw new Error('write acknowledgement lost');
    }
  };
  const review = { operationId: '11111111-1111-4111-8111-111111111111', importedId: 'plaid-retry', accountId: 'a1', date: '2026-10-22', amountCents: -200, merchant: 'New shop', resolution: { action: 'import', categoryId: 'c1' } };
  await assert.rejects(() => createActualWeb({ api, dataDir: dir }).applyReview(review), /write acknowledgement lost/);
  const result = await createActualWeb({ api, dataDir: dir }).applyReview(review);
  assert.deepEqual(result, { status: 'complete', transactionId: 'created-1-0' });
  assert.equal(api.transactions.filter((row) => row.imported_id === 'plaid-retry').length, 1);
  assert.equal(api.writes.filter((write) => write.rows?.some((row) => row.imported_id === 'plaid-retry')).length, 1);
});

test('legacy review without a confirmed note preserves the Actual note', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'legacy', account: 'a1', date: '2026-11-02', amount: -2000, payee: 'p1', category: null, notes: 'keep this note', imported_id: 'legacy-source' }]);
  await createActualWeb({ api, dataDir: dir }).applyLegacyReview({
    operationId: '22222222-2222-4222-8222-222222222222',
    transactionId: 'legacy', importedId: 'legacy-source', accountId: 'a1',
    resolution: { action: 'import', categoryId: 'c1' },
  });
  assert.deepEqual(api.writes, [{ id: 'legacy', fields: { category: 'c1' } }]);
  assert.equal(api.transactions.find((row) => row.id === 'legacy').notes, 'keep this note');
});

test('receipt attach changes only confirmed fields and create reuses its dedupe key', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'selected', account: 'a1', date: '2026-10-20', amount: -1500, payee: 'p1', category: 'c1', notes: 'existing note' }]);
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries' }, { id: 'c2', name: 'Travel' }, { id: 'income', name: 'Salary', is_income: true }];
  const web = createActualWeb({ api, dataDir: dir });
  await web.applyReceiptReview({
    operationId: '33333333-3333-4333-8333-333333333333',
    resolution: { action: 'attach', transactionId: 'selected', categoryId: 'c2', note: 'Confirmed note' },
  });
  assert.deepEqual(api.writes, [{ id: 'selected', fields: { category: 'c2', notes: 'Confirmed note' } }]);
  assert.deepEqual({ date: api.transactions.find((row) => row.id === 'selected').date, amount: api.transactions.find((row) => row.id === 'selected').amount, payee: api.transactions.find((row) => row.id === 'selected').payee }, { date: '2026-10-20', amount: -1500, payee: 'p1' });

  const receipt = {
    operationId: '44444444-4444-4444-8444-444444444444',
    date: '2026-10-22', amountCents: -2300, merchant: 'Receipt shop',
    resolution: { action: 'create', accountId: 'a1', categoryId: 'c1', note: 'Receipt note' },
  };
  const addTransactions = api.addTransactions.bind(api);
  let rejectAfterWrite = true;
  api.addTransactions = async (...args) => {
    await addTransactions(...args);
    if (rejectAfterWrite) { rejectAfterWrite = false; throw new Error('write acknowledgement lost'); }
  };
  await assert.rejects(() => web.applyReceiptReview(receipt), /write acknowledgement lost/);
  await createActualWeb({ api, dataDir: dir }).applyReceiptReview(receipt);
  const created = api.transactions.filter((row) => row.imported_id === 'borton-receipt-44444444-4444-4444-8444-444444444444');
  assert.equal(created.length, 1);
  assert.equal(created[0].category, 'c1');
  assert.deepEqual({ date: created[0].date, amount: created[0].amount, account: created[0].account, payee: created[0].payee, category: created[0].category, notes: created[0].notes }, { date: '2026-10-22', amount: -2300, account: 'a1', payee: 'p3', category: 'c1', notes: 'Receipt note' });
});

test('receipt create rejects a closed account or invalid category before writing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  const web = createActualWeb({ api, dataDir: dir });
  const receipt = { date: '2026-10-22', amountCents: -2300, merchant: 'Receipt shop', resolution: { action: 'create', accountId: 'a2', categoryId: 'c1' } };
  await assert.rejects(() => web.applyReceiptReview({ ...receipt, operationId: '55555555-5555-4555-8555-555555555555' }), /Choose a valid account/);
  await assert.rejects(() => web.applyReceiptReview({ ...receipt, operationId: '66666666-6666-4666-8666-666666666666', resolution: { ...receipt.resolution, accountId: 'a1', categoryId: 'income' } }), /Choose a valid expense category/);
  assert.deepEqual(api.writes, []);
});

test('split recovery after a paired debt write resumes after restart without duplicates', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'manual-split', account: 'a1', date: '2026-10-21', amount: -10000, payee: 'p1', category: 'c1', notes: 'Dinner' }]);
  api.getAccounts = async () => [{ id: 'a1', name: "Alex's Visa", closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex-payee', name: 'Owed by Alex', transfer_acct: 'owed-alex' }];
  const addTransactions = api.addTransactions.bind(api);
  let rejectAfterDebtWrite = true;
  api.addTransactions = async (account, rows, options) => {
    await addTransactions(account, rows, options);
    if (account === 'owed-alex' && rejectAfterDebtWrite) {
      rejectAfterDebtWrite = false;
      throw new Error('write acknowledgement lost');
    }
  };
  const input = { id: 'manual-split', accountId: 'a1', date: '2026-10-21', operationId: '77777777-7777-4777-8777-777777777777', mode: 'amount', shares: [{ person: 'Alex', value: 25 }] };
  await assert.rejects(() => createActualWeb({ api, dataDir: dir }).splitTransaction(input), /write acknowledgement lost/);
  const result = await createActualWeb({ api, dataDir: dir }).splitTransaction(input);
  assert.equal(result.status, 'complete');
  assert.equal(api.transactions.filter((row) => row.account === 'a1' && row.imported_id === 'borton-split-77777777-7777-4777-8777-777777777777').length, 1);
  assert.equal(api.transactions.filter((row) => row.account === 'owed-alex' && row.imported_id === 'borton-split-debt-77777777-7777-4777-8777-777777777777').length, 1);
  assert.equal(api.transactions.some((row) => row.id === 'manual-split'), false);
});
test('reviewed split reuses its operation ID after a debt write acknowledgement is lost', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  api.getAccounts = async () => [{ id: 'a1', name: "Alex's Visa", closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex-payee', name: 'Owed by Alex', transfer_acct: 'owed-alex' }];
  const addTransactions = api.addTransactions.bind(api);
  let rejectAfterDebtWrite = true;
  api.addTransactions = async (account, rows, options) => {
    await addTransactions(account, rows, options);
    if (account === 'owed-alex' && rejectAfterDebtWrite) { rejectAfterDebtWrite = false; throw new Error('write acknowledgement lost'); }
  };
  const review = {
    operationId: '99999999-9999-4999-8999-999999999999', importedId: 'plaid-reviewed-split',
    accountId: 'a1', date: '2026-10-21', amountCents: -10000, merchant: 'Corner Store',
    resolution: { action: 'import', categoryId: 'c1', split: { mode: 'amount', shares: [{ person: 'Alex', value: 25 }] } },
  };
  await assert.rejects(() => createActualWeb({ api, dataDir: dir }).applyReview(review), /write acknowledgement lost/);
  const result = await createActualWeb({ api, dataDir: dir }).applyReview(review);
  assert.equal(result.status, 'complete');
  assert.equal(api.transactions.filter((row) => row.account === 'a1' && row.imported_id === 'plaid-reviewed-split').length, 1);
  assert.equal(api.transactions.filter((row) => row.account === 'owed-alex' && row.imported_id === 'borton-split-debt-99999999-9999-4999-8999-999999999999').length, 1);
});


test('split replacement preserves an existing external imported id', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'plaid-split', account: 'a1', date: '2026-10-21', amount: -10000, payee: 'p1', category: 'c2', imported_id: 'plaid-original' }]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex-payee', name: 'Owed by Alex', transfer_acct: 'owed-alex' }];
  await createActualWeb({ api, dataDir: dir }).splitTransaction({ id: 'plaid-split', accountId: 'a1', date: '2026-10-21', operationId: '88888888-8888-4888-8888-888888888888', categoryId: 'c1', note: 'Confirmed split note', shares: [{ person: 'Alex' }] });
  const replacement = api.transactions.find((row) => row.account === 'a1' && row.imported_id === 'plaid-original');
  assert.deepEqual({ importedId: replacement.imported_id, category: replacement.subtransactions[0].category, note: replacement.notes }, { importedId: 'plaid-original', category: 'c1', note: 'Confirmed split note' });
});

test('clears only imported Tuition transactions and preserves their details for review', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([
    { id: 'plaid-tuition', account: 'a1', date: '2026-11-02', amount: -2000, payee: 'p1', category: 'tuition', notes: 'keep this note', imported_id: 'plaid-tuition' },
    { id: 'manual-tuition', account: 'a1', date: '2026-11-02', amount: -3000, payee: 'p1', category: 'tuition', notes: 'do not touch' },
    { id: 'borton-tuition', account: 'a1', date: '2026-11-02', amount: -4000, payee: 'p1', category: 'tuition', notes: 'do not touch', imported_id: 'borton-web-local-row' },
    { id: 'receipt-tuition', account: 'a1', date: '2026-11-02', amount: -4500, payee: 'p1', category: 'tuition', notes: 'do not touch', imported_id: 'borton-receipt-12345678-1234-4234-8234-123456789abc' },
  ]);
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries', hidden: false }, { id: 'tuition', name: 'Tuition', hidden: false }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-11-07T12:00:00Z') });
  const result = await web.resetImportedTuitionCategory();
  assert.deepEqual(api.writes, [{ id: 'plaid-tuition', fields: { category: null } }]);
  assert.deepEqual(result.rows, [{ transactionId: 'plaid-tuition', importedId: 'plaid-tuition', accountId: 'a1', account: 'Visa', date: '2026-11-02', amountCents: -2000, merchant: 'Corner Store', note: 'keep this note', categoryTargetIds: ['plaid-tuition'] }]);
});

test('previews the Tuition correction without writing and reapplies a reviewed category and note', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'plaid-tuition', account: 'a1', date: '2026-11-02', amount: -2000, payee: 'p1', category: 'tuition', imported_id: 'plaid-tuition' }]);
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries', hidden: false }, { id: 'tuition', name: 'Tuition', hidden: false }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-11-07T12:00:00Z') });
  assert.equal((await web.resetImportedTuitionCategory({ dryRun: true })).rows.length, 1);
  assert.deepEqual(api.writes, []);
  assert.deepEqual(await web.applyLegacyReview({ transactionId: 'plaid-tuition', importedId: 'plaid-tuition', accountId: 'a1', categoryTargetIds: ['plaid-tuition'], resolution: { action: 'import', categoryId: 'c1', note: 'Transit' } }), { status: 'complete', transactionId: 'plaid-tuition' });
  assert.deepEqual(api.writes, [{ id: 'plaid-tuition', fields: { category: 'c1', notes: 'Transit' } }]);
});

test('leaves a legacy review open when Actual rejects its category update', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'plaid-tuition', account: 'a1', date: '2026-11-02', amount: -2000, payee: 'p1', category: null, imported_id: 'plaid-tuition' }]);
  api.getCategories = async () => [{ id: 'c1', name: 'Groceries', hidden: false }];
  api.updateTransaction = async () => [];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-11-07T12:00:00Z') });
  await assert.rejects(() => web.applyLegacyReview({ transactionId: 'plaid-tuition', importedId: 'plaid-tuition', accountId: 'a1', resolution: { action: 'import', categoryId: 'c1' } }), /Actual could not update this transaction/);
});

test('returns same-account review candidates even when they have an older imported id', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'foreign-import', account: 'a1', date: '2026-10-21', amount: -5628, payee: 'p1', category: 'c1', imported_id: 'old-source' }, { id: 'other-account', account: 'a2', date: '2026-10-21', amount: -5628, payee: 'p1', category: 'c1' }]);
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const candidates = await web.reviewCandidates({ accountId: 'a1', importedId: 'new-source', date: '2026-10-23', amountCents: -5628, merchant: 'Corner Store' });
  assert.deepEqual(candidates.find((row) => row.id === 'foreign-import'), { id: 'foreign-import', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Corner Store', importedId: 'old-source' });
  assert.equal(candidates.some((row) => row.id === 'other-account'), false);
});

test('summarizes expense spending by category, account, and month', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  assert.equal(typeof web.summary, 'function');
  const summary = await web.summary({ days: 30 });
  assert.equal(summary.totalCents, 1434);
  assert.deepEqual(summary.byCategory.map(({ name, amountCents, count }) => ({ name, amountCents, count })), [{ name: 'Groceries', amountCents: 1434, count: 2 }]);
  assert.deepEqual(summary.byAccount.map(({ name, amountCents, count }) => ({ name, amountCents, count })), [{ name: 'Visa', amountCents: 1434, count: 2 }]);
  assert.deepEqual(summary.byMonth.map(({ name, amountCents, count }) => ({ name, amountCents, count })), [{ name: '2026-10', amountCents: 1434, count: 2 }]);
  assert.deepEqual(summary.monthCategories.map(({ name, categories }) => ({ name, categories: categories.map(({ name: category, amountCents }) => ({ name: category, amountCents })) })), [{ name: '2026-10', categories: [{ name: 'Groceries', amountCents: 1434 }] }]);
});

test('includes closed-account history in all-time summaries and returns stable drill-down filters', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T01:00:00Z') });
  const summary = await web.summary({ period: 'all' });
  assert.equal(summary.period, 'all');
  assert.equal(summary.totalCents, 1934);
  assert.deepEqual(summary.byAccount.find((row) => row.id === 'a2').filters, { start: '1900-01-01', end: '2026-10-23', accountId: 'a2' });
  assert.deepEqual(summary.byMonth.find((row) => row.name === '2026-10').filters, { start: '2026-10-01', end: '2026-10-31' });
});

test('returns a paged filtered transaction detail response', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const detail = await web.findTransactions({ start: '2026-10-01', end: '2026-10-31', categoryId: 'c1', offset: 1, limit: 1, paged: true });
  assert.equal(detail.total, 2);
  assert.deepEqual(detail.rows.map((row) => row.id), ['old-2']);
  const unbounded = await web.findTransactions({ start: '2026-10-01', end: '2026-10-31', categoryId: 'c1', limit: 0, paged: true });
  assert.deepEqual(unbounded.rows.map((row) => row.id), ['old', 'old-2']);
});

test('finds one transaction by id for a direct transaction link', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const web = createActualWeb({ api: fakeActual(), dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const detail = await web.findTransactions({ transactionId: 'old-2' });
  assert.deepEqual(detail.map((row) => row.id), ['old-2']);
});

test('uses a dedicated filter for uncategorized transaction drill-downs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'uncategorized', account: 'a1', date: '2026-10-21', amount: -300, payee: 'p1', category: null, notes: '' }]);
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const summary = await web.summary({ days: 30 });
  assert.deepEqual(summary.byCategory.find((row) => row.name === 'Uncategorized').filters, { start: '2026-09-25', end: '2026-10-24', categoryId: '__uncategorized__' });
  const detail = await web.findTransactions({ start: '2026-09-25', end: '2026-10-24', categoryId: '__uncategorized__' });
  assert.deepEqual(detail.map((row) => row.id), ['uncategorized']);
});

test('writes an acknowledged batch once and reuses one normalized payee', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const rows = [
    { clientId: 'one', merchant: 'Fresh Shop', amountCents: 200, date: '2026-10-24', accountId: 'a1', categoryId: 'c1', note: '', duplicateAcknowledged: false },
    { clientId: 'two', merchant: 'fresh shop', amountCents: 300, date: '2026-10-24', accountId: 'a1', categoryId: 'c1', note: '', duplicateAcknowledged: false },
  ];
  const first = await web.submitBatch({ requestId: 'request-0001', rows });
  assert.equal(first.status, 'complete');
  assert.equal(api.writes.length, 2);
  assert.equal((await api.getPayees()).filter((payee) => payee.name.toLowerCase() === 'fresh shop').length, 1);
  assert.deepEqual(await web.submitBatch({ requestId: 'request-0001', rows }), first);
});

test('edits an expense with validated fields and a normalized payee', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual();
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const result = await web.editTransaction({ id: 'old', merchant: 'Fresh Shop', amountCents: 1500, date: '2026-10-24', accountId: 'a1', categoryId: 'c1', note: 'Weekly groceries' });
  assert.deepEqual(result, { status: 'complete', id: 'old' });
  assert.deepEqual(api.writes.at(-1), { id: 'old', fields: { date: '2026-10-24', amount: -1500, payee: 'p3', notes: 'Weekly groceries', account: 'a1', category: 'c1' } });
  await assert.rejects(web.editTransaction({ id: 'old', merchant: '', amountCents: 0, date: 'invalid', accountId: 'missing', categoryId: 'missing' }), /valid expense/);
});

test('never replays an uncertain request and flags duplicate rows inside one batch', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual(); const now = () => Date.parse('2026-10-24T12:00:00Z');
  fs.writeFileSync(path.join(dir, 'web-request-journal.json'), JSON.stringify({ 'uncertain-0001': { at: now(), uncertain: true } }));
  const web = createActualWeb({ api, dataDir: dir, now });
  const row = { clientId: 'one', merchant: 'New Store', amountCents: 200, date: '2026-10-24', accountId: 'a1', categoryId: 'c1', note: '', duplicateAcknowledged: false };
  assert.equal((await web.submitBatch({ requestId: 'uncertain-0001', rows: [row] })).status, 'uncertain');
  assert.equal(api.writes.length, 0);
  assert.equal((await web.submitBatch({ requestId: 'request-0002', rows: [row, { ...row, clientId: 'two' }] })).status, 'review_required');
});

test('shows a shared split category and applies a row category edit to every split line', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'split', account: 'a1', date: '2026-10-21', amount: -3442, payee: 'p1', category: null, notes: 'Groceries split', subtransactions: [
    { id: 'split-one', category: 'c1', amount: -1721, payee: 'p1' },
    { id: 'split-two', category: null, amount: -1721, payee: 'owed-tia' },
  ] }]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-tia', name: 'Owed by Tia', transfer_acct: 'owed-tia' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const row = (await web.findTransactions({ start: '2026-10-01', end: '2026-10-31' })).find((transaction) => transaction.id === 'split');
  assert.equal(row.category, 'Groceries');
  assert.deepEqual(row.splitTransactionIds, ['split-one', 'split-two']);
  assert.deepEqual(row.splitLines, [
    { id: 'split-one', amountCents: 1721, categoryId: 'c1', category: 'Groceries' },
    { id: 'split-two', amountCents: 1721, categoryId: null, category: '', person: 'Tia', account: 'Owed by Tia' },
  ]);
  assert.deepEqual(row.splitDetails, [{ person: 'Tia', account: 'Owed by Tia', amountCents: 1721, direction: 'they_owe_you' }]);
  await web.editTransaction({ id: 'split', merchant: 'Corner Store', amountCents: 3442, date: '2026-10-21', accountId: 'a1', categoryId: 'c1', note: 'Groceries split', splitTransactionIds: row.splitTransactionIds });
  assert.deepEqual(api.writes.slice(-3), [
    { id: 'split', fields: { date: '2026-10-21', amount: -3442, payee: 'p1', notes: 'Groceries split', account: 'a1', category: 'c1' } },
    { id: 'split-one', fields: { category: 'c1' } },
    { id: 'split-two', fields: { category: 'c1' } },
  ]);
});

test('shows a person ledger and running balance from an owed account', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([
    { id: 'tia-split', account: 'owed-tia', date: '2026-10-20', amount: 2361, payee: 'p1', notes: 'No frills split' },
    { id: 'tia-paid', account: 'owed-tia', date: '2026-10-22', amount: -500, payee: 'p1', notes: 'Tia paid back' },
  ]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  assert.deepEqual(await web.shared(), {
    people: [{
      id: 'owed-tia', name: 'Tia', balanceCents: 1861, direction: 'they_owe_you',
      entries: [
        { id: 'tia-paid', date: '2026-10-22', merchant: 'Corner Store', note: 'Tia paid back', amountCents: 500, direction: 'you_owe_them', runningBalanceCents: 1861 },
        { id: 'tia-split', date: '2026-10-20', merchant: 'Corner Store', note: 'No frills split', amountCents: 2361, direction: 'they_owe_you', runningBalanceCents: 2361 },
      ],
    }],
  });
});

test('attaches an owner-paid shared debt to its expense row', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([
    { id: 'tia-paid', account: 'tia-card', date: '2026-10-21', amount: -1000, payee: 'p1', category: 'c1', notes: 'Dinner · Tia paid' },
    { id: 'owed-tia', account: 'owed-tia', date: '2026-10-21', amount: -500, payee: 'p1', category: 'c1', notes: 'Dinner · your share — Tia paid' },
  ]);
  api.getAccounts = async () => [{ id: 'tia-card', name: 'Tias Wealthsimple VIP', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const rows = await web.findTransactions({ start: '2026-10-21', end: '2026-10-21' });
  assert.deepEqual(rows.map((row) => row.id), ['tia-paid']);
  assert.deepEqual(rows[0].sharedDebt, { person: 'Tia', account: 'Owed by Tia', amountCents: 500, direction: 'you_owe_them' });
});

test('rebuilds an owner-paid transaction as a debt entry when splitting', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'their-card', account: 'tia-card', date: '2026-10-21', amount: -1001, payee: 'p1', category: 'c1', notes: 'Dinner' }]);
  api.getAccounts = async () => [{ id: 'tia-card', name: 'Tias Mastercard', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-tia', name: 'Owed by Tia', transfer_acct: 'owed-tia' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const result = await web.splitTransaction({ id: 'their-card', accountId: 'tia-card', date: '2026-10-21', person: 'Ignored' });
  assert.deepEqual(result, { status: 'complete', transactionId: 'created-2-0', direction: 'you_owe_them', person: 'Tia', shares: [{ person: 'Tia', account: 'Owed by Tia', amountCents: 501 }] });
  assert.equal(api.writes[0].delete, 'their-card');
  assert.deepEqual(api.writes.slice(1).map(({ account, rows }) => ({ account, rows: rows.map((row) => ({ amount: row.amount, payee: row.payee, category: row.category, notes: row.notes })) })), [
    { account: 'tia-card', rows: [{ amount: -1001, payee: 'p1', category: 'c1', notes: 'Dinner · Tia paid' }] },
    { account: 'owed-tia', rows: [{ amount: -501, payee: 'p1', category: 'c1', notes: 'Dinner · your share — Tia paid' }] },
  ]);
});

test('converts named exact shares into debt transfers and keeps the remainder as your spending', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'manual-split', account: 'a1', date: '2026-10-21', amount: -10000, payee: 'p1', category: 'c1', notes: 'Dinner' }]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex', name: 'Owed by Alex', transfer_acct: 'owed-alex' }, { id: 'owed-tia', name: 'Owed by Tia', transfer_acct: 'owed-tia' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const result = await web.splitTransaction({ id: 'manual-split', accountId: 'a1', date: '2026-10-21', mode: 'amount', shares: [{ person: 'Alex', value: 25 }, { person: 'Tia', value: 15 }] });
  assert.deepEqual(result, { status: 'complete', transactionId: 'created-2-0', direction: 'they_owe_you', person: 'Alex', shares: [{ person: 'Alex', account: 'Owed by Alex', amountCents: 2500 }, { person: 'Tia', account: 'Owed by Tia', amountCents: 1500 }] });
  assert.equal(api.writes[0].delete, 'manual-split');
  assert.deepEqual(api.writes[1].rows[0].subtransactions.map((row) => ({ amount: row.amount, category: row.category, payee: row.payee })), [
    { amount: -6000, category: 'c1', payee: undefined },
    { amount: -2500, category: undefined, payee: 'owed-alex' },
    { amount: -1500, category: undefined, payee: 'owed-tia' },
  ]);
});

test('keeps itemized allocations with the resulting shared expense', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'item-split', account: 'a1', date: '2026-10-21', amount: -10000, payee: 'p1', category: 'c1', notes: 'Dinner' }]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex', name: 'Owed by Alex', transfer_acct: 'owed-alex' }, { id: 'owed-tia', name: 'Owed by Tia', transfer_acct: 'owed-tia' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });

  const result = await web.splitTransaction({
    id: 'item-split', accountId: 'a1', date: '2026-10-21',
    items: [
      { label: 'Pizza', amountCents: 6000, shares: [{ person: 'Alex', amountCents: 3000 }] },
      { label: 'Wine', amountCents: 4000, shares: [{ person: 'Tia', amountCents: 4000 }] },
    ],
  });
  const row = (await web.findTransactions({ start: '2026-10-21', end: '2026-10-21' })).find((candidate) => candidate.id === result.transactionId);

  assert.deepEqual(row.itemSplit, {
    items: [
      { label: 'Pizza', amountCents: 6000, shares: [{ person: 'Alex', amountCents: 3000 }] },
      { label: 'Wine', amountCents: 4000, shares: [{ person: 'Tia', amountCents: 4000 }] },
    ],
  });
});

test('converts a one-category Actual split into a shared expense', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'category-split', account: 'a1', date: '2026-10-21', amount: -1000, payee: 'p1', category: null, notes: 'Dinner', subtransactions: [
    { id: 'part-one', amount: 0, category: 'c1' }, { id: 'part-two', amount: 0, category: 'c1' },
  ] }]);
  api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-alex', name: 'Owed by Alex', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-alex', name: 'Owed by Alex', transfer_acct: 'owed-alex' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  assert.equal((await web.splitTransaction({ id: 'category-split', accountId: 'a1', date: '2026-10-21', mode: 'equal', shares: [{ person: 'Alex' }] })).direction, 'they_owe_you');
  assert.equal(api.writes[0].delete, 'category-split');
});

test('uses a percentage as your share when the named account owner paid', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = fakeActual([{ id: 'owner-percent', account: 'tia-card', date: '2026-10-21', amount: -1001, payee: 'p1', category: 'c1', notes: 'Dinner' }]);
  api.getAccounts = async () => [{ id: 'tia-card', name: 'Tias Mastercard', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
  api.getPayees = async () => [{ id: 'p1', name: 'Corner Store' }, { id: 'owed-tia', name: 'Owed by Tia', transfer_acct: 'owed-tia' }];
  const web = createActualWeb({ api, dataDir: dir, now: () => Date.parse('2026-10-24T12:00:00Z') });
  const result = await web.splitTransaction({ id: 'owner-percent', accountId: 'tia-card', date: '2026-10-21', mode: 'percent', shares: [{ person: 'ignored', value: 30 }] });
  assert.deepEqual(result, { status: 'complete', transactionId: 'created-2-0', direction: 'you_owe_them', person: 'Tia', shares: [{ person: 'Tia', account: 'Owed by Tia', amountCents: 300 }] });
  assert.equal(api.writes[2].rows[0].amount, -300);
});

function purchaseGroupApi(extraTransactions = []) {
  const api = fakeActual(extraTransactions);
  api.getCategories = async () => [
    { id: 'c1', name: 'Groceries', hidden: false },
    { id: 'c2', name: 'Travel', hidden: false },
    { id: 'income', name: 'Salary', hidden: false, is_income: true },
  ];
  return api;
}

function purchaseGroupInput(overrides = {}) {
  return {
    members: [
      { id: 'old', accountId: 'a1', date: '2026-10-23' },
      { id: 'old-2', accountId: 'a1', date: '2026-10-22' },
    ],
    categoryId: 'c2',
    comment: 'Shared comment',
    ...overrides,
  };
}

test('groups expenses with category-only writes and persists separate group metadata', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  api.transactions[0].notes = 'Keep this Actual note';
  api.transactions[1].notes = 'Keep the other Actual note';
  const now = () => Date.parse('2026-10-24T12:00:00Z');
  const web = createActualWeb({ api, dataDir: dir, now });

  const result = await web.createPurchaseGroup(purchaseGroupInput());

  assert.equal(result.status, 'complete');
  assert.deepEqual(result.group.transactionIds, ['old', 'old-2']);
  assert.equal(result.group.comment, 'Shared comment');
  assert.deepEqual(api.writes, [
    { id: 'old', fields: { category: 'c2' } },
    { id: 'old-2', fields: { category: 'c2' } },
  ]);
  assert.equal(api.transactions.find((row) => row.id === 'old').notes, 'Keep this Actual note');
  assert.equal(api.transactions.find((row) => row.id === 'old-2').notes, 'Keep the other Actual note');
  assert.equal(fs.statSync(path.join(dir, 'purchase-groups.json')).mode & 0o777, 0o600);

  const restored = await createActualWeb({ api, dataDir: dir, now }).bootstrap();
  for (const id of ['old', 'old-2']) {
    const row = restored.transactions.find((transaction) => transaction.id === id);
    assert.deepEqual(row.purchaseGroup, {
      id: result.group.id,
      comment: 'Shared comment',
      transactionIds: ['old', 'old-2'],
    });
  }
});

test('rejects invalid purchase-group input before updating Actual', async (t) => {
  const cases = [
    {
      name: 'stale date',
      input: { members: [{ id: 'old', accountId: 'a1', date: '2026-10-24' }, { id: 'old-2', accountId: 'a1', date: '2026-10-22' }] },
      error: /changed/i,
    },
    {
      name: 'wrong account',
      input: { members: [{ id: 'old', accountId: 'a3', date: '2026-10-23' }, { id: 'old-2', accountId: 'a1', date: '2026-10-22' }] },
      error: /changed/i,
    },
    {
      name: 'duplicate transaction',
      input: { members: [{ id: 'old', accountId: 'a1', date: '2026-10-23' }, { id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /once/i,
    },
    {
      name: 'transfer',
      input: { members: [{ id: 'transfer', accountId: 'a1', date: '2026-10-24' }, { id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /member|transaction/i,
    },
    {
      name: 'income',
      extraTransactions: [{ id: 'income-expense', account: 'a1', date: '2026-10-21', amount: 1000, payee: 'p1', category: 'income', notes: '' }],
      input: { members: [{ id: 'income-expense', accountId: 'a1', date: '2026-10-21' }, { id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /expense/i,
    },
    {
      name: 'split transaction',
      extraTransactions: [{ id: 'split', account: 'a1', date: '2026-10-21', amount: -1000, payee: 'p1', category: null, notes: '', subtransactions: [{ id: 'line', amount: -1000, category: 'c1' }] }],
      input: { members: [{ id: 'split', accountId: 'a1', date: '2026-10-21' }, { id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /split/i,
    },
    {
      name: 'shared-debt transaction',
      extraTransactions: [{ id: 'owed', account: 'owed-tia', date: '2026-10-21', amount: -500, payee: 'p1', category: 'c1', notes: '' }],
      setup(api) {
        api.getAccounts = async () => [{ id: 'a1', name: 'Visa', closed: false }, { id: 'owed-tia', name: 'Owed by Tia', closed: false }];
      },
      input: { members: [{ id: 'owed', accountId: 'owed-tia', date: '2026-10-21' }, { id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /expense/i,
    },
    {
      name: 'invalid category',
      input: { categoryId: 'missing' },
      error: /category/i,
    },
    {
      name: 'income category',
      input: { categoryId: 'income' },
      error: /category/i,
    },
    {
      name: 'fewer than two members',
      input: { members: [{ id: 'old', accountId: 'a1', date: '2026-10-23' }] },
      error: /transaction members/i,
    },
    {
      name: 'more than fifty members',
      input: { members: Array.from({ length: 51 }, (_, index) => ({ id: `row-${index}`, accountId: 'a1', date: '2026-10-23' })) },
      error: /transaction members/i,
    },
    {
      name: 'empty comment',
      input: { comment: '   ' },
      error: /comment/i,
    },
    {
      name: 'overlong comment',
      input: { comment: 'x'.repeat(1001) },
      error: /comment/i,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
      const api = purchaseGroupApi(scenario.extraTransactions);
      scenario.setup?.(api);
      const web = createActualWeb({ api, dataDir: dir });
      await assert.rejects(() => web.createPurchaseGroup(purchaseGroupInput(scenario.input)), scenario.error);
      assert.deepEqual(api.writes, []);
    });
  }
});

test('rolls back earlier category changes when a later member update fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  const updateTransaction = api.updateTransaction.bind(api);
  api.updateTransaction = async (id, fields) => {
    if (id === 'old-2' && fields.category === 'c2') throw new Error('category update failed');
    return updateTransaction(id, fields);
  };
  const web = createActualWeb({ api, dataDir: dir });

  await assert.rejects(() => web.createPurchaseGroup(purchaseGroupInput()), /category update failed/);

  assert.deepEqual(api.writes, [
    { id: 'old', fields: { category: 'c2' } },
    { id: 'old-2', fields: { category: 'c1' } },
    { id: 'old', fields: { category: 'c1' } },
  ]);
  assert.equal(api.transactions.find((row) => row.id === 'old').category, 'c1');
  assert.equal(api.transactions.find((row) => row.id === 'old-2').category, 'c1');
});

test('ungroups without changing Actual categories or Notes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  api.transactions[0].notes = 'Keep this Actual note';
  const web = createActualWeb({ api, dataDir: dir });
  const { group } = await web.createPurchaseGroup(purchaseGroupInput());
  const writesBeforeRemove = api.writes.length;

  assert.deepEqual(await web.removePurchaseGroup({ id: group.id }), { status: 'complete', id: group.id });
  assert.equal(api.writes.length, writesBeforeRemove);
  assert.equal(api.transactions.find((row) => row.id === 'old').category, 'c2');
  assert.equal(api.transactions.find((row) => row.id === 'old').notes, 'Keep this Actual note');
  const rows = (await web.bootstrap()).transactions;
  assert.equal(rows.some((row) => row.purchaseGroup), false);
});

test('rejects corrupt purchase-group metadata without overwriting it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const file = path.join(dir, 'purchase-groups.json');
  fs.writeFileSync(file, '{broken', { mode: 0o600 });
  const web = createActualWeb({ api: purchaseGroupApi(), dataDir: dir });

  await assert.rejects(() => web.bootstrap(), /group|JSON|metadata/i);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('rejects a transaction that already belongs to a purchase group', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  const web = createActualWeb({ api, dataDir: dir });
  await web.createPurchaseGroup(purchaseGroupInput());
  const writesBeforeRetry = api.writes.length;

  await assert.rejects(() => web.createPurchaseGroup(purchaseGroupInput()), /already grouped/i);

  assert.equal(api.writes.length, writesBeforeRetry);
});

test('rolls back category changes if Actual sync fails after updates', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  const sync = api.sync.bind(api);
  let calls = 0;
  api.sync = async () => {
    calls += 1;
    if (calls === 2) throw new Error('Actual sync failed');
    return sync();
  };
  const web = createActualWeb({ api, dataDir: dir });

  await assert.rejects(() => web.createPurchaseGroup(purchaseGroupInput()), /Actual sync failed/);

  assert.equal(api.transactions.find((row) => row.id === 'old').category, 'c1');
  assert.equal(api.transactions.find((row) => row.id === 'old-2').category, 'c1');
  assert.equal(fs.existsSync(path.join(dir, 'purchase-groups.json')), false);
});

test('reports when a failed category update cannot be fully rolled back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borton-actual-web-'));
  const api = purchaseGroupApi();
  const updateTransaction = api.updateTransaction.bind(api);
  api.updateTransaction = async (id, fields) => {
    if (id === 'old-2' && fields.category === 'c2') throw new Error('category update failed');
    if (id === 'old' && fields.category === 'c1') throw new Error('rollback failed');
    return updateTransaction(id, fields);
  };
  const web = createActualWeb({ api, dataDir: dir });

  await assert.rejects(
    () => web.createPurchaseGroup(purchaseGroupInput()),
    (cause) => cause.statusCode === 500 && /rollback was incomplete.*rollback failed/i.test(cause.message),
  );
  assert.equal(api.transactions.find((row) => row.id === 'old').category, 'c2');
  assert.equal(fs.existsSync(path.join(dir, 'purchase-groups.json')), false);
});
