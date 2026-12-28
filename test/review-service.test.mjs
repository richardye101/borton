import assert from 'node:assert/strict';
import test from 'node:test';
import { createReviewService } from '../review-service.mjs';

test('stages Plaid imports with candidate evidence and applies explicit decisions', async () => {
  const staged = []; const resolved = []; const writes = [];
  const actual = {
    async reviewCandidates() { return [{ id: 'actual-1', accountId: 'a1', date: '2026-10-21', amountCents: -5628, merchant: 'Uniqlo, Toronto', importedId: 'older-import' }]; },
    async applyReview(row) { writes.push(row); return { status: 'complete', transactionId: 'actual-1' }; },
  };
  const inbox = {
    stagePlaid(rows) { staged.push(...rows); return { staged: rows.length, existing: 0 }; },
    list() { return [{ id: 'plaid:new', source: 'plaid', importedId: 'new', accountId: 'a1', date: '2026-10-23', amountCents: -5628, merchant: 'Uniqlo' }]; },
    resolve(id, resolution) { resolved.push({ id, resolution }); return { id, status: 'completed', resolution }; },
  };
  const reviews = createReviewService({ actual, inbox });
  assert.deepEqual(await reviews.stagePlaid([{ importedId: 'new', accountId: 'a1', date: '2026-10-23', amountCents: -5628, merchant: 'Uniqlo' }]), { staged: 1, existing: 0 });
  assert.deepEqual(staged[0].candidates, [{ id: 'actual-1', merchant: 'Uniqlo, Toronto', date: '2026-10-21', amountCents: -5628, confidence: 'strong', daysApart: 2, evidence: { sameAmount: true, merchant: 'contains' } }]);
  assert.deepEqual(await reviews.resolve({ id: 'plaid:new', resolution: { action: 'merge', transactionId: 'actual-1' } }), { id: 'plaid:new', status: 'completed', resolution: { action: 'merge', transactionId: 'actual-1', status: 'complete' } });
  assert.deepEqual(writes, [{ id: 'plaid:new', source: 'plaid', importedId: 'new', accountId: 'a1', date: '2026-10-23', amountCents: -5628, merchant: 'Uniqlo', resolution: { action: 'merge', transactionId: 'actual-1' } }]);
  assert.deepEqual(resolved, [{ id: 'plaid:new', resolution: { action: 'merge', transactionId: 'actual-1', status: 'complete' } }]);
});

test('adds transient tev duplicate suggestions without changing a review or writing to Actual', async () => {
  const row = { id: 'plaid:new', source: 'plaid', merchant: 'Uniqlo', candidates: [{ id: 'actual-1', merchant: 'Uniqlo', confidence: 'strong' }] };
  let writes = 0;
  const reviews = createReviewService({
    actual: { applyReview: async () => { writes += 1; } },
    inbox: { list: () => [row] },
    tev: { matches: async () => ({ duplicate: { probability: 0.91, confidence: 0.91 } }) },
  });

  assert.deepEqual(await reviews.suggestions(), [{ ...row, candidates: [{ ...row.candidates[0], tev: { duplicate: { probability: 0.91, confidence: 0.91 } } }] }]);
  assert.equal(writes, 0);
  assert.equal('tev' in row.candidates[0], false);
});

test('preserves a paged review response while adding transient tev suggestions', async () => {
  const page = { rows: [{ id: 'plaid:new', source: 'plaid', candidates: [{ id: 'actual-1' }] }], total: 41, attentionTransactionIds: ['actual-1'] };
  const reviews = createReviewService({
    actual: {},
    inbox: { list: () => page },
    tev: { matches: async () => ({ duplicate: { probability: 0.91, confidence: 0.91 } }) },
  });

  assert.deepEqual(await reviews.suggestions({ paged: true }), {
    rows: [{ ...page.rows[0], candidates: [{ id: 'actual-1', tev: { duplicate: { probability: 0.91, confidence: 0.91 } } }] }],
    total: 41,
    attentionTransactionIds: ['actual-1'],
  });
});

