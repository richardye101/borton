<script>
  import Picker from '../lib/Picker.svelte';

  export let rows = [];
  export let categories = [];
  export let money;
  export let uploading = false;
  export let auditing = false;
  export let error = '';
  export let auditNotice = '';
  export let status = 'completed';
  export let query = '';
  export let filters = {};
  export let detailId = '';
  export let detail = null;
  export let detailLoading = false;
  export let detailError = '';
  export let draft = { id: '', category: '', note: '' };
  export let isImported;
  export let matchedTransactionId;
  export let reviewSortIndicator;
  export let onUpload;
  export let onStatusChange;
  export let onAudit;
  export let onRefresh;
  export let onSearch;
  export let onSort;
  export let onOpenDetail;
  export let onResolve;
  export let onImport;
  export let onOpenEdit;
</script>

<section class="card reviews-page">
  <div class="reviews-heading"><h2>Reviews</h2><p class="muted">Imported transactions and receipts wait here until you decide.</p></div>
  <div class="reviews-tools"><label class="receipt-upload">{uploading ? 'Queueing…' : 'Upload receipts'}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={uploading} on:change={onUpload}></label><select bind:value={status} on:change={onStatusChange} aria-label="Review status"><option value="open">Open</option><option value="completed">Completed</option><option value="all">All</option></select>{#if status === 'completed'}<button class="secondary" on:click={onAudit} disabled={auditing}>{auditing ? 'Checking…' : 'Review past imports'}</button>{/if}<button class="secondary" on:click={onRefresh}>Refresh</button></div>
  <form class="review-search" on:submit|preventDefault={onSearch}><input bind:value={query} placeholder="Search merchant, account, or institution"><button>Search</button></form>
  {#if error}<output class="error">{error}</output>{/if}{#if auditNotice}<output class="muted">{auditNotice}</output>{/if}
  <table class="transactions reviews-table">
    <thead><tr><th><button class="column-sort" on:click={() => onSort('date')}>Date {reviewSortIndicator('date')}</button></th><th><button class="column-sort" on:click={() => onSort('merchant')}>Merchant {reviewSortIndicator('merchant')}</button></th><th><button class="column-sort" on:click={() => onSort('account')}>Account {reviewSortIndicator('account')}</button></th><th>Source</th><th>Suggestion</th><th class="amount"><button class="column-sort" on:click={() => onSort('amount')}>Amount {reviewSortIndicator('amount')}</button></th><th></th></tr><tr class="column-filters"><th><input bind:value={filters.date} placeholder="Filter" aria-label="Filter review date"></th><th><input bind:value={filters.merchant} placeholder="Filter" aria-label="Filter review merchant"></th><th><input bind:value={filters.account} placeholder="Filter" aria-label="Filter review account"></th><th><input bind:value={filters.source} placeholder="Filter" aria-label="Filter review source"></th><th></th><th><input bind:value={filters.amount} placeholder="Filter" aria-label="Filter review amount"></th><th></th></tr></thead>
    <tbody>{#each rows as row}{@const transactionId = matchedTransactionId(row)}
      <tr class:review-expandable={true} class:review-selected={detailId === row.id} on:click={(event) => { if (!(event.target instanceof Element && event.target.closest('button, input, textarea, .picker'))) onOpenDetail(row); }}><td>{row.date || '—'}</td><td>{row.merchant || 'Receipt image'}</td><td>{row.account || '—'}</td><td>{row.institution || (row.source === 'manual' ? 'Review later' : row.source)}</td><td>{#if row.suggestion?.status === 'ready'}<span class="review-match">{row.suggestion.category}</span>{:else if transactionId}<button class="review-match review-match-button" on:click|stopPropagation={() => onOpenDetail(row)}>{row.source === 'manual' ? 'Follow up' : row.historical ? 'Already imported' : 'Matched'} <span>↗</span></button>{:else}<span class="muted">{row.suggestion?.status === 'unavailable' ? 'Choose manually' : 'Thinking…'}</span>{/if}</td><td class="amount">{row.amountCents == null ? '—' : money(Math.abs(row.amountCents))}</td><td class="review-actions">{#if isImported(row) && row.status !== 'completed'}{#if row.source === 'plaid' && row.candidates?.[0]}<button class="secondary" on:click|stopPropagation={() => onResolve(row, 'merge', row.candidates[0].id)}>Merge</button>{/if}<button class="secondary" on:click|stopPropagation={() => onOpenDetail(row)}>Review</button><button class="secondary" on:click|stopPropagation={() => onResolve(row, 'ignore')}>Ignore</button>{/if}</td></tr>
      {#if detailId === row.id}<tr class="review-detail"><td colspan="7">{#if detailLoading}<span class="muted">Loading transaction…</span>{:else if detail}<section class="review-detail-card"><div><span class="eyebrow">{row.source === 'manual' ? 'Review later' : 'Matched Actual transaction'}</span><strong>{detail.merchant}</strong><dl class="review-detail-facts"><div><dt>Date</dt><dd>{detail.date}</dd></div><div><dt>Account</dt><dd>{detail.account}</dd></div><div><dt>Category</dt><dd>{detail.category || 'Uncategorized'}</dd></div></dl><div class="review-detail-note"><span>Transaction note</span><p class:muted={!detail.note}>{detail.note || 'No note'}</p></div></div><div class="review-detail-actions"><strong>{money(Math.abs(detail.amountCents))}</strong><button class="secondary" on:click={() => onOpenEdit(detail)}>Open & edit</button></div></section>{:else if isImported(row) && row.status !== 'completed'}<section class="review-detail-card review-import-card"><div><span class="eyebrow">Imported transaction</span><strong>{row.merchant}</strong><dl class="review-detail-facts"><div><dt>Date</dt><dd>{row.date}</dd></div><div><dt>Account</dt><dd>{row.account}</dd></div><div><dt>Amount</dt><dd>{money(Math.abs(row.amountCents))}</dd></div></dl>{#if row.suggestion?.status === 'ready'}<p class="review-suggestion"><strong>Suggested category</strong> {row.suggestion.category}{#if row.suggestion.reason} — {row.suggestion.reason}{/if}</p>{:else if row.suggestion?.status === 'unavailable'}<p class="muted">No suggestion available. Choose one below.</p>{:else}<p class="muted">Finding a category suggestion…</p>{/if}</div><form class="review-import-form" on:submit|preventDefault={() => onImport(row)}><Picker label="Category" items={categories} bind:value={draft.category} placeholder="Choose a category" required /><label>Note<textarea bind:value={draft.note} rows="2" placeholder="Optional note"></textarea></label><div><button>Import with changes</button><button type="button" class="secondary" on:click={() => onResolve(row, 'ignore')}>Ignore</button></div></form></section>{:else}<output class="error">{detailError || 'Could not load the matched transaction.'}</output>{/if}</td></tr>{/if}
    {:else}<tr><td colspan="7" class="muted">Nothing needs review.</td></tr>{/each}</tbody>
  </table>
</section>
