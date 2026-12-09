<script>
  export let data = null;
  export let error = '';
  export let period = '90';
  export let updatedAt = null;
  export let hideAmounts = false;
  export let money;
  export let periodLabel;
  export let categoryChart = [];
  export let categoryGradient;
  export let chartColors = [];
  export let monthChart = [];
  export let monthHeight;
  export let monthLabel;
  export let monthLongLabel;
  export let categoryColor;
  export let hoveredMonth = null;
  export let onHoverMonth;
  export let onPeriodChange;
  export let onRefresh;
  export let onToggleAmounts;
  export let onRetry;
  export let onOpenLedger;
</script>

<section class="card summary-page">
  <div class="toolbar page-toolbar"><h2>Summary</h2><div class="toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} type="button" on:click={onToggleAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>◉</button><button class="icon-button" type="button" on:click={onRefresh} aria-label="Refresh summary" title={updatedAt ? `Updated ${updatedAt.toLocaleString()}` : 'Refresh summary'}>↻</button>{#if updatedAt}<small class="updated">Updated {updatedAt.toLocaleString()}</small>{/if}</div></div>
  {#if error}<section class="route-error" role="alert"><h2>Unable to load Summary</h2><p>{error}</p><button type="button" on:click={onRetry}>Retry Summary</button></section>
  {:else if data}
    <div class="summary-period"><label>Period<select bind:value={period} on:change={onPeriodChange}><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="all">All time</option></select></label></div>
    <div class="summary-total"><span>{periodLabel(data.period)} · {data.start} to {data.end}</span><strong>{money(data.totalCents)}</strong><small>{data.count} expenses</small></div>
    <section class="summary-visuals">
      <article class="chart-card"><div><h3>Spending by category</h3><p class="muted">Choose a category to view its expenses.</p></div><div class="donut-wrap"><div class="donut" style={`background:${categoryGradient(categoryChart)}`}><strong>{money(data.totalCents)}</strong><small>Total</small></div><ol class="chart-legend">{#each categoryChart as row, index}<li><button type="button" disabled={!row.filters} on:click={() => row.filters && onOpenLedger(row.filters)}><i style={`background:${chartColors[index % chartColors.length]}`}></i><span>{row.name}</span><strong>{money(row.amountCents)}</strong></button></li>{/each}</ol></div></article>
      <article class="chart-card month-chart"><div><h3>Monthly spending</h3><p class="muted">Choose a month to view its expenses.</p></div><div class="bars">{#each monthChart as row}<div class="bar-hover"><button type="button" aria-label={`${monthLongLabel(row.name)}: ${money(row.amountCents)}`} on:mouseenter={() => onHoverMonth(row)} on:mouseleave={() => onHoverMonth(null)} on:focus={() => onHoverMonth(row)} on:blur={() => onHoverMonth(null)} on:click={() => onOpenLedger(row.filters)}><span class="bar stack" style={`height:${monthHeight(row.amountCents)}%`}>{#each row.categories as category}<i aria-label={`${category.name}: ${money(category.amountCents)}`} style={`background:${categoryColor(category)};flex:${category.amountCents}`}></i>{/each}</span><small>{monthLabel(row.name)}</small></button>{#if hoveredMonth?.name === row.name}<section class="month-tooltip"><div><strong>{monthLongLabel(row.name)}</strong><span>{money(row.amountCents)}</span></div><ol>{#each row.categories as category}<li><i style={`background:${categoryColor(category)}`}></i><span>{category.name}</span><strong>{money(category.amountCents)}</strong></li>{/each}</ol></section>{/if}</div>{/each}</div></article>
    </section>
    <div class="breakdown-grid">{#each [['Category', data.byCategory], ['Account', data.byAccount], ['Month', data.byMonth]] as [title, rows]}<article><h3>{title}</h3><ol>{#each rows as row}<li><button type="button" on:click={() => onOpenLedger(row.filters)}><span>{row.name} <small>({row.count})</small></span><strong>{money(row.amountCents)}</strong></button></li>{/each}</ol></article>{/each}</div>
  {:else}<p class="muted">Loading…</p>{/if}
</section>