test('exposes an available receipt image in review rows without leaking its file path', async () => {
  const row = { id: 'receipt:one', source: 'receipt', status: 'new', merchant: 'Corner Store', date: '2026-12-10', amountCents: 1234, imagePath: '/private/receipts/receipt-hash', mime: 'image/jpeg', hash: 'receipt-hash' };
  const reviews = createReviewService({ actual: {}, inbox: { list: () => [row] } });

  assert.deepEqual(await reviews.suggestions(), [{ id: 'receipt:one', source: 'receipt', status: 'new', merchant: 'Corner Store', date: '2026-12-10', amountCents: 1234, image: { available: true }, candidates: [] }]);
});

test('sends the owner-selected category and note only with an import decision', async () => {
  const writes = [];
  const actual = { async applyReview(row) { writes.push(row); return { status: 'complete', transactionId: 'actual-1' }; } };
  const inbox = {
    list: () => [{ id: 'plaid:new', source: 'plaid', importedId: 'new', accountId: 'a1', date: '2026-10-23', amountCents: -5628, merchant: 'Uniqlo' }],
    resolve: (id, resolution) => ({ id, resolution }),
  };
  const reviews = createReviewService({ actual, inbox });
  await reviews.resolve({ id: 'plaid:new', resolution: { action: 'import', categoryId: 'food', note: 'Dinner with Tia' } });
  assert.deepEqual(writes[0].resolution, { action: 'import', categoryId: 'food', note: 'Dinner with Tia' });
});

test('stages cleared legacy imports for review without deleting them', async () => {
  const staged = []; const queued = [];
  const calls = []; const rows = [{ transactionId: 'actual-1', importedId: 'plaid-1', accountId: 'a1', date: '2026-11-02', amountCents: -2000, merchant: 'Metrolinx' }];
  const actual = { async resetImportedTuitionCategory(options) { calls.push(options); return { rows }; } };
  const inbox = { stageLegacyImports(rows) { staged.push(...rows); return { staged: rows.length, existing: 0 }; } };
  const reviews = createReviewService({ actual, inbox, categorySuggestions: { enqueue: (rows) => queued.push(...rows) } });
  assert.deepEqual(await reviews.resetImportedTuitionCategory(), { staged: 1, existing: 0 });
  assert.deepEqual(staged, [{ transactionId: 'actual-1', importedId: 'plaid-1', accountId: 'a1', date: '2026-11-02', amountCents: -2000, merchant: 'Metrolinx' }]);
  assert.deepEqual(queued, staged);
  assert.deepEqual(calls, [{ dryRun: true }, { transactionIds: ['actual-1'] }]);
});

test('only counts the Tuition correction on a dry run', async () => {
  const actual = { async resetImportedTuitionCategory({ dryRun }) { assert.equal(dryRun, true); return { rows: [{ transactionId: 'actual-1' }] }; } };
  const reviews = createReviewService({ actual, inbox: {} });
  assert.deepEqual(await reviews.resetImportedTuitionCategory({ dryRun: true }), { count: 1 });
});

test('resolves categorization by its Actual transaction id', async () => {
  const calls = [];
  const inbox = { resolveCategorization(transactionId) { calls.push(transactionId); return { resolved: 1 }; } };

  assert.deepEqual(await createReviewService({ actual: {}, inbox }).resolveCategorization({ transactionId: 'actual-1' }), { resolved: 1 });
  assert.deepEqual(calls, ['actual-1']);
});

