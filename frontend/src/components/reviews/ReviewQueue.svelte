<script>
  import { createEventDispatcher } from 'svelte';

  export let rows = [];
  export let selectedId = '';
  export let total = 0;
  export let loading = false;
  export let money;
  export let accountName;

  const dispatch = createEventDispatcher();

  const rowButtons = {};

  export function focusSelected() {
    rowButtons[selectedId]?.focus();
  }

  function rowButton(node, row) {
    rowButtons[row.id] = node;
    return { destroy: () => delete rowButtons[row.id] };
  }

  function select(row) {
    selectedId = row.id;
    dispatch('select', row);
  }

  function sourceLabel(row) {
    return row.source === 'manual' ? 'Review later' : row.source === 'receipt' ? 'Receipt' : 'Bank import';
  }

  function ocrStatus(localOcr, status) {
    const stage = { ocr: 'Reading receipt', structuring: 'Structuring receipt', validating: 'Validating receipt' }[localOcr?.stage] || localOcr?.stage || { processing: 'Processing receipt', retrying: 'Waiting to retry', failed: 'Extraction failed' }[status] || 'Queued';
    return `OCR: ${stage}${Number.isFinite(localOcr?.elapsedMs) ? ` · ${(localOcr.elapsedMs / 1000).toFixed(1)}s` : ''}`;
  }
</script>

<section class="review-queue" aria-labelledby="review-queue-title">
  <header>
    <div>
      <h2 id="review-queue-title">Review Inbox</h2>
      <p>Choose a transaction, then check the proposed change before it reaches Actual.</p>
    </div>
    <output aria-live="polite">{loading ? 'Loading…' : `${rows.length} of ${total}`}</output>
  </header>

  <nav aria-label="Open reviews">
    {#each rows as row (row.id)}
      <button
        class:active={row.id === selectedId}
        type="button"
        aria-current={row.id === selectedId ? 'true' : undefined}
        use:rowButton={row}
        on:click={() => select(row)}
      >
        <span class="review-queue-main"><strong>{row.merchant || (row.source === 'receipt' ? 'Receipt uploaded' : 'Transaction')}</strong><small>{row.source === 'receipt' && !row.merchant ? ocrStatus(row.localOcr, row.status) : `${row.date} · ${accountName(row)} · ${sourceLabel(row)}`}</small></span>
        {#if row.amountCents != null}<strong class="review-queue-amount">{money(Math.abs(row.amountCents))}</strong>{/if}
      </button>
    {/each}
  </nav>

  {#if rows.length < total}
    <footer><button class="secondary" type="button" disabled={loading} on:click={() => dispatch('more')}>{loading ? 'Loading…' : 'Load More'}</button></footer>
  {/if}
</section>

<style>
  .review-queue { min-inline-size: 0; }
  header { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-4); margin-block-end: var(--space-4); }
  h2 { margin: 0; font-size: 1.25rem; letter-spacing: -0.02em; }
  p { max-inline-size: 40ch; margin: var(--space-1) 0 0; color: var(--color-text-muted); font-size: 0.875rem; line-height: 1.5; text-wrap: pretty; }
  output { color: var(--color-text-muted); font-size: 0.8125rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  nav { display: grid; border-block-start: 1px solid var(--color-border); }
  nav > button { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); inline-size: 100%; padding: var(--space-3) 0; border-radius: 0; border-block-end: 1px solid var(--color-border); background: transparent; color: var(--color-text); text-align: start; }
  nav > button.active { color: var(--color-accent-strong); }
  .review-queue-main { display: grid; min-inline-size: 0; gap: var(--space-1); }
  .review-queue-main strong { overflow: hidden; font-size: 0.875rem; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  small { overflow: hidden; color: var(--color-text-muted); font-size: 0.75rem; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
  .review-queue-amount { font-size: 0.875rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  footer { margin-block-start: var(--space-4); }
  @media (hover: hover) { nav > button:hover { color: var(--color-accent-strong); } }
  @media (max-width: 48rem) { .review-queue { padding: var(--space-4); } }
</style>
