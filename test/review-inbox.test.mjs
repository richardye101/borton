import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createReviewInbox, rankReviewCandidates } from '../review-inbox.mjs';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'borton-reviews-'));

test('ranks foreign imports but skips the same Plaid transaction id', () => {
  const incoming = { importedId: 'plaid-1', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo' };
  const candidates = rankReviewCandidates(incoming, [
    { id: 'existing', accountId: 'a1', date: '2026-10-23', amountCents: -5628, merchant: 'Uniqlo, Toronto, ON', importedId: 'older-import' },
    { id: 'already-handled', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo', importedId: 'plaid-1' },
  ]);
  assert.deepEqual(candidates.map(({ id, confidence, daysApart }) => ({ id, confidence, daysApart })), [{ id: 'existing', confidence: 'strong', daysApart: 2 }]);
});

test('stages a Plaid row once and survives an inbox reload', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json');
  const row = { importedId: 'plaid-1', accountId: 'a1', account: 'Visa', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo', institution: 'Wealthsimple', candidates: [{ id: 'existing', confidence: 'strong', daysApart: 2 }] };
  const inbox = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  assert.deepEqual(inbox.stagePlaid([row]), { staged: 1, existing: 0 });
  assert.deepEqual(inbox.stagePlaid([row]), { staged: 0, existing: 1 });
  const reloaded = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 2000 });
  assert.deepEqual(reloaded.list().map(({ source, status, merchant, importedId, candidates, suggestion }) => ({ source, status, merchant, importedId, candidates, suggestion })), [{ source: 'plaid', status: 'match', merchant: 'Uniqlo', importedId: 'plaid-1', candidates: [{ id: 'existing', confidence: 'strong', daysApart: 2 }], suggestion: { status: 'queued', attempts: 0, nextAt: 1000, lastError: '' } }]);
  assert.equal(fs.statSync(filePath).mode & 0o777, 0o600);
});

test('recovers an interrupted category suggestion as queued work', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json');
  const inbox = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  inbox.stagePlaid([{ importedId: 'plaid-1', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo' }]);
  inbox.startSuggestion('plaid:plaid-1');
  const recovered = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 2000 });
  assert.deepEqual(recovered.list()[0].suggestion, { status: 'queued', attempts: 1, nextAt: 2000, lastError: 'Processing interrupted; retrying.' });
});

test('completes only the categorization marker for the edited transaction', () => {
  const directory = temp(); const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  inbox.stagePlaid([{ importedId: 'one', accountId: 'a1', date: '2026-11-08', amountCents: -4250, merchant: 'Corner Store' }, { importedId: 'two', accountId: 'a1', date: '2026-11-09', amountCents: -975, merchant: 'Coffee' }]);
  inbox.resolve('plaid:one', { action: 'import', transactionId: 'actual-1', status: 'complete' }, 'needs_categorization');
  inbox.resolve('plaid:two', { action: 'import', transactionId: 'actual-2', status: 'complete' }, 'needs_categorization');

  assert.deepEqual(inbox.resolveCategorization('actual-1'), { resolved: 1 });
  assert.deepEqual(inbox.resolveCategorization('actual-1'), { resolved: 0 });
  assert.deepEqual(inbox.list().map(({ id, status }) => ({ id, status })), [{ id: 'plaid:two', status: 'needs_categorization' }]);
  assert.equal(inbox.list({ status: 'completed' }).find(({ id }) => id === 'plaid:one').audit.at(-1).decision.action, 'categorized');
});