test('matches a receipt to the mapped account without searching unrelated accounts', async () => {
  const actual = {
    async bootstrap() { return { accounts: [{ id: 'a1', name: 'Visa' }, { id: 'a2', name: 'Other card' }] }; },
    async reviewCandidates(row) { assert.equal(row.accountId, 'a1'); return [{ id: 'actual-1', accountId: 'a1', date: '2026-11-06', amountCents: -450, merchant: 'Coffee shop' }]; },
  };
  const inbox = { list: () => [{ id: 'plaid:other', source: 'plaid', accountId: 'a2', date: '2026-11-07', amountCents: -450, merchant: 'Coffee' }] };
  const reviews = createReviewService({ actual, inbox, cardmap: { byLast4: { 1234: 'Visa' } } });
  assert.deepEqual(await reviews.matchReceipt({ receipt: { merchant: 'Coffee', date: '2026-11-07', total: 4.5, card_last4: '1234' } }), { accountId: 'a1', account: 'Visa', candidates: [{ id: 'actual-1', merchant: 'Coffee shop', date: '2026-11-06', amountCents: -450, confidence: 'strong', daysApart: 1, evidence: { sameAmount: true, merchant: 'contains' } }] });
});

test('keeps only verified same-account historical imports for audit staging', async () => {
  const staged = []; const inbox = { list: () => [], stageHistoricalPlaid: (rows) => { staged.push(...rows); return { staged: rows.length, existing: 0 }; } };
  const actual = {
    importedMatches: async (rows) => rows.filter((row) => row.importedId === 'kept').map((row) => ({ ...row, transactionId: 'actual-1' })),
  };
  const reviews = createReviewService({ actual, inbox });

  assert.deepEqual(await reviews.auditHistoricalImports([{ importedId: 'kept', accountId: 'a1' }, { importedId: 'other', accountId: 'a2' }]), { scanned: 2, matched: 1, staged: 1, existing: 0 });
  assert.deepEqual(staged, [{ importedId: 'kept', accountId: 'a1', transactionId: 'actual-1' }]);
});

test('audits historical imports in Actual-safe pages', async () => {
  const calls = [];
  const inbox = { list: () => [], stageHistoricalPlaid: (rows) => ({ staged: rows.length, existing: 0 }) };
  const actual = {
    importedMatches: async (rows) => { calls.push(rows.length); return rows.map((row) => ({ ...row, transactionId: `actual-${row.importedId}` })); },
  };
  const reviews = createReviewService({ actual, inbox });
  const rows = Array.from({ length: 501 }, (_, index) => ({ importedId: String(index), accountId: 'a1' }));

  assert.deepEqual(await reviews.auditHistoricalImports(rows), { scanned: 501, matched: 501, staged: 501, existing: 0 });
  assert.deepEqual(calls, [500, 1]);
});

test('never applies a completed historical audit record to Actual again', async () => {
  let actualWrites = 0;
  const inbox = { list: () => [{ id: 'plaid:old', source: 'plaid', status: 'completed', historical: true }] };
  const actual = { applyReview: async () => { actualWrites += 1; } };
  const reviews = createReviewService({ actual, inbox });

  await assert.rejects(() => reviews.resolve({ id: 'plaid:old', resolution: { action: 'import' } }), /Completed reviews cannot be changed/);
  assert.equal(actualWrites, 0);
});

test('attaches a receipt to an approved Actual candidate without changing the transaction', async () => {
  const resolved = [];
  const inbox = { list: () => [{ id: 'receipt:one', source: 'receipt', candidates: [{ id: 'actual-1', confidence: 'strong' }] }], resolve: (id, resolution) => { resolved.push({ id, resolution }); return { id, status: 'completed', resolution }; } };
  const reviews = createReviewService({ actual: {}, inbox });
  assert.deepEqual(await reviews.resolve({ id: 'receipt:one', resolution: { action: 'attach', transactionId: 'actual-1' } }), { id: 'receipt:one', status: 'completed', resolution: { action: 'attach', transactionId: 'actual-1', status: 'complete' } });
  assert.deepEqual(resolved, [{ id: 'receipt:one', resolution: { action: 'attach', transactionId: 'actual-1', status: 'complete' } }]);
});

