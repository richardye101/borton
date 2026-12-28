import { normalizeReceipts } from './receipt-utils.mjs';

const clientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const receiptItems = (lineItems, totalCents) => {
  const items = (Array.isArray(lineItems) ? lineItems : []).map((item) => ({
    label: String(typeof item === 'string' ? item : item?.name || '').trim(),
    amountCents: Math.round(Number(typeof item === 'string' ? 0 : item?.total) * 100),
  })).filter((item) => item.label && Number.isSafeInteger(item.amountCents) && item.amountCents > 0);
  const itemTotal = items.reduce((sum, item) => sum + item.amountCents, 0);
  if (!items.length || itemTotal > totalCents) return [];
  if (itemTotal < totalCents) items.push({ label: 'Tax and fees', amountCents: totalCents - itemTotal });
  return items;
};

export function createWebApplication({ actual, extractor, transcriber, cardmap = {}, fallbackCategory = 'General', assistant, assistantQueue, aiQueue, plaid, reviews } = {}) {
  if (!actual || !extractor) throw new Error('actual and extractor are required.');
  const rowsFor = async (extracted) => {
    const boot = await actual.bootstrap();
    const accounts = new Map(boot.accounts.map((account) => [account.name, account]));
    const categories = new Map(boot.categories.map((category) => [category.name, category]));
    return Promise.all(normalizeReceipts(extracted).map(async (receipt) => {
      const account = accounts.get(cardmap.byLast4?.[receipt.card_last4]); const category = categories.get(fallbackCategory) || boot.categories[0];
      const amountCents = Math.round(receipt.total * 100); const items = receiptItems(receipt.line_items, amountCents);
      const row = { clientId: clientId(), merchant: receipt.merchant, amountCents, date: receipt.date, accountId: account?.id || null, categoryId: category?.id || null, note: (receipt.line_items || []).map((item) => typeof item === 'string' ? item : item?.name).filter(Boolean).join(', '), ...(items.length ? { receiptItems: items } : {}), duplicateAcknowledged: false };
      const duplicates = row.date ? await actual.checkDuplicates(row) : [];
      return { ...row, duplicates, status: !row.accountId || !row.categoryId || !row.date ? 'invalid' : duplicates.length ? 'check_required' : 'ready' };
    }));
  };
  return {
    bootstrap: () => actual.bootstrap(),
    accounts: () => actual.accounts(),
    transactions: (query) => actual.findTransactions(query),
    editTransaction: (payload) => actual.editTransaction(payload),
    splitTransaction: (payload) => actual.splitTransaction(payload),
    createPurchaseGroup: (payload) => actual.createPurchaseGroup(payload),
    removePurchaseGroup: (payload) => actual.removePurchaseGroup(payload),
    summary: (query) => actual.summary(query),
    categoryPlan: (query) => actual.categoryPlan(query),
    shared: () => actual.shared(),
    duplicates: (row) => actual.checkDuplicates(row),
    validateBatch: (payload) => actual.validateBatch(payload),
    submitBatch: (payload) => actual.submitBatch(payload),
    async extract({ buffer, mime }) {
      if (aiQueue) return aiQueue.enqueue({ type: 'receipt', priority: 'interactive', payload: { mime }, artifact: { name: 'receipt', buffer } });
      return { rows: await rowsFor(await extractor.extractImage(buffer, mime)) };
    },
    async aiJob({ id }) {
      const job = aiQueue?.get(id);
      if (!job) throw Object.assign(Error('AI job not found.'), { statusCode: 404 });
      return job.status === 'complete' && job.type === 'receipt' ? { ...job, result: { rows: await rowsFor(job.result) } } : job;
    },
    transcribe: ({ buffer, mime }) => {
      if (aiQueue) return aiQueue.enqueue({ type: 'transcription', priority: 'interactive', payload: { mime }, artifact: { name: 'audio', buffer } });
      if (!transcriber) throw new Error('Audio transcription is unavailable.');
      return transcriber.transcribe(buffer, mime);
    },
    assistantMessage: (payload) => assistantQueue ? assistantQueue.enqueue({ text: payload.text, context: payload.context }) : assistant?.message({ text: payload.text, context: payload.context }),
    assistantMessages: () => assistantQueue?.list() || [],
    assistantConfirm: (payload) => assistant?.confirm(payload.planId),
    assistantCancel: (payload) => assistant?.cancel(payload.planId),
    plaidConnections: () => plaid?.connections() || { configured: false, connections: [], actualAccounts: [] },
    plaidLinkToken: (payload) => plaid ? plaid.linkToken(payload) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    plaidComplete: (payload) => plaid ? plaid.complete(payload) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    plaidMapping: (payload) => plaid ? plaid.setMappings(payload) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    plaidSync: ({ id }) => plaid ? plaid.sync(id) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    async auditReviewHistory() {
      if (!plaid || !reviews) throw Object.assign(new Error('Historical reviews are unavailable on this server.'), { statusCode: 503 });
      const history = await plaid.history(); const result = await reviews.auditHistoricalImports(history.rows);
      return { ...result, scanned: history.scanned };
    },
    resetImportedTuitionCategory: (payload) => reviews ? reviews.resetImportedTuitionCategory(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    plaidReconnectToken: ({ id }) => plaid ? plaid.reconnectToken(id) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    plaidDisconnect: ({ id }) => plaid ? plaid.disconnect(id) : Promise.reject(Object.assign(new Error('Plaid is not configured on this server.'), { statusCode: 503 })),
    receipts: () => reviews ? reviews.receipts() : Promise.reject(Object.assign(new Error('Receipts are unavailable on this server.'), { statusCode: 503 })),
    receiptImage: (payload) => reviews ? reviews.receiptImage(payload) : Promise.reject(Object.assign(new Error('Receipts are unavailable on this server.'), { statusCode: 503 })),
    retryReceipt: (payload) => reviews ? reviews.retryReceipt(payload) : Promise.reject(Object.assign(new Error('Receipts are unavailable on this server.'), { statusCode: 503 })),
    reprocessReceipt: (payload) => reviews ? reviews.reprocessReceipt(payload) : Promise.reject(Object.assign(new Error('Receipts are unavailable on this server.'), { statusCode: 503 })),
    reprocessReceipts: (payload) => reviews ? reviews.reprocessReceipts(payload) : Promise.reject(Object.assign(new Error('Receipts are unavailable on this server.'), { statusCode: 503 })),
    reviews: (query) => reviews ? reviews.suggestions(query) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    proposeReview: (payload) => reviews ? reviews.propose(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    confirmReview: (payload) => reviews ? reviews.confirm(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    resolveReview: (payload) => reviews ? reviews.resolve(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    resolveCategorization: (payload) => reviews ? reviews.resolveCategorization(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    stageReviewLater: (payload) => reviews ? reviews.stageManual(payload) : Promise.reject(Object.assign(new Error('Reviews are unavailable on this server.'), { statusCode: 503 })),
    uploadReceipts: ({ files = [] }) => reviews ? { rows: reviews.stageReceipts(files) } : Promise.reject(Object.assign(new Error('Receipt uploads are unavailable on this server.'), { statusCode: 503 })),
  };
}
