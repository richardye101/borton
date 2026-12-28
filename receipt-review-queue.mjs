import { normalizeReceipts } from './receipt-utils.mjs';

const retryable = (error) => /429|busy|timeout|503/i.test(String(error?.message || ''));

export function createReceiptReviewQueue({ inbox, extractor, matchReceipt = async () => ({}), now = Date.now, minIntervalMs = 20_000, maxConcurrent = 4, autoStart = true } = {}) {
  if (!inbox || !extractor?.extractImage) throw new Error('inbox and extractor are required.');
  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) throw new Error('maxConcurrent must be a positive integer.');
  let running = null; let lastStart = -Infinity; let timer = null; let closed = false;
  for (const row of inbox.list()) if (row.status === 'processing') inbox.retryReceipt(row.id, 'Processing interrupted; retrying.', now());
  const nextDelay = () => {
    const queued = inbox.list().filter((row) => ['queued', 'retrying'].includes(row.status));
    if (!queued.length) return null;
    const retryAt = Math.min(...queued.map((row) => row.nextAt || 0));
    return Math.max(0, retryAt - now(), lastStart + minIntervalMs - now());
  };
  const schedule = () => {
    if (!autoStart || closed || running || timer) return;
    const delay = nextDelay(); if (delay == null || !Number.isFinite(delay)) return;
    timer = setTimeout(() => { timer = null; run(); }, delay);
    timer.unref?.();
  };
  const enqueue = (files = []) => {
    const staged = files.map((file) => inbox.stageReceipt(file));
    schedule(); return staged;
  };
  const processReceipt = async (row) => {
    try {
      inbox.startReceipt?.(row.id);
      const image = inbox.readReceipt(row.id);
      const result = await extractor.extractImage(image.buffer, image.mime, { onProgress: (progress) => inbox.updateReceiptProgress?.(row.id, progress) });
      const receipt = normalizeReceipts(result)[0];
      if (!receipt) {
        inbox.completeReceipt(row.id, { status: 'failed', lastError: 'No receipt found.' });
        return;
      }
      const reviewWarnings = Array.isArray(receipt.review_warnings) ? receipt.review_warnings.filter((warning) => typeof warning === 'string' && warning.trim()) : [];
      let match = {};
      if (!reviewWarnings.length) {
        try { match = await matchReceipt({ row, receipt }); }
        catch { reviewWarnings.push('Transaction matching is unavailable; review the receipt manually.'); }
      }
      inbox.completeReceipt(row.id, { ...receipt, amountCents: Math.round(receipt.total * 100), candidates: [], ...match, ...(reviewWarnings.length ? { candidates: [], review_warnings: reviewWarnings } : {}) });
    } catch (error) {
      if (retryable(error)) inbox.retryReceipt(row.id, error.message, now() + Math.max(60_000, error.retryAfterMs || 0));
      else inbox.failReceipt(row.id, error.message);
    }
  };
  const run = async () => {
    if (running) return running;
    running = (async () => {
      while (!closed) {
        const eligible = inbox.list().filter((row) => ['queued', 'retrying'].includes(row.status) && (row.nextAt || 0) <= now());
        if (!eligible.length || now() - lastStart < minIntervalMs) break;
        const batch = eligible.slice(0, maxConcurrent);
        lastStart = now();
        await Promise.all(batch.map(processReceipt));
      }
    })().finally(() => { running = null; schedule(); });
    return running;
  };
  schedule();
  return {
    enqueue,
    list: () => inbox.list(),
    run,
    retry(id) { const row = inbox.retryReceipt(id, '', now()); schedule(); return row; },
    reprocess(ids) { const rows = inbox.requeueReceipts(ids, now()); schedule(); return rows; },
    getImage(id) { return inbox.list({ status: 'all' }).find((row) => row.id === id) || null; },
    cleanup: () => inbox.cleanup(),
    close() { closed = true; if (timer) clearTimeout(timer); timer = null; },
  };
}