test('ignores an unmatched receipt without writing to Actual', async () => {
  const resolved = [];
  const inbox = { list: () => [{ id: 'receipt:one', source: 'receipt', candidates: [] }], resolve: (id, resolution) => { resolved.push({ id, resolution }); return { id, status: 'completed', resolution }; } };
  const reviews = createReviewService({ actual: {}, inbox });

  assert.deepEqual(await reviews.resolve({ id: 'receipt:one', resolution: { action: 'ignore' } }), { id: 'receipt:one', status: 'completed', resolution: { action: 'ignore', status: 'complete' } });
  assert.deepEqual(resolved, [{ id: 'receipt:one', resolution: { action: 'ignore', status: 'complete' } }]);
});

test('stages a review-later reminder from the real transaction without editing Actual', async () => {
  const staged = []; const actual = {
    async findTransactions({ transactionId }) { assert.equal(transactionId, 'actual-1'); return [{ id: 'actual-1', date: '2026-11-08', merchant: 'Corner Store', account: 'Visa', amountCents: 4250 }]; },
  };
  const inbox = { stageManual: (row) => { staged.push(row); return { staged: 1, existing: 0, row }; }, list: () => [] };
  const reviews = createReviewService({ actual, inbox });
  assert.deepEqual(await reviews.stageManual({ transactionId: 'actual-1', note: 'Waiting for a repayment.' }), { staged: 1, existing: 0, row: { transactionId: 'actual-1', date: '2026-11-08', merchant: 'Corner Store', account: 'Visa', amountCents: 4250, note: 'Waiting for a repayment.' } });
  assert.deepEqual(staged, [{ transactionId: 'actual-1', date: '2026-11-08', merchant: 'Corner Store', account: 'Visa', amountCents: 4250, note: 'Waiting for a repayment.' }]);
});

test('builds a persisted category, note, and split proposal from the owner instruction without writing to Actual', async () => {
  const row = { id: 'plaid:one', source: 'plaid', status: 'new', importedId: 'plaid-1', accountId: 'a1', account: 'Visa', date: '2026-11-20', amountCents: -5000, merchant: 'Corner Store' };
  const categories = [{ id: 'food', name: 'Food' }, { id: 'travel', name: 'Travel' }];
  let modelInput; let stored; let actualWrites = 0;
  const actual = {
    async bootstrap() { return { categories }; },
    async applyReview() { actualWrites += 1; },
  };
  const inbox = {
    list: () => [row],
    saveProposal(id, proposal) { assert.equal(id, row.id); stored = { ...row, proposal }; return stored; },
  };
  const reviews = createReviewService({
    actual, inbox,
    suggestReview: async (input) => {
      modelInput = input;
      return { category: 'food', note: 'Dinner with Alex.', split: { mode: 'equal', shares: [{ person: 'Alex', value: 0 }] } };
    },
  });

  const result = await reviews.propose({ id: row.id, instruction: 'Split this with Alex and note it was dinner.' });

  assert.equal(modelInput.instruction, 'Split this with Alex and note it was dinner.');
  assert.deepEqual(modelInput.categories, ['Food', 'Travel']);
  assert.equal(result.proposal.categoryId, 'food');
  assert.equal(result.proposal.category, 'Food');
  assert.equal(result.proposal.note, 'Dinner with Alex.');
  assert.deepEqual(result.proposal.split, { mode: 'equal', shares: [{ person: 'Alex' }] });
  assert.ok(result.proposal.id);
  assert.deepEqual(stored.proposal, result.proposal);
  assert.equal(actualWrites, 0);
});

test('rejects a model category outside the allowed list before persisting a proposal', async () => {
  const row = { id: 'plaid:one', source: 'plaid', status: 'new', importedId: 'plaid-1', accountId: 'a1', date: '2026-11-20', amountCents: -5000, merchant: 'Corner Store' };
  let saved = false;
  const reviews = createReviewService({
    actual: { async bootstrap() { return { categories: [{ id: 'food', name: 'Food' }] }; } },
    inbox: { list: () => [row], saveProposal() { saved = true; } },
    suggestReview: async () => ({ category: 'Salary', note: '', split: { mode: 'none', shares: [] } }),
  });
  await assert.rejects(() => reviews.propose({ id: row.id, instruction: 'Classify this.' }), /allowed expense category/);
  assert.equal(saved, false);
});

