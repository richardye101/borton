<script>
  export let detail = null;
  export let error = '';
  export let money;
  export let splitSharePercent;
  export let onBack;
  export let onEdit;
</script>

<section class="transaction-detail">
  <button class="back-title" on:click={onBack} aria-label="Back to transactions">← <span>Transactions</span></button>
  {#if detail}
    <div class="transaction-detail-heading">
      <div><span class="eyebrow">Expense · {detail.category || 'Uncategorized'}</span><h2>{detail.merchant}</h2><p class="muted">{detail.date} · {detail.account}</p></div>
      <strong>{money(Math.abs(detail.amountCents))}</strong>
    </div>
    <dl class="transaction-detail-facts">
      <div><dt>Paid from</dt><dd>{detail.account}</dd></div>
      <div><dt>Category</dt><dd>{detail.category || 'Uncategorized'}</dd></div>
      <div><dt>Note</dt><dd>{detail.note || 'No note'}</dd></div>
    </dl>
    {#if detail.splitDetails?.length}
      {@const sharedTotal = detail.splitDetails.reduce((total, share) => total + Math.abs(share.amountCents), 0)}
      <section class="transaction-detail-split">
        <div class="transaction-detail-split-heading"><div><h3>Shared split</h3><p class="muted">Recorded allocation for this expense.</p></div><div><span>Shared total</span><strong>{money(sharedTotal)}</strong></div></div>
        <ol>{#each detail.splitDetails as share}<li><div><strong>{share.person}</strong><small>Recorded allocation · {splitSharePercent(share, sharedTotal)}% of shared total</small></div><strong>{money(Math.abs(share.amountCents))}</strong></li>{/each}</ol>
      </section>
    {/if}
    {#if detail.itemSplit?.items?.length}
      <section class="transaction-item-split">
        <div><h3>Item breakdown</h3><p class="muted">The item allocation behind this shared expense.</p></div>
        <ol>{#each detail.itemSplit.items as item}{@const sharedCents = item.shares.reduce((total, share) => total + share.amountCents, 0)}<li><div><strong>{item.label}</strong><small>{#each item.shares as share, index}{index ? ' · ' : ''}{share.person} {money(share.amountCents)}{/each}{#if item.amountCents > sharedCents} · You {money(item.amountCents - sharedCents)}{/if}</small></div><strong>{money(item.amountCents)}</strong></li>{/each}</ol>
      </section>
    {/if}
    <button on:click={() => onEdit(detail)}>Edit expense</button>
  {:else if error}
    <output class="error">{error}</output>
  {:else}
    <p class="muted">Loading transaction…</p>
  {/if}
</section>