test('records verified historical imports as completed without replacing an open review', () => {
  const directory = temp(); const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  const row = { importedId: 'plaid-1', accountId: 'a1', account: 'Visa', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo', institution: 'Wealthsimple', transactionId: 'actual-1' };
  assert.deepEqual(inbox.stageHistoricalPlaid([row]), { staged: 1, existing: 0 });
  assert.deepEqual(inbox.stageHistoricalPlaid([row]), { staged: 0, existing: 1 });
  assert.deepEqual(inbox.list({ status: 'completed' }).map(({ status, historical, resolution, candidates }) => ({ status, historical, resolution, candidates })), [{ status: 'completed', historical: true, resolution: { action: 'already_imported', transactionId: 'actual-1', status: 'complete' }, candidates: [{ id: 'actual-1', confidence: 'exact', daysApart: 0, evidence: { sameImportId: true } }] }]);
});

test('keeps a review-later reminder linked to its transaction until it is completed', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json');
  const inbox = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  const input = { transactionId: 'actual-1', date: '2026-11-08', merchant: 'Corner Store', account: 'Visa', amountCents: 4250, note: 'Waiting for Tia to pay back her share.' };
  const staged = inbox.stageManual(input);
  assert.equal(staged.staged, 1);
  assert.deepEqual(inbox.stageManual(input), { staged: 0, existing: 1, row: staged.row });
  assert.deepEqual(createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 2000 }).list().map(({ source, status, transactionId, note }) => ({ source, status, transactionId, note })), [{ source: 'manual', status: 'later', transactionId: 'actual-1', note: 'Waiting for Tia to pay back her share.' }]);
  inbox.resolve(staged.row.id, { action: 'complete', status: 'complete' });
  assert.equal(inbox.list().length, 0);
  assert.equal(inbox.list({ status: 'completed' })[0].resolution.action, 'complete');
});

test('keeps receipt image bytes private while making them available to the worker', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json');
  const inbox = createReviewInbox({ filePath, receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  const staged = inbox.stageReceipt({ buffer: Buffer.from('private receipt'), mime: 'image/png' });
  assert.equal('buffer' in staged, false);
  const image = inbox.readReceipt(staged.id);
  assert.deepEqual({ buffer: image.buffer, mime: image.mime }, { buffer: Buffer.from('private receipt'), mime: 'image/png' });
  assert.equal(fs.statSync(image.path).mode & 0o777, 0o600);
  assert.deepEqual(inbox.cleanup(), { removed: 0 });
});

test('retains terminal receipt extraction failures instead of reopening them as new', () => {
  const directory = temp(); const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  const staged = inbox.stageReceipt({ buffer: Buffer.from('empty'), mime: 'image/png' });
  const completed = inbox.completeReceipt(staged.id, { status: 'failed', lastError: 'No receipt found.' });
  assert.equal(completed.status, 'failed');
  assert.equal(completed.lastError, 'No receipt found.');
});

test('retains receipt image bytes until seven days after the review settles', () => {
  let time = 1000; const directory = temp(); const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => time });
  const staged = inbox.stageReceipt({ buffer: Buffer.from('delete later'), mime: 'image/png' });
  const imagePath = inbox.readReceipt(staged.id).path;
  inbox.completeReceipt(staged.id, { merchant: 'Store', total: 1 });
  inbox.resolve(staged.id, { action: 'ignore', status: 'complete' });
  time += 7 * 86_400_000 - 1;
  assert.deepEqual(inbox.cleanup(), { removed: 0 });
  assert.equal(fs.existsSync(imagePath), true);
  time += 1;
  assert.deepEqual(inbox.cleanup(), { removed: 1 });
  assert.equal(fs.existsSync(imagePath), false);
  const retained = inbox.list({ status: 'all' }).find((row) => row.id === staged.id);
  assert.equal(retained.imageExpiredAt, time);
  assert.equal(retained.hash, staged.hash);
});

test('migrates settled receipt images to the seven-day retention deadline', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json'); const receiptDir = path.join(directory, 'receipts'); const imagePath = path.join(receiptDir, 'receipt');
  fs.mkdirSync(receiptDir, { recursive: true }); fs.writeFileSync(imagePath, 'private');
  fs.writeFileSync(filePath, JSON.stringify({ version: 1, reviews: [{ id: 'receipt:old', source: 'receipt', status: 'completed', imagePath, updatedAt: 1000, audit: [] }] }));
  const inbox = createReviewInbox({ filePath, receiptDir, now: () => 1000 + 7 * 86_400_000 });

  assert.deepEqual(inbox.cleanup(), { removed: 1 });
  assert.equal(fs.existsSync(imagePath), false);
});