test('keeps review-later reminders out of instruction proposals', async () => {
  const row = { id: 'manual:one', source: 'manual', status: 'later', transactionId: 'actual-1' };
  const reviews = createReviewService({ actual: {}, inbox: { list: () => [row] }, suggestReview: assert.fail });
  await assert.rejects(() => reviews.propose({ id: row.id, instruction: 'Categorize this.' }), /cannot use instruction-based review/);
});

test('resumes a confirmed review with its persisted operation and decision', async () => {
  const row = { id: 'plaid:one', source: 'plaid', status: 'new', importedId: 'plaid-1', accountId: 'a1', date: '2026-11-20', amountCents: -5000, merchant: 'Corner Store', proposal: { id: 'proposal-1', categoryId: 'food' } };
  const writes = [];
  const actual = {
    async bootstrap() { return { categories: [{ id: 'food', name: 'Food' }] }; },
    async applyReview(review) { writes.push(review); if (writes.length === 1) throw new Error('Actual is busy.'); return { status: 'complete', transactionId: 'actual-1' }; },
  };
  const inbox = {
    list: () => [row],
    beginConfirmation(id, proposalId, decision) {
      assert.equal(id, row.id);
      if (!row.operation) row.operation = { id: 'operation-1', proposalId, decision, status: 'pending' };
      return row;
    },
    failConfirmation(id, operationId, message) { row.operation.lastError = message; },
    completeConfirmation(id, operationId, result) { row.status = 'completed'; row.resolution = { ...row.operation.decision, ...result }; return row; },
  };
  const reviews = createReviewService({ actual, inbox });
  const decision = { action: 'import', categoryId: 'food', note: 'Dinner.' };

  await assert.rejects(() => reviews.confirm({ id: row.id, proposalId: 'proposal-1', resolution: decision }), /Actual is busy/);
  const completed = await reviews.confirm({ id: row.id, proposalId: 'proposal-1', resolution: { action: 'ignore', categoryId: 'travel' } });

  assert.equal(writes[0].operationId, 'operation-1');
  assert.equal(writes[1].operationId, 'operation-1');
  assert.deepEqual(writes[1].resolution, decision);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.resolution.transactionId, 'actual-1');
});

test('routes confirmed bank, existing Actual, and receipt reviews through source-specific writers', async () => {
  const cases = [
    { row: { id: 'plaid:new', source: 'plaid', status: 'new', proposal: { id: 'proposal-1' } }, resolution: { action: 'import', categoryId: 'food', note: 'Dinner.' } },
    { row: { id: 'plaid:matched', source: 'plaid', status: 'new', candidates: [{ id: 'actual-match' }], proposal: { id: 'proposal-1' } }, resolution: { action: 'merge', transactionId: 'actual-match', categoryId: 'food' } },
    { row: { id: 'legacy:one', source: 'legacy_import', status: 'new', transactionId: 'actual-legacy', proposal: { id: 'proposal-1' } }, resolution: { action: 'apply', categoryId: 'food', note: 'Dinner.' } },
    { row: { id: 'plaid:categorized', source: 'plaid', status: 'needs_categorization', resolution: { transactionId: 'actual-categorize' }, proposal: { id: 'proposal-1' } }, resolution: { action: 'apply', categoryId: 'food' } },
    { row: { id: 'receipt:matched', source: 'receipt', status: 'unmatched', candidates: [{ id: 'actual-receipt' }], proposal: { id: 'proposal-1' } }, resolution: { action: 'attach', transactionId: 'actual-receipt', categoryId: 'food' } },
    { row: { id: 'receipt:new', source: 'receipt', status: 'unmatched', accountId: 'a1', proposal: { id: 'proposal-1' } }, resolution: { action: 'create', categoryId: 'food' } },
  ];
  const writes = [];
  const actual = {
    async bootstrap() { return { categories: [{ id: 'food' }], accounts: [{ id: 'a1' }] }; },
    async applyReview(review) { writes.push(['applyReview', review]); return { status: 'complete', transactionId: 'actual-new' }; },
    async applyLegacyReview(review) { writes.push(['applyLegacyReview', review]); return { status: 'complete', transactionId: review.transactionId }; },
    async applyReceiptReview(review) { writes.push(['applyReceiptReview', review]); return { status: 'complete', transactionId: review.resolution.transactionId || 'actual-receipt-new' }; },
  };

  for (const { row, resolution } of cases) {
    const inbox = {
      list: () => [row],
      beginConfirmation(id, proposalId, decision) { row.operation = { id: `op-${id}`, proposalId, decision, status: 'pending' }; return row; },
      failConfirmation() {},
      completeConfirmation(id, operationId, result) { row.status = 'completed'; row.resolution = result; return row; },
    };
    await createReviewService({ actual, inbox }).confirm({ id: row.id, proposalId: 'proposal-1', resolution });
  }

  assert.deepEqual(writes.map(([writer, review]) => [writer, review.resolution.action, review.resolution.transactionId || review.transactionId || '', review.operationId]), [
    ['applyReview', 'import', '', 'op-plaid:new'],
    ['applyReview', 'merge', 'actual-match', 'op-plaid:matched'],
    ['applyLegacyReview', 'import', 'actual-legacy', 'op-legacy:one'],
    ['applyLegacyReview', 'import', 'actual-categorize', 'op-plaid:categorized'],
    ['applyReceiptReview', 'attach', 'actual-receipt', 'op-receipt:matched'],
    ['applyReceiptReview', 'create', '', 'op-receipt:new'],
  ]);
});

