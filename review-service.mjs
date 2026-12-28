import { rankReviewCandidates } from './review-inbox.mjs';
import crypto from 'node:crypto';

export function createReviewService({ actual, inbox, receiptQueue, categorySuggestions, cardmap = {}, suggestReview, tev } = {}) {
  if (!actual || !inbox) throw new Error('actual and inbox are required.');
  const find = (id) => inbox.list({ status: 'all' }).find((row) => row.id === id);
  const receiptSummary = (row) => ({
    id: row.id,
    status: row.status,
    stage: row.status === 'completed' ? 'settled' : row.imageExpiredAt ? 'image_expired' : row.localOcr?.stage || row.status,
    uploadedAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row.localOcr ? { processing: { elapsedMs: row.localOcr.elapsedMs, startedAt: row.localOcr.startedAt, completedAt: row.localOcr.completedAt } } : {}),
    extraction: { merchant: row.merchant || '', date: row.date || '', amountCents: Number.isSafeInteger(row.amountCents) ? Math.abs(row.amountCents) : undefined, cardLast4: row.card_last4 || '', account: row.account || '' },
    match: { candidates: (row.candidates || []).map(({ id, merchant, date, amountCents, confidence, evidence }) => ({ id, merchant, date, amountCents, confidence, evidence })) },
    ...(row.lastError ? { lastError: row.lastError } : {}),
    ...(row.resolution ? { resolution: { action: row.resolution.action || '', transactionId: row.resolution.transactionId || '', status: row.resolution.status || row.operation?.result?.status || 'complete' } } : {}),
    image: { available: Boolean(row.imagePath), ...(row.imageExpiresAt && !row.imageExpiredAt ? { expiresAt: row.imageExpiresAt } : {}), ...(row.imageExpiredAt ? { expiredAt: row.imageExpiredAt } : {}) },
  });
  const reviewRow = (row) => {
    const { imagePath, mime, hash, ...safeRow } = row;
    return row.source === 'receipt'
      ? { ...safeRow, image: { available: Boolean(imagePath) && !row.imageExpiredAt } }
      : safeRow;
  };
  const suggestions = async (query) => {
    const result = inbox.list(query);
    const rows = Array.isArray(result) ? result : result.rows;
    const suggested = await Promise.all(rows.map(async (row) => ({
      ...reviewRow(row),
      candidates: await Promise.all((row.candidates || []).map(async (candidate) => {
        const decision = (row.source === 'receipt' ? (await tev?.matches({ review: row, candidate }))?.receiptMatch : (await tev?.matches({ review: row, candidate }))?.duplicate);
        return decision ? { ...candidate, tev: { [row.source === 'receipt' ? 'receiptMatch' : 'duplicate']: decision } } : candidate;
      })),
    })));
    return Array.isArray(result) ? suggested : { ...result, rows: suggested };
  };
  return {
    suggestions,
    list: (query) => inbox.list(query),
    async propose({ id, instruction } = {}) {
      const row = find(id);
      if (!row || row.status === 'completed' || row.historical || !['plaid', 'legacy_import', 'receipt'].includes(row.source)) throw new Error('This review cannot use instruction-based review.');
      const text = String(instruction || '').trim();
      if (!text || text.length > 1000) throw new Error('Enter an instruction of up to 1,000 characters.');
      if (!suggestReview) throw new Error('Instruction suggestions are unavailable.');
      if (!row.merchant || !/^\d{4}-\d{2}-\d{2}$/.test(row.date || '') || !Number.isSafeInteger(row.amountCents) || !Math.abs(row.amountCents)) throw new Error('Review details are incomplete.');
      const allowed = (await actual.bootstrap()).categories || [];
      if (!allowed.length) throw new Error('No expense categories are available.');
      const result = await suggestReview({
        instruction: text,
        transaction: { source: row.source, merchant: row.merchant, date: row.date, amountCents: row.amountCents, account: row.account || '', institution: row.institution || '', note: row.note || '' },
        categories: allowed.map(({ name }) => name),
        currentSuggestion: row.suggestion?.category || '',
      });
      const category = allowed.find((entry) => entry.name.toLowerCase() === String(result?.category || '').trim().toLowerCase());
      if (!category) throw new Error('The model did not choose an allowed expense category.');
      const note = String(result?.note || '').trim();
      if (note.length > 1000) throw new Error('The proposed note is too long.');
      const proposedSplit = result?.split || { mode: 'none', shares: [] };
      let split = { mode: 'none', shares: [] };
      if (proposedSplit.mode !== 'none') {
        const mode = String(proposedSplit.mode || '');
        if (!['equal', 'amount', 'percent'].includes(mode) || !Array.isArray(proposedSplit.shares) || !proposedSplit.shares.length || proposedSplit.shares.length > 20) throw new Error('The model returned an invalid split proposal.');
        const names = proposedSplit.shares.map((share) => String(share?.person || '').trim());
        if (names.some((name) => !name || name.length > 80) || new Set(names.map((name) => name.toLowerCase())).size !== names.length) throw new Error('The model returned invalid split recipients.');
        const shares = proposedSplit.shares.map((share, index) => ({ person: names[index], ...(mode === 'equal' ? {} : { value: Number(share.value) }) }));
        if (shares.some((share) => mode !== 'equal' && (!Number.isFinite(share.value) || share.value <= 0)) || (mode === 'percent' && shares.reduce((sum, share) => sum + share.value, 0) >= 100) || (mode === 'amount' && Math.round(shares.reduce((sum, share) => sum + share.value, 0) * 100) >= Math.abs(row.amountCents))) throw new Error('The model returned invalid split amounts.');
        split = { mode, shares };
      }
      return inbox.saveProposal(id, { id: crypto.randomUUID(), instruction: text, categoryId: category.id, category: category.name, note, split });
    },
    async confirm({ id, proposalId, resolution } = {}) {
      const row = find(id);
      if (!row || row.status === 'completed' || row.historical || row.source === 'manual') throw new Error('This review cannot be confirmed.');
      const existingTransactionReview = row.source === 'legacy_import' || (row.source === 'plaid' && row.status === 'needs_categorization');
      let decision = row.operation?.status === 'pending' ? row.operation.decision : null;
      if (!decision) {
        if (!row.proposal || row.proposal.id !== proposalId || !resolution || typeof resolution !== 'object') throw new Error('Confirm the current review proposal.');
        const boot = await actual.bootstrap();
        const categories = boot.categories || [];
        const categoryId = String(resolution.categoryId || '');
        if (!categories.some((category) => category.id === categoryId)) throw new Error('Choose an allowed expense category.');
        const note = String(resolution.note || '').trim();
        if (note.length > 1000) throw new Error('The note is too long.');
        const splitInput = resolution.split || { mode: 'none', shares: [] };
        const splitMode = String(splitInput.mode || 'none');
        let split;
        if (splitMode !== 'none') {
          if (!['equal', 'amount', 'percent'].includes(splitMode) || !Array.isArray(splitInput.shares) || !splitInput.shares.length || splitInput.shares.length > 20) throw new Error('Choose a valid split.');
          const people = splitInput.shares.map((share) => String(share?.person || '').trim());
          if (people.some((person) => !person || person.length > 80) || new Set(people.map((person) => person.toLowerCase())).size !== people.length) throw new Error('Give each split a unique person.');
          const shares = splitInput.shares.map((share, index) => ({ person: people[index], ...(splitMode === 'equal' ? {} : { value: Number(share.value) }) }));
          if (shares.some((share) => splitMode !== 'equal' && (!Number.isFinite(share.value) || share.value <= 0)) || (splitMode === 'percent' && shares.reduce((sum, share) => sum + share.value, 0) >= 100) || (splitMode === 'amount' && Math.round(shares.reduce((sum, share) => sum + share.value, 0) * 100) >= Math.abs(row.amountCents))) throw new Error('Enter valid split amounts.');
          split = { mode: splitMode, shares };
        }
        const fields = { categoryId, ...(note ? { note } : {}), ...(split ? { split } : {}) };
        if (existingTransactionReview) {
          if (resolution.action !== 'apply') throw new Error('Choose how to apply this existing transaction review.');
          const transactionId = row.transactionId || row.resolution?.transactionId;
          if (!transactionId) throw new Error('The reviewed Actual transaction is unavailable.');
          decision = { action: 'apply', transactionId, ...fields };
        } else if (row.source === 'plaid') {
          if (resolution.action === 'merge') {
            const transactionId = String(resolution.transactionId || '');
            if (!transactionId || transactionId.startsWith('plaid:') || !row.candidates?.some((candidate) => candidate.id === transactionId)) throw new Error('Choose an available matched transaction.');
            decision = { action: 'merge', transactionId, ...fields };
          } else if (resolution.action === 'import') decision = { action: 'import', ...fields };
          else throw new Error('Choose whether to import separately or use a matched transaction.');
        } else if (row.source === 'receipt') {
          if (resolution.action === 'attach') {
            const transactionId = String(resolution.transactionId || '');
            if (!transactionId || transactionId.startsWith('plaid:') || !row.candidates?.some((candidate) => candidate.id === transactionId)) throw new Error('Choose an available Actual transaction.');
            decision = { action: 'attach', transactionId, ...fields };
          } else if (resolution.action === 'create') {
            const accountId = String(resolution.accountId || row.accountId || '');
            if (!accountId || !boot.accounts?.some((account) => account.id === accountId && !account.closed)) throw new Error('Choose an Actual account for this receipt.');
            decision = { action: 'create', accountId, ...fields };
          } else throw new Error('Choose whether to attach the receipt or create an expense.');
        } else throw new Error('This review source is not supported.');
      }
      const operation = inbox.beginConfirmation(id, proposalId, decision);
      const confirmed = operation.operation.decision;
      try {
        let result;
        if (existingTransactionReview) {
          result = await actual.applyLegacyReview({ ...row, transactionId: confirmed.transactionId, operationId: operation.operation.id, resolution: { action: 'import', categoryId: confirmed.categoryId, ...(confirmed.note ? { note: confirmed.note } : {}), ...(confirmed.split ? { split: confirmed.split } : {}) } });
        } else if (row.source === 'plaid') {
          result = await actual.applyReview({ ...row, operationId: operation.operation.id, resolution: confirmed });
        } else result = await actual.applyReceiptReview({ ...row, operationId: operation.operation.id, resolution: confirmed });
        return inbox.completeConfirmation(id, operation.operation.id, result);
      } catch (error) {
        inbox.failConfirmation(id, operation.operation.id, error.message);
        throw error;
      }
    },
    async stagePlaid(rows = []) {
      const prepared = [];
      for (const row of rows) prepared.push({ ...row, candidates: rankReviewCandidates(row, await actual.reviewCandidates(row)) });
      const result = inbox.stagePlaid(prepared);
      if (result.staged) categorySuggestions?.enqueue(prepared);
      return result;
    },
    async auditHistoricalImports(rows = []) {
      const matches = [];
      for (let index = 0; index < rows.length; index += 500) matches.push(...await actual.importedMatches(rows.slice(index, index + 500)));
      return { scanned: rows.length, matched: matches.length, ...inbox.stageHistoricalPlaid(matches) };
    },
    async resetImportedTuitionCategory({ dryRun = false } = {}) {
      const preview = await actual.resetImportedTuitionCategory({ dryRun: true });
      if (dryRun) return { count: preview.rows.length };
      const staged = inbox.stageLegacyImports(preview.rows);
      if (staged.staged) categorySuggestions?.enqueue(preview.rows);
      await actual.resetImportedTuitionCategory({ transactionIds: preview.rows.map((row) => row.transactionId) });
      return staged;
    },
    async stageManual({ transactionId, note = '' } = {}) {
      if (!transactionId) throw new Error('Choose a transaction to review later.');
      const row = (await actual.findTransactions({ transactionId }))[0];
      if (!row) throw new Error('That transaction is no longer available.');
      return inbox.stageManual({ transactionId: row.id, date: row.date, merchant: row.merchant, account: row.account, amountCents: row.amountCents, note });
    },
    async matchReceipt({ row, receipt } = {}) {
      const accountName = cardmap.byLast4?.[receipt?.card_last4];
      if (!accountName || !receipt?.date || !Number.isFinite(Number(receipt.total))) return { candidates: [] };
      const account = (await actual.bootstrap()).accounts.find((candidate) => candidate.name.toLowerCase() === String(accountName).toLowerCase());
      if (!account) return { candidates: [] };
      const incoming = { importedId: row?.id || `receipt:${receipt.card_last4}`, accountId: account.id, date: receipt.date, amountCents: -Math.round(receipt.total * 100), merchant: receipt.merchant };
      const stagedPlaid = inbox.list({ status: 'open' }).filter((candidate) => candidate.source === 'plaid');
      return { accountId: account.id, account: account.name, candidates: rankReviewCandidates(incoming, [...await actual.reviewCandidates(incoming), ...stagedPlaid]) };
    },
    async resolve({ id, resolution } = {}) {
      const row = find(id); if (!row) throw new Error('Review not found.');
      if (row.status === 'completed' || row.historical) throw new Error('Completed reviews cannot be changed.');
      if (row.source === 'receipt') {
        if (resolution?.action === 'ignore') return inbox.resolve(id, { action: 'ignore', status: 'complete' });
        if (resolution?.action !== 'attach' || !row.candidates?.some((candidate) => candidate.id === resolution.transactionId) || String(resolution.transactionId).startsWith('plaid:')) throw new Error('Choose an approved Actual transaction for this receipt.');
        return inbox.resolve(id, { ...resolution, status: 'complete' });
      }
      if (row.source === 'manual') {
        if (resolution?.action !== 'complete') throw new Error('Review-later items can only be marked complete.');
        return inbox.resolve(id, { action: 'complete', status: 'complete' });
      }
      if (row.source === 'legacy_import') {
        if (resolution?.action === 'ignore') return inbox.resolve(id, { action: 'ignore', status: 'complete' });
        const result = await actual.applyLegacyReview({ ...row, resolution });
        return inbox.resolve(id, { ...resolution, ...result });
      }
      if (row.source !== 'plaid') throw new Error('Review source is not supported.');
      const result = await actual.applyReview({ ...row, resolution });
      return inbox.resolve(id, { ...resolution, ...result });
    },
    resolveCategorization({ transactionId } = {}) {
      if (!transactionId) throw new Error('Transaction id is required.');
      return inbox.resolveCategorization(transactionId);
    },
    receipts: () => inbox.list({ status: 'all' }).filter((row) => row.source === 'receipt').map(receiptSummary),
    receiptImage({ id } = {}) {
      const row = find(id);
      if (!row || row.source !== 'receipt') throw new Error('Receipt not found.');
      const { buffer, mime } = inbox.readReceipt(id);
      return { buffer, mime };
    },
    retryReceipt({ id } = {}) {
      const row = find(id);
      if (!row || row.source !== 'receipt' || row.status !== 'failed') throw new Error('Choose a failed receipt to retry.');
      if (!receiptQueue) throw new Error('Receipt retries are unavailable.');
      return receiptQueue.retry(id);
    },
    reprocessReceipt({ id } = {}) {
      const row = find(id);
      if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      if (!receiptQueue) throw new Error('Receipt reprocessing is unavailable.');
      return receiptQueue.reprocess([id])[0];
    },
    reprocessReceipts({ ids } = {}) {
      if (!receiptQueue) throw new Error('Receipt reprocessing is unavailable.');
      return { rows: receiptQueue.reprocess(ids).map((row) => ({ id: row.id, status: row.status })) };
    },
    stageReceipts(files = []) {
      if (!receiptQueue) throw new Error('Receipt uploads are unavailable.');
      return receiptQueue.enqueue(files);
    },
    cleanup: () => receiptQueue?.cleanup() || inbox.cleanup(),
  };
}
