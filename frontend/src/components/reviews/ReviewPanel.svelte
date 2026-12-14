<script>
  import { createEventDispatcher } from 'svelte';
  import ReviewDecisionForm from './ReviewDecisionForm.svelte';

  export let row = null;
  export let categories = [];
  export let accounts = [];
  export let busyId = '';
  export let money;
  export let accountName;
  export let pending;
  export let candidates;
  export let candidateLabel;
  export let confirmLabel;
  const dispatch = createEventDispatcher();

  let backButton;
  let panel;

  export function focusPanel() {
    panel?.focus();
  }

  export function focusBack() {
    backButton?.focus();
  }

  $: busy = row?.id === busyId;

  $: receiptPending = row?.source === 'receipt' && !['match', 'new'].includes(row.status);
  $: suggestionConfidence = Number(row?.suggestion?.probabilities?.[row?.suggestion?.category]);

  function ocrStatus(localOcr, status) {
    const stage = { queued: 'Queued', ocr: 'Reading receipt', structuring: 'Structuring receipt', validating: 'Validating receipt', ready: 'Ready', failed: 'Local OCR failed' }[localOcr?.stage] || { processing: 'Processing receipt', retrying: 'Waiting to retry', failed: 'Extraction failed' }[status] || 'Queued';
    return `${stage}${Number.isFinite(localOcr?.elapsedMs) ? ` after ${(localOcr.elapsedMs / 1000).toFixed(1)} seconds` : ''}.`;
  }

  function propose(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      dispatch('propose', row);
    }
  }
</script>

{#if row}
  <section bind:this={panel} class="review-panel" aria-labelledby="review-panel-title" tabindex="-1">
    <header>
      <button bind:this={backButton} class="review-back secondary" type="button" on:click={() => dispatch('back')}>Back to Inbox</button>
      <div>
        <p>{row.source === 'receipt' ? 'Receipt review' : row.source === 'manual' ? 'Review later' : 'Bank import'}</p>
        <h2 id="review-panel-title">{row.merchant || (row.source === 'receipt' ? 'Receipt uploaded' : 'Transaction')}</h2>
        <span>{row.date} · {accountName(row)} {#if row.amountCents != null}· {money(Math.abs(row.amountCents))}{/if}</span>
      </div>
    </header>

    {#if !row.proposal && row.suggestion?.status === 'ready' && row.suggestion.category}
      <output class="review-panel-copy">Automatic category: {row.suggestion.category}{#if Number.isFinite(suggestionConfidence)} ({Math.round(suggestionConfidence * 100)}% confidence){/if}</output>
    {/if}

    {#if row.source === 'manual'}
      <p class="review-panel-copy">This reminder does not change the transaction. Mark it done when you have followed up.</p>
      <button type="button" on:click={() => dispatch('complete', row)} disabled={busy}>{busy ? 'Saving…' : 'Mark Done'}</button>
    {:else if receiptPending}
      <p class="review-panel-copy" role="status">OCR Status: {ocrStatus(row.localOcr, row.status)}</p>
      {#if row.status === 'failed'}<output class="error" role="alert">{row.lastError || 'Receipt extraction failed.'}</output><button class="secondary" type="button" on:click={() => dispatch('ignore', row)} disabled={busy}>{busy ? 'Saving…' : 'Ignore Receipt'}</button>{/if}
    {:else}
      <form class="review-instructions" on:submit|preventDefault={() => dispatch('propose', row)}>
        <label>Instructions<textarea bind:value={row.instructionDraft} on:keydown={propose} rows="3" maxlength="1000" placeholder="Describe the category, note, or split you want" required disabled={pending(row) || busy}></textarea></label>
        <button class="secondary" type="submit" disabled={pending(row) || busy}>{busy ? 'Suggesting…' : row.proposal ? 'Refresh Suggestion' : 'Suggest Changes'}</button>
      </form>

      {#if row.proposal}
        <section class="review-decision" aria-labelledby="review-decision-title">
          <h3 id="review-decision-title">Suggested Details</h3>
          <ReviewDecisionForm
            {row}
            {categories}
            {accounts}
            busy={busy}
            pending={pending(row)}
            candidates={candidates(row)}
            {candidateLabel}
            confirmLabel={confirmLabel(row)}
            proposalId={row.proposal.id}
            on:change={() => dispatch('change', row)}
            on:confirm={() => dispatch('confirm', row)}
          />
        </section>
      {/if}
      {#if ['receipt', 'plaid', 'legacy_import'].includes(row.source) && (row.source !== 'receipt' || !candidates(row).length)}<button class="secondary" type="button" on:click={() => dispatch('ignore', row)} disabled={busy}>{row.source === 'receipt' ? 'Ignore Receipt' : 'Ignore'}</button>{/if}
    {/if}
  </section>
{:else}
  <section class="review-panel review-panel-empty" aria-live="polite"><h2>Choose A Review</h2><p>Select a queued transaction to inspect its suggested change.</p></section>
{/if}

<style>
  .review-panel { min-inline-size: 0; padding: var(--space-6); border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); }
  header { display: grid; gap: var(--space-4); margin-block-end: var(--space-5); }
  .review-back { display: none; justify-self: start; }
  h2, h3, p { margin: 0; }
  h2 { font-size: clamp(1.5rem, 2vw, 2rem); line-height: 1.15; letter-spacing: -0.025em; }
  h3 { font-size: 1rem; letter-spacing: -0.01em; }
  header p { color: var(--color-text-muted); font-size: 0.8125rem; font-weight: 650; }
  header span { display: block; margin-block-start: var(--space-2); color: var(--color-text-muted); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  .review-panel-copy { margin-block-end: var(--space-4); color: var(--color-text-muted); line-height: 1.5; }
  .review-instructions { display: grid; gap: var(--space-3); padding-block: var(--space-4); border-block: 1px solid var(--color-border); }
  label { display: grid; gap: var(--space-2); font-size: 0.8125rem; font-weight: 650; }
  textarea { inline-size: 100%; min-block-size: 5rem; padding: var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-text); font-size: 1rem; line-height: 1.5; }
  .review-instructions button { justify-self: start; min-block-size: 2.5rem; padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border-strong); background: transparent !important; color: var(--color-accent-strong) !important; }
  .review-decision { margin-block-start: var(--space-5); }
  .review-decision h3 { margin-block-end: var(--space-4); }
  .review-panel-empty { color: var(--color-text-muted); }
  .review-panel-empty p { margin-block-start: var(--space-2); line-height: 1.5; }
  @media (max-width: 48rem) { .review-panel { min-block-size: 100dvh; padding: var(--space-4); border: 0; border-radius: 0; } .review-back { display: inline-flex; } }
</style>