test('rejects receipt matches that point to a pending bank import', async () => {
  const row = { id: 'receipt:one', source: 'receipt', status: 'unmatched', candidates: [{ id: 'plaid:pending' }], proposal: { id: 'proposal-1' } };
  let began = false;
  const inbox = { list: () => [row], beginConfirmation() { began = true; } };
  const actual = { async bootstrap() { return { categories: [{ id: 'food' }] }; }, async applyReceiptReview() { throw new Error('Must not write.'); } };

  await assert.rejects(() => createReviewService({ actual, inbox }).confirm({ id: row.id, proposalId: 'proposal-1', resolution: { action: 'attach', transactionId: 'plaid:pending', categoryId: 'food' } }), /available Actual transaction/);
  assert.equal(began, false);
});

test('requires an Actual account before creating an expense from a receipt', async () => {
  const row = { id: 'receipt:one', source: 'receipt', status: 'unmatched', proposal: { id: 'proposal-1' } };
  let began = false;
  const inbox = { list: () => [row], beginConfirmation() { began = true; } };
  const actual = { async bootstrap() { return { categories: [{ id: 'food' }], accounts: [] }; }, async applyReceiptReview() { throw new Error('Must not write.'); } };

  await assert.rejects(() => createReviewService({ actual, inbox }).confirm({ id: row.id, proposalId: 'proposal-1', resolution: { action: 'create', categoryId: 'food' } }), /Choose an Actual account/);
  assert.equal(began, false);
});

test('rejects pending bank imports as merge targets', async () => {
  const row = { id: 'plaid:one', source: 'plaid', status: 'new', candidates: [{ id: 'plaid:pending' }], proposal: { id: 'proposal-1' } };
  let wrote = false;
  const inbox = {
    list: () => [row],
    beginConfirmation(id, proposalId, decision) { return { operation: { id: 'operation-1', decision } }; },
    completeConfirmation(id, operationId, result) { return result; },
  };
  const actual = { async bootstrap() { return { categories: [{ id: 'food' }] }; }, async applyReview() { wrote = true; return { status: 'complete' }; } };

  await assert.rejects(() => createReviewService({ actual, inbox }).confirm({ id: row.id, proposalId: 'proposal-1', resolution: { action: 'merge', transactionId: 'plaid:pending', categoryId: 'food' } }), /available matched transaction/);
  assert.equal(wrote, false);
});
