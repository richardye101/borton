export const RECEIPT_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const RECEIPT_ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchant: { type: 'STRING', description: 'Store / merchant name' },
    date: { type: 'STRING', description: 'Purchase date as YYYY-MM-DD if visible, else empty string' },
    total: { type: 'NUMBER', description: 'Grand total paid' },
    currency: { type: 'STRING' },
    subtotal: { type: 'NUMBER', description: 'Printed subtotal before tax, if shown' },
    tax: { type: 'NUMBER' },
    card_last4: { type: 'STRING', description: 'Last 4 digits of the card if printed (e.g. from "VISA ****1234"), else empty string' },
    line_items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING', description: 'Short item name' }, quantity: { type: 'NUMBER', description: 'Printed quantity only; do not infer from department or item codes' }, unit_price: { type: 'NUMBER', description: 'Printed price for one unit, if shown' }, total: { type: 'NUMBER', description: 'Final price for this receipt line, including quantity' } }, required: ['name', 'total'] }, description: 'Purchased items with their final line prices, including quantity. Exclude subtotals, tax, tips, and discounts.' },
  },
  required: ['merchant', 'date', 'total', 'currency', 'card_last4', 'line_items'],
};

export const RECEIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    receipts: {
      type: 'ARRAY',
      items: RECEIPT_ITEM_SCHEMA,
      description: 'Every separate purchase receipt visible in the image, up to eight.',
    },
  },
  required: ['receipts'],
};

class EmmyOcrPermanentError extends Error {}

const isResult = (value) => value && Array.isArray(value.receipts) && value.receipts.every((receipt) => receipt && typeof receipt.merchant === 'string' && Number.isFinite(receipt.total));
const progress = (status, onProgress) => {
  if (!['queued', 'ocr', 'structuring', 'validating', 'ready', 'failed'].includes(status?.stage)) throw new Error('Emmy OCR returned an invalid job status.');
  const timing = {};
  for (const key of ['elapsedMs', 'startedAt', 'completedAt']) if (status[key] != null) timing[key] = status[key];
  onProgress?.({ stage: status.stage, ...timing });
};

export function createEmmyReceiptExtractor({ url, token, fetchImpl = globalThis.fetch, timeoutMs = 300_000, pollIntervalMs = 500 } = {}) {
  if (!url || !token) return null;
  const jobsUrl = (id) => new URL(`/jobs/${encodeURIComponent(id)}`, url).toString();
  const request = async (requestUrl, options, permanent = false) => {
    let response;
    try { response = await fetchImpl(requestUrl, { ...options, signal: AbortSignal.timeout(timeoutMs) }); }
    catch (error) { throw new Error(`Emmy OCR ${error?.name === 'TimeoutError' ? 'timed out' : 'connection unavailable'}.`, { cause: error }); }
    if (permanent && [400, 401, 422].includes(response.status)) throw new EmmyOcrPermanentError(`Emmy OCR HTTP ${response.status}.`);
    if (!response.ok) throw new Error(`Emmy OCR HTTP ${response.status}.`);
    try { return await response.json(); }
    catch (error) { throw new Error('Emmy OCR returned an invalid response.', { cause: error }); }
  };
  return async (buffer, mime, { onProgress } = {}) => {
    const form = new FormData();
    form.append('image', new Blob([buffer], { type: mime }), 'receipt');
    const headers = { Authorization: `Bearer ${token}` };
    const created = await request(url, { method: 'POST', headers, body: form }, true);
    if (!created?.id || typeof created.id !== 'string') throw new Error('Emmy OCR returned an invalid response.');
    progress({ stage: 'queued' }, onProgress);
    for (;;) {
      if (pollIntervalMs) await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      const job = await request(jobsUrl(created.id), { method: 'GET', headers }, true);
      progress(job, onProgress);
      if (job.stage === 'ready') {
        if (!isResult(job.result)) throw new Error('Emmy OCR returned an invalid response.');
        return job.result;
      }
      if (job.stage === 'failed') throw new Error(job.error || 'Emmy OCR failed.');
    }
  };
}

export function createReceiptExtractor({ generate, localExtract, maxBytes = 10 * 1024 * 1024 } = {}) {
  if (typeof generate !== 'function') throw new TypeError('generate must be a function');
  return {
    async extractImage(buffer, mime, options = {}) {
      if (!RECEIPT_IMAGE_TYPES.has(mime)) throw new Error('Unsupported image type. Use JPEG, PNG, WebP, HEIC, or HEIF.');
      if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Receipt image is empty.');
      if (buffer.length > maxBytes) throw new Error('Receipt image exceeds the 10 MB limit.');
      if (typeof localExtract === 'function') {
        try { return await localExtract(buffer, mime, options); }
        catch (error) { if (error instanceof EmmyOcrPermanentError) throw error; }
      }
      return generate([
        { text: 'Extract each separate purchase receipt visible in this image into the receipts array. Assume this is an Ontario, Canada purchase and use CAD unless another currency is clearly printed. A receipt is a distinct proof of purchase, not a duplicate copy, coupon, subtotal, or line item. Return exactly one entry for one receipt. Use the printed grand total. Read the printed purchase date and normalize it as YYYY-MM-DD; do not use the photo metadata date. If the printed date cannot be read, return an empty string for date. Return the final four card digits only when printed, otherwise an empty string for card_last4. For each line_items entry, provide the short item name and final printed line price, including quantity. Report quantity and unit_price only when clearly printed; never interpret a department or item code as quantity. Exclude subtotal, tax, tip, discounts, and coupons from line_items. Return printed subtotal and tax when present, and do not infer them. Use an empty line_items array only when no purchased items can be read.' },
        { inlineData: { mimeType: mime, data: buffer.toString('base64') } },
      ], RECEIPT_SCHEMA);
    },
  };
}