test('returns a bounded open-review page with stable order, total, and attention markers', () => {
  const directory = temp(); const inbox = createReviewInbox({ filePath: path.join(directory, 'reviews.json'), receiptDir: path.join(directory, 'receipts'), now: () => 1000 });
  inbox.stagePlaid([
    { importedId: 'newest', accountId: 'a1', date: '2026-11-26', amountCents: -100, merchant: 'Newest' },
    { importedId: 'b', accountId: 'a1', date: '2026-11-25', amountCents: -200, merchant: 'B' },
    { importedId: 'a', accountId: 'a1', date: '2026-11-25', amountCents: -300, merchant: 'A' },
    { importedId: 'oldest', accountId: 'a1', date: '2026-11-24', amountCents: -400, merchant: 'Oldest' },
    { importedId: 'attention', accountId: 'a1', date: '2026-11-20', amountCents: -500, merchant: 'Attention' },
    { importedId: 'completed', accountId: 'a1', date: '2026-11-19', amountCents: -600, merchant: 'Completed' },
  ]);
  inbox.resolve('plaid:completed', { action: 'ignore' });
  inbox.resolve('plaid:attention', { action: 'import', transactionId: 'actual-attention' }, 'needs_categorization');

  const page = inbox.list({ status: 'open', offset: 1, limit: 2, paged: true });

  assert.equal(page.total, 5);
  assert.deepEqual(page.rows.map(({ id }) => id), ['plaid:a', 'plaid:b']);
  assert.deepEqual(page.attentionTransactionIds, ['actual-attention']);
});

test('persists a review proposal across inbox reloads', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json'); const receiptDir = path.join(directory, 'receipts');
  const inbox = createReviewInbox({ filePath, receiptDir, now: () => 1000 });
  inbox.stagePlaid([{ importedId: 'plaid-1', accountId: 'a1', date: '2026-11-20', amountCents: -5000, merchant: 'Corner Store' }]);
  const proposal = { id: 'proposal-1', instruction: 'Split with Alex.', categoryId: 'food', category: 'Food', note: 'Dinner.', split: { mode: 'equal', shares: [{ person: 'Alex' }] } };

  inbox.saveProposal('plaid:plaid-1', proposal);

  const reloaded = createReviewInbox({ filePath, receiptDir, now: () => 2000 });
  assert.deepEqual(reloaded.list()[0].proposal, proposal);
});

test('persists a confirmed decision before Actual and resumes it without changing fields', () => {
  const directory = temp(); const filePath = path.join(directory, 'reviews.json'); const receiptDir = path.join(directory, 'receipts');
  const inbox = createReviewInbox({ filePath, receiptDir, now: () => 1000 });
  inbox.stagePlaid([{ importedId: 'plaid-1', accountId: 'a1', date: '2026-11-20', amountCents: -5000, merchant: 'Corner Store' }]);
  inbox.saveProposal('plaid:plaid-1', { id: 'proposal-1', instruction: 'Dinner.', categoryId: 'food', category: 'Food' });
  const decision = { action: 'import', categoryId: 'food', note: 'Dinner.' };

  const started = inbox.beginConfirmation('plaid:plaid-1', 'proposal-1', decision);
  const reloaded = createReviewInbox({ filePath, receiptDir, now: () => 2000 });
  const resumed = reloaded.beginConfirmation('plaid:plaid-1', 'proposal-1', { action: 'ignore' });
  reloaded.failConfirmation('plaid:plaid-1', started.operation.id, 'Actual is busy.');
  const afterFailure = createReviewInbox({ filePath, receiptDir, now: () => 3000 }).list()[0];
  const completed = createReviewInbox({ filePath, receiptDir, now: () => 4000 }).completeConfirmation('plaid:plaid-1', started.operation.id, { status: 'complete', transactionId: 'actual-1' });

  assert.equal(resumed.operation.id, started.operation.id);
  assert.deepEqual(resumed.operation.decision, decision);
  assert.equal(afterFailure.operation.lastError, 'Actual is busy.');
  assert.equal(completed.status, 'completed');
  assert.equal(completed.resolution.transactionId, 'actual-1');
});
