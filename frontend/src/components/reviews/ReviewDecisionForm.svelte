<script>
  import { createEventDispatcher } from 'svelte';

  export let row;
  export let categories = [];
  export let accounts = [];
  export let pending = false;
  export let busy = false;
  export let candidates = [];
  export let candidateLabel;
  export let confirmLabel;
  export let proposalId = '';

  const dispatch = createEventDispatcher();
  let validationError = '';

  function confirm() {
    validationError = '';
    if (!row.reviewDecision?.categoryId) {
      validationError = 'Choose a category before confirming.';
      return;
    }
    dispatch('confirm', { row, proposalId });
  }

  function shortcut(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      confirm();
    }
  }

  function addShare() {
    const split = row.reviewDecision.split;
    row.reviewDecision = { ...row.reviewDecision, split: { ...split, shares: [...split.shares, { person: '', value: split.mode === 'equal' ? undefined : '' }] } };
    dispatch('change', row);
  }

  function removeShare(index) {
    const split = row.reviewDecision.split;
    row.reviewDecision = { ...row.reviewDecision, split: { ...split, shares: split.shares.filter((_, shareIndex) => shareIndex !== index) } };
    dispatch('change', row);
  }
</script>

<form class="review-decision-form" on:submit|preventDefault={confirm}>
  <div class="review-decision-fields">
    <label><span>Category {#if row.proposal?.categoryId === row.reviewDecision.categoryId}<small>Suggested</small>{/if}</span><select class:suggested={row.proposal?.categoryId === row.reviewDecision.categoryId} bind:value={row.reviewDecision.categoryId} required disabled={pending || busy}><option value="">Choose a category</option>{#each categories as category (category.id)}<option value={category.id}>{category.name}</option>{/each}</select></label>
    <label>Split<select bind:value={row.reviewDecision.split.mode} disabled={pending || busy}><option value="none">No Split</option><option value="equal">Equal</option><option value="amount">By Amount</option><option value="percent">By Percent</option></select></label>
  </div>

  <label>Note<textarea bind:value={row.reviewDecision.note} on:keydown={shortcut} rows="2" maxlength="1000" placeholder="Optional note for the transaction" disabled={pending || busy}></textarea></label>

  {#if (row.source === 'plaid' && candidates.length) || row.source === 'receipt'}
    <label>Transaction<select bind:value={row.reviewAction} required disabled={pending || busy}><option value="">Choose an action</option>{#if row.source === 'plaid'}<option value="import">Import Separately</option>{#each candidates as candidate (candidate.id)}<option value={`merge:${candidate.id}`}>Use Existing: {candidateLabel(candidate)}</option>{/each}{:else}<option value="create">Create a New Expense</option>{#each candidates as candidate (candidate.id)}<option value={`attach:${candidate.id}`}>Attach Receipt: {candidateLabel(candidate)}</option>{/each}{/if}</select></label>
  {/if}

  {#if row.source === 'receipt'}
    <label>Paid From<select bind:value={row.reviewAccountId} required={row.reviewAction === 'create'} disabled={pending || busy}><option value="">Choose an account</option>{#each accounts as account (account.id)}<option value={account.id}>{account.name}</option>{/each}</select></label>
  {/if}

  {#if row.reviewDecision.split.mode !== 'none'}
    <section class="review-shares" aria-label="Split details">
      {#each row.reviewDecision.split.shares as share, index (index)}
        <div><label>Person {index + 1}<input bind:value={share.person} required maxlength="80" disabled={pending || busy}></label>{#if row.reviewDecision.split.mode !== 'equal'}<label>{row.reviewDecision.split.mode === 'percent' ? 'Share Percent' : 'Share Amount'}<input type="number" bind:value={share.value} min="0.01" step="0.01" required disabled={pending || busy}></label>{/if}<button class="secondary" type="button" on:click={() => removeShare(index)} aria-label={`Remove ${share.person || 'person'} split`} disabled={row.reviewDecision.split.shares.length <= 1 || pending || busy}>Remove</button></div>
      {/each}
      <button class="secondary" type="button" on:click={addShare} disabled={pending || busy}>Add Person</button>
    </section>
  {/if}

  {#if row.operation?.lastError}<output class="error">Retry will use the saved decision. Last error: {row.operation.lastError}</output>{/if}
  {#if validationError}<output class="error" role="alert">{validationError}</output>{/if}
  <button class="review-confirm" type="submit" disabled={busy}>{busy ? 'Saving…' : pending ? 'Retry Confirmation' : confirmLabel}</button>
</form>

<style>
  .review-decision-form { display: grid; gap: var(--space-4); }
  .review-decision-fields, .review-shares { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
  label { display: grid; min-inline-size: 0; gap: var(--space-2); color: var(--color-text); font-size: 0.8125rem; font-weight: 650; }
  label > span { display: flex; gap: var(--space-2); align-items: baseline; }
  label small { color: var(--color-accent-strong); font-size: 0.75rem; font-weight: 650; }
  select, textarea, input { min-inline-size: 0; border: 1px solid var(--color-border-strong); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-text); font-size: 1rem; }
  select, input { min-block-size: 2.5rem; padding-inline: var(--space-3); }
  textarea { padding: var(--space-3); line-height: 1.5; }
  select.suggested { border-color: var(--color-accent); background: var(--color-surface-accent); }
  .review-shares { grid-column: 1 / -1; }
  .review-shares > div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: var(--space-3); align-items: end; }
  .review-shares > button { justify-self: start; }
  button.secondary { min-block-size: 2.5rem; padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border-strong); background: transparent !important; color: var(--color-accent-strong) !important; }
  .error { color: var(--color-danger); font-size: 0.875rem; line-height: 1.5; }
  .review-confirm { justify-self: start; }
  @media (max-width: 48rem) { .review-decision-fields, .review-shares, .review-shares > div { grid-template-columns: 1fr; } }
</style>
