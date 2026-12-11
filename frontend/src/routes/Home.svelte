<script>
  export let data = null;
  export let error = '';
  export let reviewCount = 0;
  export let rows = [];
  export let money;
  export let categoryChart = [];
  export let chartColors = [];
  export let monthChart = [];
  export let monthHeight;
  export let monthLabel;
  export let monthLongLabel;
  export let categoryColor;
  export let onRetry;
  export let onOpenReviews;
  export let onOpenLedger;
  export let onOpenTransaction;

  let selectedMonth = '';
  let selectedMonthData;
  $: selectedMonthData = monthChart.find((row) => row.name === selectedMonth) || monthChart.at(-1);
</script>

<section class="home-dashboard" aria-labelledby="home-title">
  <header class="home-heading"><div><h2 id="home-title">Home</h2><p>Recent spending and work waiting for you.</p></div></header>

  {#if error}<section class="route-error" role="alert"><h2>Unable to load Home</h2><p>{error}</p><button type="button" on:click={onRetry}>Retry</button></section>{/if}

  {#if reviewCount}
    <section class="review-banner" aria-labelledby="review-banner-title">
      <div><h3 id="review-banner-title">Review Transactions</h3><p>{reviewCount} {reviewCount === 1 ? 'transaction needs' : 'transactions need'} your decision.</p></div>
      <button type="button" on:click={onOpenReviews}>Review Transactions</button>
    </section>
  {/if}

  {#if data}
    <section class="home-metrics" aria-label="Period summary">
      <div><span>Spending</span><strong>{money(data.totalCents)}</strong></div>
      <div><span>Expenses</span><strong>{data.count}</strong></div>
      <div><span>Reviews Waiting</span><strong>{reviewCount}</strong></div>
    </section>

    <section class="home-charts" aria-label="Spending charts">
      <article class="home-chart"><div><h3>Spending by category</h3><p>Choose a category to view its expenses.</p></div><ol class="home-category-chart">{#each categoryChart as row, index}<li><button type="button" disabled={!row.filters} on:click={() => row.filters && onOpenLedger(row.filters)}><span>{row.name}</span><strong>{money(row.amountCents)}</strong><i aria-hidden="true"><b style={`width:${data.totalCents ? (row.amountCents / data.totalCents) * 100 : 0}%;background:${chartColors[index % chartColors.length]}`}></b></i></button></li>{/each}</ol></article>
      <article class="home-chart home-month-chart">
        <div><h3>Monthly spending</h3><p>Choose a month to view its category breakdown.</p></div>
        <div class="bars">
          {#each monthChart as row}
            <button type="button" aria-pressed={selectedMonthData === row} aria-label={`${monthLongLabel(row.name)}: ${money(row.amountCents)}`} on:click={() => selectedMonth = row.name}>
              <strong>{money(row.amountCents)}</strong>
              <span class="bar stack" style={`height:${monthHeight(row.amountCents)}%`}>
                {#each row.categories as category}
                  <i aria-label={`${category.name}: ${money(category.amountCents)}`} style={`background:${categoryColor(category)};flex:${category.amountCents}`}></i>
                {/each}
              </span>
              <small>{monthLabel(row.name)}</small>
            </button>
          {/each}
        </div>
        {#if selectedMonthData}
          <section class="month-breakdown" aria-labelledby="month-breakdown-title">
            <div><h4 id="month-breakdown-title">{monthLongLabel(selectedMonthData.name)} Category Breakdown</h4><button type="button" on:click={() => onOpenLedger(selectedMonthData.filters)}>View in Ledger</button></div>
            <ol>{#each selectedMonthData.categories as category}<li><i aria-hidden="true" style={`background:${categoryColor(category)}`}></i><span>{category.name}</span><strong>{money(category.amountCents)}</strong></li>{/each}</ol>
          </section>
        {/if}
      </article>
    </section>
  {:else}<p class="muted">Loading your dashboard…</p>{/if}

  <section class="home-recent" aria-labelledby="recent-transactions-title"><div class="home-section-heading"><h3 id="recent-transactions-title">Recent Transactions</h3><a href="/ledger" on:click={(event) => onOpenLedger(event)}>View Ledger</a></div>{#if rows.length}<table><thead><tr><th>Date</th><th>Merchant</th><th>Account</th><th>Category</th><th class="amount">Amount</th></tr></thead><tbody>{#each rows as row (row.id)}<tr><td>{row.date}</td><td><a href={`/transactions/${encodeURIComponent(row.id)}`} on:click={(event) => onOpenTransaction(event, row.id)}>{row.merchant}</a></td><td>{row.account || 'Account pending'}</td><td>{row.category || 'Uncategorized'}</td><td class="amount">{money(row.amountCents)}</td></tr>{/each}</tbody></table>{:else}<p class="muted">No recent transactions.</p>{/if}</section>
</section>
