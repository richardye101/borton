<script>
  import Inbox from './Inbox.svelte';

  export let rows = [];
  export let categories = [];
  export let accounts = [];
  export let money;
  export let uploading = false;
  export let auditing = false;
  export let error = '';
  export let auditNotice = '';
  export let status = 'open';
  export let query = '';
  export let busyId = '';
  export let accountName;
  export let pending;
  export let candidates;
  export let candidateLabel;
  export let confirmLabel;
  export let onUpload;
  export let onStatusChange;
  export let onAudit;
  export let onRefresh;
  export let onSearch;
  export let onPropose;
  export let onConfirm;
  export let onComplete;
  export let onIgnore;

  $: receiptRows = rows.filter((row) => row.source === 'receipt');
  $: receiptCounts = ['queued', 'processing', 'retrying', 'match', 'new', 'failed'].map((state) => [state, receiptRows.filter((row) => row.status === state).length]);
  $: openRows = rows;
  $: receiptSummary = receiptCounts.filter(([, count]) => count).map(([state, count]) => `${count} ${state === 'match' ? 'matched' : state}`).join(', ');
</script>

<section class="reviews-page">
  <div class="reviews-heading"><div><h1>Reviews</h1><p>Confirm each change before it reaches Actual.</p></div><div class="reviews-heading-actions"><label class="receipt-upload"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h3l1-2h6l1 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/></svg><span>{uploading ? 'Queueing…' : 'Scan Receipts'}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple capture="environment" disabled={uploading} on:change={onUpload}></label></div></div>
  <div class="reviews-tools">
    <select bind:value={status} on:change={onStatusChange} aria-label="Review status"><option value="open">Open</option><option value="completed">Completed</option><option value="all">All</option></select>
    {#if status === 'completed'}<button class="secondary" on:click={onAudit} disabled={auditing}>{auditing ? 'Checking…' : 'Review Past Imports'}</button>{/if}
    <button class="secondary" on:click={onRefresh}>Refresh</button>
  </div>
  <form class="review-search" on:submit|preventDefault={onSearch}><label class="sr-only" for="review-search">Search Reviews</label><input id="review-search" bind:value={query} placeholder="Search merchant, account, or institution"><button>Search</button></form>
  <output class="receipt-status" aria-live="polite">{uploading ? 'Adding receipts to the queue.' : receiptSummary ? `Receipt queue: ${receiptSummary}` : 'No receipts in the queue.'}</output>
  {#if auditNotice}<output class="audit-notice">{auditNotice}</output>{/if}

  {#if status === 'open'}
    <Inbox
      rows={openRows}
      total={openRows.length}
      loading={uploading}
      {error}
      {busyId}
      {categories}
      {accounts}
      {money}
      {accountName}
      {pending}
      {candidates}
      {candidateLabel}
      {confirmLabel}
      onPropose={onPropose}
      onConfirm={onConfirm}
      onComplete={onComplete}
      onIgnore={onIgnore}
      onLoadMore={() => {}}
    />
  {:else}
    {#if error}<output class="error" role="alert">{error}</output>{/if}
    <section class="review-history" aria-labelledby="review-history-title">
      <h2 id="review-history-title">{status === 'completed' ? 'Completed Reviews' : 'Review History'}</h2>
      {#if rows.length}<ol>{#each rows as row (row.id)}<li><div><strong>{row.merchant || 'Receipt uploaded'}</strong><span>{row.account || 'Account pending'} · {row.source === 'receipt' ? 'Receipt' : row.source === 'manual' ? 'Review later' : 'Bank import'}</span></div><strong>{money(Math.abs(row.amountCents || 0))}</strong></li>{/each}</ol>{:else}<p>No reviews match this filter.</p>{/if}
    </section>
  {/if}
</section>

<style>
  .reviews-page { max-inline-size: 72rem; }
  .reviews-heading { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1rem; align-items: end; margin-block-end: 1.5rem; }
  h1, h2, p { margin: 0; }
  h1 { font-size: 2.25rem; letter-spacing: -0.04em; }
  .reviews-heading p, .audit-notice, .receipt-status, .review-history p { color: var(--color-text-muted); line-height: 1.5; }
  .reviews-heading p { margin-block-start: .35rem; }
  .reviews-tools, .review-search { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; margin-block-end: .75rem; }
  .reviews-tools select { inline-size: auto; min-inline-size: 8rem; }
  .receipt-upload { display: inline-flex; align-items: center; gap: .5rem; min-block-size: 2.5rem; padding: .5rem .75rem; border-radius: .55rem; background: var(--color-accent); color: #fff; cursor: pointer; font-size: .9rem; font-weight: 650; }
  .receipt-upload svg { inline-size: 1.25rem; block-size: 1.25rem; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.5; }
  .receipt-upload input { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .review-search input { flex: 1 1 18rem; }
  .receipt-status, .audit-notice { display: block; margin-block: .75rem; font-size: .875rem; }
  .review-history { max-inline-size: 56rem; }
  .review-history h2 { margin-block: 1.5rem 1rem; font-size: 1.25rem; }
  .review-history ol { margin: 0; padding: 0; list-style: none; border-block-start: 1px solid var(--color-border); }
  .review-history li { display: flex; justify-content: space-between; gap: 1rem; padding-block: .85rem; border-block-end: 1px solid var(--color-border); }
  .review-history li div { display: grid; gap: .2rem; min-inline-size: 0; }
  .review-history li span { color: var(--color-text-muted); font-size: .8125rem; }
  .review-history li > strong { font-variant-numeric: tabular-nums; white-space: nowrap; }
  @media (max-width: 48rem) { .reviews-heading { grid-template-columns: 1fr; } .reviews-heading-actions { inline-size: 100%; } .receipt-upload { inline-size: 100%; justify-content: center; } .reviews-tools > * { min-block-size: 2.5rem; } .review-search { flex-wrap: nowrap; } }
</style>
