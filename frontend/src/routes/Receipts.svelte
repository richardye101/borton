<script>
  import { tick } from 'svelte';
  import { Camera, ExternalLink, RotateCcw } from '@lucide/svelte';

  export let rows = [];
  export let error = '';
  export let money;
  export let uploading = false;
  export let onUpload;
  export let onRefresh;
  export let onRetry;

  let dialog;
  let preview = null;
  $: receiptSummary = ['queued', 'processing', 'retrying', 'match', 'new', 'failed']
    .map((status) => [status, rows.filter((row) => row.status === status).length])
    .filter(([, count]) => count)
    .map(([status, count]) => `${count} ${status === 'match' ? 'matched' : status}`)
    .join(', ');

  const labels = { queued: 'Queued', processing: 'Processing', retrying: 'Retrying', match: 'Ready for Review', new: 'Ready for Review', failed: 'Needs Attention', completed: 'Settled' };
  const stageLabel = (row) => ({ ocr: 'Reading image', structuring: 'Structuring details', validating: 'Validating details', ready: 'Ready for review' })[row.stage] || labels[row.status] || 'Uploaded';
  const imageUrl = (row) => `/api/receipts/${encodeURIComponent(row.id)}/image`;
  const uploadedAt = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Unknown time';
  const elapsed = (milliseconds) => Number.isFinite(milliseconds) ? milliseconds < 1_000 ? `${milliseconds} ms` : `${(milliseconds / 1_000).toFixed(1)} seconds` : '';


  async function openPreview(row) {
    preview = row;
    await tick();
    dialog?.showModal();
  }

  function closePreview() { dialog?.close(); }
</script>

