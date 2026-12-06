<script>
  export let data = null;
  export let error = '';
  export let month;
  export let money;
  export let percent;
  export let onMonthChange;
</script>

<section class="category-plan-page">
  <div class="category-plan-heading">
    <div><span class="eyebrow">Category plan</span><h2>Plan and spending</h2><p class="muted">Budgeted in Actual, with this month’s Borton expenses beside it.</p></div>
    <label>Month<input bind:value={month} type="month" on:change={onMonthChange}></label>
  </div>
  {#if error}
    <output class="error">{error}</output>
  {:else if data}
    <div class="category-plan-key"><span><i class="plan-budgeted"></i>Spent</span><span><i class="plan-remaining"></i>Remaining</span><small>Read-only — edit your plan in Actual.</small></div>
    <div class="category-plan-list">
      {#each data.categories as row (row.id)}
        {@const used = percent(row)}
        <article class:over-plan={row.remainingCents < 0}>
          <div class="category-plan-name"><span>{row.group}</span><h3>{row.name}</h3></div>
          <div class="category-plan-bar" aria-label={`${row.name}: ${money(row.spentCents)} spent of ${money(row.budgetedCents)}`}><i class="plan-budgeted" style={`width:${used}%`}></i></div>
          <div class="category-plan-amounts"><span><small>Budgeted</small><strong>{money(row.budgetedCents)}</strong></span><span><small>Spent</small><strong>{money(row.spentCents)}</strong></span><span><small>{row.remainingCents < 0 ? 'Over plan' : 'Remaining'}</small><strong class:negative={row.remainingCents < 0}>{money(Math.abs(row.remainingCents))}</strong></span></div>
        </article>
      {:else}
        <p class="muted">No active expense categories for this month.</p>
      {/each}
    </div>
  {:else}
    <p class="muted">Loading category plan…</p>
  {/if}
</section>
