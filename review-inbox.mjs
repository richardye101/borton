import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DAY = 86_400_000;
const cleanMerchant = (value = '') => String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dateDistance = (left, right) => Math.abs(Date.parse(`${left}T12:00:00Z`) - Date.parse(`${right}T12:00:00Z`)) / DAY;
const confidence = (score) => score >= 8 ? 'strong' : score >= 5 ? 'review' : 'weak';
const clone = (value) => structuredClone(value);

export function rankReviewCandidates(row, existing = []) {
  return existing
    .filter((candidate) => candidate?.id && candidate.accountId === row.accountId && candidate.amountCents === row.amountCents && candidate.importedId !== row.importedId)
    .map((candidate) => {
      const daysApart = dateDistance(row.date, candidate.date);
      if (!Number.isFinite(daysApart) || daysApart > 21) return null;
      const merchant = cleanMerchant(row.merchant), current = cleanMerchant(candidate.merchant);
      const merchantScore = merchant === current ? 7 : merchant && current && (merchant.includes(current) || current.includes(merchant)) ? 5 : 0;
      const score = merchantScore + (daysApart <= 1 ? 5 : daysApart <= 3 ? 3 : daysApart <= 7 ? 2 : daysApart <= 14 ? 1 : 0);
      return { id: candidate.id, merchant: candidate.merchant, date: candidate.date, amountCents: candidate.amountCents, confidence: confidence(score), daysApart, evidence: { sameAmount: true, merchant: merchantScore === 7 ? 'exact' : merchantScore ? 'contains' : 'none' }, score };
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score || left.daysApart - right.daysApart)
    .map(({ score, ...candidate }) => candidate);
}

export function createReviewInbox({ filePath, receiptDir, now = Date.now } = {}) {
  if (!filePath || !receiptDir) throw new Error('filePath and receiptDir are required.');
  const read = () => {
    if (!fs.existsSync(filePath)) return { version: 1, reviews: [] };
    const state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (state.version !== 1 || !Array.isArray(state.reviews)) throw new Error('Unreadable reviews inbox; preserve the file before recovery.');
    return state;
  };
  let state = read();
  const save = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporary = `${filePath}.tmp`; const fd = fs.openSync(temporary, 'w', 0o600);
    try { fs.fchmodSync(fd, 0o600); fs.writeFileSync(fd, JSON.stringify(state)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temporary, filePath); fs.chmodSync(filePath, 0o600);
  };
  const status = (row) => row.candidates?.length ? 'match' : 'new';
  const publicRow = (row) => clone(row);
  const suggestionRow = (id) => {
    const row = state.reviews.find((entry) => entry.id === id);
    if (!row || !['plaid', 'legacy_import'].includes(row.source)) throw new Error('Import review not found.');
    return row;
  };
  const requeueReceipts = (ids, nextAt) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) throw new Error('Choose one or more unique receipts to reprocess.');
    const rows = ids.map((id) => state.reviews.find((entry) => entry.id === id));
    if (rows.some((row) => !row || row.source !== 'receipt')) throw new Error('Receipt review not found.');
    if (rows.some((row) => row.status === 'completed' || row.status === 'processing' || row.operation?.status === 'pending')) throw new Error('A selected receipt cannot be reprocessed.');
    if (rows.some((row) => !row.imagePath || !fs.existsSync(row.imagePath))) throw new Error('A selected receipt image is no longer available.');
    for (const row of rows) {
      for (const key of ['merchant', 'date', 'total', 'currency', 'subtotal', 'tax', 'card_last4', 'line_items', 'review_warnings', 'amountCents', 'accountId', 'account', 'candidates', 'proposal', 'localOcr', 'lastError', 'nextAt']) delete row[key];
      Object.assign(row, { status: 'queued', candidates: [], nextAt, updatedAt: now() });
    }
    save();
    return rows.map(publicRow);
  };
  let recovered = false;
  for (const row of state.reviews) {
    if (row.source === 'receipt' && row.status === 'processing') {
      Object.assign(row, { status: 'retrying', lastError: 'Processing interrupted; retrying.', nextAt: now(), updatedAt: now() });
      recovered = true;
    }
    if (row.source === 'receipt' && row.status === 'completed' && row.imagePath && !row.imageExpiresAt) {
      row.imageExpiresAt = (row.updatedAt || now()) + 7 * DAY;
      delete row.expiresAt;
      recovered = true;
    }
    if (['plaid', 'legacy_import'].includes(row.source) && row.suggestion?.status === 'processing') {
      Object.assign(row.suggestion, { status: 'queued', lastError: 'Processing interrupted; retrying.', nextAt: now() });
      row.updatedAt = now();
      recovered = true;
    }
  }
  if (recovered) save();
  save();
  return {
    stagePlaid(rows = []) {
      let staged = 0; let existing = 0;
      for (const input of rows) {
        if (!input?.importedId || !input.accountId || !input.date || !Number.isSafeInteger(input.amountCents) || !String(input.merchant || '').trim()) continue;
        const id = `plaid:${input.importedId}`;
        const found = state.reviews.find((row) => row.id === id);
        if (found) { existing += 1; continue; }
        state.reviews.push({ id, source: 'plaid', status: status(input), importedId: input.importedId, accountId: input.accountId, account: String(input.account || ''), institution: String(input.institution || ''), date: input.date, amountCents: input.amountCents, merchant: String(input.merchant).trim(), candidates: clone(input.candidates || []), suggestion: { status: 'queued', attempts: 0, nextAt: now(), lastError: '' }, createdAt: now(), updatedAt: now(), audit: [] }); staged += 1;
      }
      if (staged) save();
      return { staged, existing };
    },
    stageLegacyImports(rows = []) {
      let staged = 0; let existing = 0;
      for (const input of rows) {
        if (!input?.transactionId || !input.importedId || !input.accountId || !input.date || !Number.isSafeInteger(input.amountCents) || !String(input.merchant || '').trim()) continue;
        const id = `legacy:${input.transactionId}`;
        if (state.reviews.some((row) => row.id === id)) { existing += 1; continue; }
        state.reviews.push({ id, source: 'legacy_import', status: 'new', transactionId: input.transactionId, importedId: input.importedId, accountId: input.accountId, account: String(input.account || ''), institution: '', date: input.date, amountCents: input.amountCents, merchant: String(input.merchant).trim(), note: String(input.note || '').trim(), categoryTargetIds: clone(input.categoryTargetIds || []), candidates: clone(input.candidates || []), suggestion: { status: 'queued', attempts: 0, nextAt: now(), lastError: '' }, createdAt: now(), updatedAt: now(), audit: [] }); staged += 1;
      }
      if (staged) save();
      return { staged, existing };
    },
    stageHistoricalPlaid(rows = []) {
      let staged = 0; let existing = 0;
      for (const input of rows) {
        if (!input?.importedId || !input.accountId || !input.transactionId || !input.date || !Number.isSafeInteger(input.amountCents) || !String(input.merchant || '').trim()) continue;
        const id = `plaid:${input.importedId}`;
        if (state.reviews.some((row) => row.id === id)) { existing += 1; continue; }
        state.reviews.push({ id, source: 'plaid', status: 'completed', historical: true, importedId: input.importedId, accountId: input.accountId, account: String(input.account || ''), institution: String(input.institution || ''), date: input.date, amountCents: input.amountCents, merchant: String(input.merchant).trim(), candidates: [{ id: input.transactionId, confidence: 'exact', daysApart: 0, evidence: { sameImportId: true } }], resolution: { action: 'already_imported', transactionId: input.transactionId, status: 'complete' }, createdAt: now(), updatedAt: now(), audit: [{ at: now(), decision: { action: 'already_imported', transactionId: input.transactionId, status: 'complete' } }] }); staged += 1;
      }
      if (staged) save();
      return { staged, existing };
    },
    stageManual(input = {}) {
      if (!input.transactionId || !/^\d{4}-\d{2}-\d{2}$/.test(input.date || '') || !Number.isSafeInteger(input.amountCents) || !String(input.merchant || '').trim()) throw new Error('Choose a valid transaction to review later.');
      const found = state.reviews.find((row) => row.source === 'manual' && row.transactionId === input.transactionId && row.status !== 'completed');
      if (found) return { staged: 0, existing: 1, row: publicRow(found) };
      const row = { id: `manual:${crypto.randomUUID()}`, source: 'manual', status: 'later', transactionId: String(input.transactionId), date: input.date, merchant: String(input.merchant).trim(), account: String(input.account || ''), amountCents: input.amountCents, note: String(input.note || '').trim(), candidates: [], createdAt: now(), updatedAt: now(), audit: [] };
      state.reviews.push(row); save(); return { staged: 1, existing: 0, row: publicRow(row) };
    },
    stageReceipt(file = {}) {
      const bytes = Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer || '');
      if (!bytes.length || !file.mime) throw new Error('Receipt image is required.');
      const hash = crypto.createHash('sha256').update(bytes).digest('hex'); const id = `receipt:${hash}`;
      const found = state.reviews.find((row) => row.id === id); if (found) return publicRow(found);
      fs.mkdirSync(receiptDir, { recursive: true, mode: 0o700 }); const imagePath = path.join(receiptDir, hash);
      fs.writeFileSync(imagePath, bytes, { mode: 0o600 }); fs.chmodSync(imagePath, 0o600);
      const row = { id, source: 'receipt', status: 'queued', imagePath, mime: file.mime, hash, createdAt: now(), updatedAt: now(), candidates: [], audit: [] };
      state.reviews.push(row); save(); return publicRow(row);
    },
    readReceipt(id) {
      const row = state.reviews.find((entry) => entry.id === id);
      if (!row || row.source !== 'receipt' || !row.imagePath || !fs.existsSync(row.imagePath)) throw new Error('Receipt image is no longer available.');
      return { buffer: fs.readFileSync(row.imagePath), mime: row.mime, path: row.imagePath };
    },
    startReceipt(id) {
      const row = state.reviews.find((entry) => entry.id === id); if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      Object.assign(row, { status: 'processing', lastError: '', nextAt: null, updatedAt: now() }); save(); return publicRow(row);
    },
    updateReceiptProgress(id, progress = {}) {
      const row = state.reviews.find((entry) => entry.id === id); if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      const stage = String(progress.stage || '');
      if (!['queued', 'ocr', 'structuring', 'validating', 'ready', 'failed'].includes(stage)) throw new Error('Invalid receipt OCR stage.');
      const localOcr = { stage };
      if (Number.isFinite(progress.elapsedMs) && progress.elapsedMs >= 0) localOcr.elapsedMs = progress.elapsedMs;
      for (const key of ['startedAt', 'completedAt']) if (typeof progress[key] === 'string') localOcr[key] = progress[key];
      row.localOcr = localOcr; row.updatedAt = now(); save(); return publicRow(row);
    },
    completeReceipt(id, extraction = {}) {
      const row = state.reviews.find((entry) => entry.id === id); if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      Object.assign(row, clone(extraction), { status: extraction.status === 'failed' ? 'failed' : status(extraction), updatedAt: now() }); save(); return publicRow(row);
    },
    retryReceipt(id, error, nextAt) {
      const row = state.reviews.find((entry) => entry.id === id); if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      Object.assign(row, { status: 'retrying', lastError: String(error || ''), nextAt, updatedAt: now() }); save(); return publicRow(row);
    },
    requeueReceipt(id, nextAt = now()) { return requeueReceipts([id], nextAt)[0]; },
    requeueReceipts(ids, nextAt = now()) { return requeueReceipts(ids, nextAt); },
    failReceipt(id, error) {
      const row = state.reviews.find((entry) => entry.id === id); if (!row || row.source !== 'receipt') throw new Error('Receipt review not found.');
      Object.assign(row, { status: 'failed', lastError: String(error || ''), nextAt: null, updatedAt: now() }); save(); return publicRow(row);
    },
    startSuggestion(id) {
      const row = suggestionRow(id);
      if (!row.suggestion || !['queued', 'retrying'].includes(row.suggestion.status)) throw new Error('Category suggestion is not queued.');
      Object.assign(row.suggestion, { status: 'processing', attempts: (row.suggestion.attempts || 0) + 1, lastError: '', nextAt: null });
      row.updatedAt = now(); save(); return publicRow(row);
    },
    completeSuggestion(id, suggestion = {}) {
      const row = suggestionRow(id);
      Object.assign(row.suggestion, { status: 'ready', categoryId: String(suggestion.categoryId || ''), category: String(suggestion.category || ''), probabilities: suggestion.probabilities && typeof suggestion.probabilities === 'object' ? clone(suggestion.probabilities) : undefined, confidence: String(suggestion.confidence || ''), reason: String(suggestion.reason || ''), nextAt: null, lastError: '' });
      row.updatedAt = now(); save(); return publicRow(row);
    },
    retrySuggestion(id, error, nextAt) {
      const row = suggestionRow(id);
      Object.assign(row.suggestion, { status: 'retrying', lastError: String(error || ''), nextAt });
      row.updatedAt = now(); save(); return publicRow(row);
    },
    failSuggestion(id, error) {
      const row = suggestionRow(id);
      Object.assign(row.suggestion, { status: 'unavailable', lastError: String(error || ''), nextAt: null });
      row.updatedAt = now(); save(); return publicRow(row);
    },
    queueSuggestion(id) {
      const row = suggestionRow(id);
      Object.assign(row, { suggestion: { ...(row.suggestion || {}), status: 'queued', attempts: row.suggestion?.attempts || 0, lastError: '', nextAt: now() }, updatedAt: now() });
      save(); return publicRow(row);
    },
    saveProposal(id, proposal) {
      const row = state.reviews.find((entry) => entry.id === id);
      if (!row || row.status === 'completed' || row.operation?.status === 'pending' || !['plaid', 'legacy_import', 'receipt'].includes(row.source)) throw new Error('This review cannot receive an instruction proposal.');
      if (!proposal?.id || !proposal.instruction || !proposal.categoryId) throw new Error('Invalid review proposal.');
      row.proposal = clone(proposal); row.updatedAt = now(); save(); return publicRow(row);
    },
    beginConfirmation(id, proposalId, decision) {
      const row = state.reviews.find((entry) => entry.id === id);
      if (!row || row.status === 'completed' || !row.proposal || row.proposal.id !== proposalId || !['plaid', 'legacy_import', 'receipt'].includes(row.source)) throw new Error('The review proposal is no longer available.');
      if (row.operation?.status === 'pending') {
        if (row.operation.proposalId !== proposalId) throw new Error('A different review operation is already in progress.');
        row.operation.attempts += 1; row.operation.lastError = '';
      } else {
        row.operation = { id: crypto.randomUUID(), proposalId, decision: clone(decision), status: 'pending', attempts: 1, lastError: '', createdAt: now() };
      }
      row.updatedAt = now(); save(); return publicRow(row);
    },
    failConfirmation(id, operationId, message) {
      const row = state.reviews.find((entry) => entry.id === id);
      if (!row || row.operation?.id !== operationId || row.operation.status !== 'pending') throw new Error('Review operation not found.');
      row.operation.lastError = String(message || 'Review operation failed.'); row.updatedAt = now(); save(); return publicRow(row);
    },
    completeConfirmation(id, operationId, result) {
      const row = state.reviews.find((entry) => entry.id === id);
      if (!row || row.operation?.id !== operationId || row.operation.status !== 'pending') throw new Error('Review operation not found.');
      row.status = 'completed'; row.operation.status = 'complete'; row.operation.lastError = ''; row.operation.result = clone(result || {});
      row.resolution = { ...clone(row.operation.decision), ...clone(result || {}) }; row.updatedAt = now();
      if (row.source === 'receipt') row.imageExpiresAt = now() + 7 * DAY;
      row.audit.push({ at: now(), decision: clone(row.resolution) }); save(); return publicRow(row);
    },
    resolve(id, decision, nextStatus = 'completed') {
      const row = state.reviews.find((entry) => entry.id === id); if (!row) throw new Error('Review not found.');
      if (row.status === 'completed') return publicRow(row);
      if (!['completed', 'needs_categorization'].includes(nextStatus)) throw new Error('Invalid review status.');
      row.status = nextStatus; row.resolution = clone(decision || {}); row.updatedAt = now(); if (row.source === 'receipt' && nextStatus === 'completed') row.imageExpiresAt = now() + 7 * DAY; row.audit.push({ at: now(), decision: clone(decision || {}) }); save(); return publicRow(row);
    },
    resolveCategorization(transactionId) {
      let resolved = 0;
      for (const row of state.reviews) {
        if (row.status !== 'needs_categorization' || row.resolution?.transactionId !== transactionId) continue;
        row.status = 'completed'; row.updatedAt = now(); row.audit.push({ at: now(), decision: { action: 'categorized', transactionId } }); resolved += 1;
      }
      if (resolved) save();
      return { resolved };
    },
    list({ status: wanted = 'open', query = '', sort = 'date', direction = 'desc', offset = 0, limit = 20, paged = false } = {}) {
      const lower = String(query).toLowerCase();
      const rows = state.reviews.filter((row) => wanted === 'all' || wanted === 'completed' ? (wanted === 'all' || row.status === 'completed') : row.status !== 'completed').filter((row) => !lower || `${row.merchant || ''} ${row.account || ''} ${row.institution || ''}`.toLowerCase().includes(lower));
      const sorted = rows.sort((left, right) => {
        const order = String(left[sort] ?? '').localeCompare(String(right[sort] ?? ''));
        return (direction === 'asc' ? order : -order) || String(left.id).localeCompare(String(right.id));
      });
      const result = sorted.map(publicRow);
      if (paged !== true && paged !== 'true') return result;
      const start = Math.max(Number(offset) || 0, 0);
      const size = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const attentionTransactionIds = state.reviews.filter((row) => row.status === 'needs_categorization').map((row) => row.resolution?.transactionId || row.transactionId).filter(Boolean);
      return { rows: result.slice(start, start + size), total: result.length, attentionTransactionIds };
    },
    cleanup() {
      let removed = 0;
      for (const row of state.reviews) if (row.imagePath && row.imageExpiresAt <= now() && fs.existsSync(row.imagePath)) { fs.unlinkSync(row.imagePath); delete row.imagePath; row.imageExpiredAt = now(); removed += 1; }
      if (removed) save(); return { removed };
    },
  };
}