<section class="receipts-page" aria-labelledby="receipts-title">
  <header class="receipts-heading">
    <div><h1 id="receipts-title">Receipts</h1><p>Check each receipt scan, then make the final decision in Reviews.</p></div>
    <div class="receipts-heading-actions">
      <label class="receipt-upload"><Camera aria-hidden="true" size={20} strokeWidth={2.5} /><span>{uploading ? 'Queueing…' : 'Scan Receipts'}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple capture="environment" disabled={uploading} on:change={onUpload}></label>
      <button class="secondary" type="button" on:click={onRefresh}>Refresh</button>
    </div>
  </header>

  <output class="receipt-queue-status" aria-live="polite">{uploading ? 'Adding receipts to the queue.' : receiptSummary ? `Receipt queue: ${receiptSummary}` : 'No receipts in the queue.'}</output>

  {#if error}
    <section class="receipts-message" aria-labelledby="receipts-error-title"><h2 id="receipts-error-title">Receipts Could Not Load</h2><p>{error}</p><button type="button" on:click={onRefresh}>Try Again</button></section>
  {:else if !rows.length}
    <section class="receipts-message" aria-labelledby="receipts-empty-title"><h2 id="receipts-empty-title">No Receipts Yet</h2><p>Receipt scans will remain here while they are processed and after you settle them.</p><label class="receipt-upload"><Camera aria-hidden="true" size={20} strokeWidth={2.5} /><span>{uploading ? 'Queueing…' : 'Scan Receipts'}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple capture="environment" disabled={uploading} on:change={onUpload}></label></section>
  {:else}
    <ol class="receipt-list">
      {#each rows as row (row.id)}
        <li class:receipt-settled={row.status === 'completed'}>
          {#if row.image.available}
            <button class="receipt-thumbnail" type="button" on:click={() => openPreview(row)} aria-label={`Preview receipt from ${row.extraction?.merchant || 'uploaded image'}`}><img src={imageUrl(row)} alt=""></button>
          {:else}
            <div class="receipt-thumbnail receipt-image-expired" aria-label="Receipt image expired">Image expired</div>
          {/if}
          <div class="receipt-details">
            <div class="receipt-title"><h2>{row.extraction?.merchant || 'Receipt upload'}</h2><span class:failed={row.status === 'failed'} class:complete={row.status === 'completed'} class="receipt-status">{labels[row.status] || 'Uploaded'}</span></div>
            <p class="receipt-meta">Uploaded {uploadedAt(row.uploadedAt)} · {stageLabel(row)}{#if elapsed(row.processing?.elapsedMs)} · {elapsed(row.processing.elapsedMs)}{/if}</p>
            <dl>
              <div><dt>Date</dt><dd>{row.extraction?.date || 'Not available'}</dd></div>
              <div><dt>Total</dt><dd>{row.extraction?.amountCents == null ? 'Not available' : money(row.extraction.amountCents)}</dd></div>
              <div><dt>Card</dt><dd>{row.extraction?.cardLast4 ? `•••• ${row.extraction.cardLast4}` : 'Not available'}</dd></div>
              <div><dt>Account</dt><dd>{row.extraction?.account || 'Not matched'}</dd></div>
            </dl>
            {#if row.lastError}<p class="receipt-error" role="alert">{row.lastError}</p>{/if}
            {#if row.match?.candidates?.length}
              {@const match = row.match.candidates[0]}
              <p class="receipt-match">Proposed match: {match.merchant || 'Transaction'} · {match.date || 'Date unavailable'} · {match.amountCents == null ? '' : money(Math.abs(match.amountCents))} · {match.confidence || 'review'} confidence{#if match.evidence?.sameAmount} · Same amount{/if}{#if match.evidence?.merchant && match.evidence.merchant !== 'none'} · Merchant {match.evidence.merchant}{/if}</p>
            {:else if row.status === 'match' || row.status === 'new'}
              <p class="receipt-match">No proposed match yet. Review the extracted details before deciding.</p>
            {/if}
            {#if row.resolution}
              <p class="receipt-settlement">Settled: {row.resolution.action || 'Completed'} · {row.resolution.status || 'complete'}{#if row.resolution.transactionId} · Linked transaction {row.resolution.transactionId}{/if}{#if row.image.expiresAt} · Image available until {uploadedAt(row.image.expiresAt)}{/if}</p>
            {/if}
            {#if row.image.expiredAt}<p class="receipt-settlement">Image expired {uploadedAt(row.image.expiredAt)}. Extraction and settlement history remain available.</p>{/if}
            <div class="receipt-actions">
              {#if row.status === 'failed'}<button type="button" on:click={() => onRetry(row.id)}><RotateCcw aria-hidden="true" size={16} />Retry OCR</button>{/if}
              {#if row.status !== 'completed'}<a href={`/reviews?receipt=${encodeURIComponent(row.id)}`}><ExternalLink aria-hidden="true" size={16} />Open in Reviews</a>{/if}
            </div>
          </div>
        </li>
      {/each}
    </ol>
  {/if}
</section>

{#if preview}
  <dialog bind:this={dialog} class="receipt-workspace-preview" aria-labelledby="receipt-preview-title" on:close={() => preview = null} on:click={(event) => event.target === dialog && closePreview()}>
    <div><h2 id="receipt-preview-title">{preview.extraction?.merchant || 'Receipt image'}</h2><p>Uploaded {uploadedAt(preview.uploadedAt)}</p></div>
    <button class="secondary" type="button" on:click={closePreview}>Close Preview</button>
    <img src={imageUrl(preview)} alt={`Receipt image for ${preview.extraction?.merchant || 'uploaded receipt'}`}>
  </dialog>
{/if}

<style>
  .receipts-page{max-width:62rem;margin:0 auto;padding:2.25rem 0}.receipts-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:1rem;margin-bottom:.75rem}.receipts-heading h1{margin:.28rem 0 .35rem;font-size:clamp(2rem,4vw,3.2rem);letter-spacing:-.075rem}.receipts-heading p,.receipt-meta,.receipt-queue-status{margin:0;color:var(--borton-muted)}.receipts-heading-actions{display:flex;align-items:center;gap:.5rem}.receipt-upload{display:inline-flex;align-items:center;gap:.5rem;min-height:2.5rem;padding:.5rem .75rem;border-radius:.55rem;background:var(--color-accent);color:#fff;cursor:pointer;font-size:.9rem;font-weight:650}.receipt-upload input{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.receipt-queue-status{display:block;margin:0 0 1.5rem;font-size:.875rem}.receipts-message{max-width:38rem;padding:1.25rem 0;border-top:1px solid var(--borton-line)}.receipts-message h2{margin:0 0 .45rem;font-size:1.1rem}.receipts-message p{margin:.3rem 0 1rem;color:var(--borton-muted)}.receipt-list{display:grid;gap:1.5rem;margin:0;padding:0;list-style:none}.receipt-list>li{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:1.25rem;padding-top:1.5rem;border-top:1px solid var(--borton-line)}.receipt-thumbnail{display:grid;place-items:center;width:8rem;height:8rem;padding:0;border:1px solid transparent;border-radius:.65rem;background:#edf2ee;color:var(--borton-muted);overflow:hidden}.receipt-thumbnail img{display:block;width:100%;height:100%;object-fit:cover;outline:1px solid oklch(0 0 0 / .1);outline-offset:-1px}.receipt-image-expired{padding:.75rem;text-align:center;font-size:.8rem}.receipt-details{min-width:0}.receipt-title{display:flex;align-items:baseline;justify-content:space-between;gap:1rem}.receipt-title h2{margin:0;font-size:1.15rem;overflow-wrap:anywhere}.receipt-status{flex:0 0 auto;color:var(--borton-moss);font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em}.receipt-status.failed,.receipt-error{color:#a43d2a}.receipt-status.complete{color:var(--borton-muted)}.receipt-meta{margin-top:.3rem;font-size:.84rem}.receipt-details dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem;margin:1rem 0}.receipt-details dl div{min-width:0}.receipt-details dt{color:var(--borton-muted);font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em}.receipt-details dd{margin:.2rem 0 0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.receipt-error,.receipt-match,.receipt-settlement{margin:.65rem 0 0;font-size:.86rem;line-height:1.5}.receipt-match{color:#466357}.receipt-settlement{color:var(--borton-muted)}.receipt-actions{display:flex;align-items:center;gap:.75rem;margin-top:1rem}.receipt-actions button,.receipt-actions a{display:inline-flex;align-items:center;gap:.4rem;min-height:2.5rem;padding:.55rem .75rem;border-radius:.55rem;font-size:.85rem;text-decoration:none}.receipt-actions a{background:#edf2ee;color:var(--borton-ink)}.receipt-workspace-preview{width:min(44rem,calc(100vw - 2rem));max-height:calc(100dvh - 2rem);padding:1rem;border:1px solid var(--borton-line);border-radius:.9rem;background:var(--borton-paper);overscroll-behavior:contain}.receipt-workspace-preview::backdrop{background:#172a22b8}.receipt-workspace-preview>div{display:inline-grid;gap:.2rem;margin-bottom:.8rem}.receipt-workspace-preview h2,.receipt-workspace-preview p{margin:0}.receipt-workspace-preview h2{font-size:1.1rem}.receipt-workspace-preview p{color:var(--borton-muted);font-size:.82rem}.receipt-workspace-preview>button{float:inline-end}.receipt-workspace-preview img{display:block;clear:both;width:100%;max-height:calc(100dvh - 10rem);margin-top:.8rem;object-fit:contain;outline:1px solid oklch(0 0 0 / .1);outline-offset:-1px}.receipt-thumbnail:focus-visible,.receipt-actions a:focus-visible,.receipt-actions button:focus-visible,.receipts-heading button:focus-visible,.receipt-upload:focus-within,.receipt-workspace-preview button:focus-visible{outline:2px solid #176d4f;outline-offset:2px}@media(hover:hover){.receipt-thumbnail:hover{background:#dcebe1}}@media(max-width:760px){.receipts-page{padding:1.25rem 0}.receipts-heading{align-items:flex-start;flex-direction:column;margin-bottom:.75rem}.receipts-heading-actions,.receipt-upload{width:100%}.receipts-heading-actions{align-items:stretch;flex-direction:column}.receipt-upload{justify-content:center}.receipt-list{gap:1.25rem}.receipt-list>li{grid-template-columns:5.5rem minmax(0,1fr);gap:.85rem;padding-top:1.25rem}.receipt-thumbnail{width:5.5rem;height:5.5rem}.receipt-title{align-items:flex-start;flex-direction:column;gap:.25rem}.receipt-details dl{grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem 1rem}.receipt-actions{align-items:stretch;flex-direction:column}.receipt-actions button,.receipt-actions a{justify-content:center}.receipt-workspace-preview{width:calc(100vw - 1.5rem);padding:.75rem}}
  @media(max-width:360px){.receipt-list>li{grid-template-columns:5rem minmax(0,1fr);gap:.65rem}}
  @media(max-width:360px){.receipt-details dd{font-size:.85rem}}
</style>
