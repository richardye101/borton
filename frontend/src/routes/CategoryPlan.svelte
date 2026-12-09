<script>
  export let data = null;
  export let error = '';
  export let month;
  export let money;
  export let percent;
  export let onMonthChange;
  export let onRetry;
</script>

<section class="category-plan-page">
  <div class="category-plan-heading"><div><h2>Plan and Spending</h2><p class="muted">Budgeted in Actual, with this month’s Borton expenses beside it.</p></div><label>Month<input bind:value={month} type="month" on:change={onMonthChange}></label></div>
  {#if error}<section class="route-error" role="alert"><h2>Unable to load Category Plan</h2><p>{error}</p><button type="button" on:click={onRetry}>Retry Category Plan</button></section>{:else if data}
    <div class="category-plan-key"><span><i class="plan-budgeted"></i>Spent</span><span><i class="plan-remaining"></i>Remaining</span><small>Read-only. Edit your plan in Actual.</small></div>
    <div class="category-plan-list">{#each data.categories as row (row.id)}{@const used = percent(row)}<article class:over-plan={row.remainingCents < 0}><div class="category-plan-name"><span>{row.group}</span><h3>{row.name}</h3></div><div class="category-plan-bar" aria-label={`${row.name}: ${money(row.spentCents)} spent of ${money(row.budgetedCents)}`}><i class="plan-budgeted" style={`width:${used}%`}></i></div><div class="category-plan-amounts"><span><small>Budgeted</small><strong>{money(row.budgetedCents)}</strong></span><span><small>Spent</small><strong>{money(row.spentCents)}</strong></span><span><small>{row.remainingCents < 0 ? 'Over plan' : 'Remaining'}</small><strong class:negative={row.remainingCents < 0}>{money(Math.abs(row.remainingCents))}</strong></span></div></article>{:else}<p class="muted">No active expense categories for this month.</p>{/each}</div>
  {:else}<p class="muted">Loading category plan…</p>{/if}
</section>
