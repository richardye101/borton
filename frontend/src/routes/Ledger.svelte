<script>
  import Picker from '../lib/Picker.svelte';
  import TransactionTable from '../components/ledger/TransactionTable.svelte';

  export let rows = [];
  export let error = '';
  export let search = '';
  export let quick;
  export let quickError = '';
  export let accounts = [];
  export let categories = [];
  export let money;
  export let hideAmounts = false;
  export let resultLabel = '';
  export let filteredBy = '';
  export let filters;
  export let filteredRows;
  export let toggleSort;
  export let sortIndicator;
  export let editingId = null;
  export let edit = null;
  export let editError = '';
  export let savingEdit = false;
  export let splittingId = null;
  export let splitMode = 'equal';
  export let splitShares = [];
  export let splitItems = [];
  export let highlightedTransactionId = '';
  export let purchaseGroupSelection = [];
  export let purchaseGroupCategoryId = '';
  export let purchaseGroupComment = '';
  export let purchaseGroupError = '';
  export let purchaseGroupBusy = false;
  export let purchaseGroupActionId = '';
  export let onToggleAmounts;
  export let onRefresh;
  export let onRetry;
  export let onAddQuickExpense;
  export let onSearch;
  export let onClearSearch;
  export let onClearFilters;
  export let onGroupSelected;
  export let onClearGroup;
  export let canGroupPurchase;
  export let togglePurchaseGroupSelection;
  export let ungroupPurchaseGroup;
  export let needsAttention;
  export let onEdit;
  export let onReviewLater;
  export let onStartSplit;
  export let onConfirmEdit;
  export let onCancelEdit;
  export let splitOwner;
  export let splitDirection;
  export let splitPreview;
  export let onSetSplitMode;
  export let onAddSplitPerson;
  export let onRemoveSplitPerson;
  export let onAddSplitItem;
  export let onRemoveSplitItem;
  export let onAddSplitItemShare;
  export let onRemoveSplitItemShare;
  export let onCancelSplit;
  export let splitSummary;
</script>

<section class="card ledger-page">
  <div class="toolbar page-toolbar">
    <div><h2>Ledger</h2>{#if filteredBy}<p class="muted">Showing {filteredBy}.</p>{/if}</div>
    <div class="toolbar-actions ledger-toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} type="button" on:click={onToggleAmounts} aria-pressed={hideAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>{#if hideAmounts}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-3.1 3.8M6.6 6.6C3.6 8.5 2 12 2 12s3.5 7 10 7a10.8 10.8 0 0 0 3.2-.5"/></svg>{:else}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>{/if}</button><button class="secondary ledger-refresh" type="button" on:click={onRefresh}>Refresh</button></div>
  </div>
  {#if error}<section class="route-error" role="alert"><h2>Unable to load Ledger</h2><p>{error}</p><button type="button" on:click={onRetry}>Retry</button></section>{/if}
  <section class="quick-add"><form on:submit|preventDefault={onAddQuickExpense}><div class="quick-add-heading"><h3>Quick Add</h3><button>Add Expense</button></div><div class="quick-fields"><label>Merchant<input bind:value={quick.merchant} placeholder="Merchant" required></label><label>Amount<input bind:value={quick.amount} placeholder="Amount" inputmode="decimal" required></label><label>Date<input bind:value={quick.date} type="date" required></label><Picker label="Paid From" items={accounts} bind:value={quick.account} placeholder="Search accounts" required /><Picker label="Category" items={categories} bind:value={quick.category} placeholder="Search categories" required /></div><label class="quick-note">Notes<textarea bind:value={quick.note} rows="2" placeholder="What was this for?"></textarea></label>{#if quickError}<output class="error">{quickError}</output>{/if}</form></section>
  <div class="toolbar search-bar"><input bind:value={search} on:input={onSearch} placeholder="Search transactions or use account:, category:, after:, before:, amount:" aria-label="Search transactions">{#if search}<button class="secondary" type="button" on:click={onClearSearch}>Clear</button>{/if}{#if filteredBy}<button class="secondary" type="button" on:click={onClearFilters}>Clear drill-down</button>{/if}<output class="muted">{resultLabel || `${rows.length} results`}</output></div>
  {#if purchaseGroupSelection.length}
    <form class="purchase-group-form" aria-labelledby="purchase-group-title" on:submit|preventDefault={onGroupSelected}><h3 id="purchase-group-title">Group Selected Expenses ({purchaseGroupSelection.length})</h3><ul class="purchase-group-members">{#each purchaseGroupSelection as member (member.id)}<li><span>{member.merchant} · {member.date} · {money(member.amountCents)}</span><small>Current category: {categories.find((category) => category.id === member.categoryId)?.name || 'Uncategorized'}</small></li>{/each}</ul><div class="purchase-group-fields"><label>New Shared Category<select bind:value={purchaseGroupCategoryId} required><option value="">Choose a category</option>{#each categories as category (category.id)}<option value={category.id}>{category.name}</option>{/each}</select></label><label>Shared Comment<textarea bind:value={purchaseGroupComment} rows="2" maxlength="1000" required></textarea></label></div><p class="muted">{purchaseGroupSelection.length < 2 ? 'Select at least one more expense.' : 'Each selected transaction’s category will change to the shared category.'}</p><div class="purchase-group-actions"><button type="submit" disabled={purchaseGroupBusy || purchaseGroupSelection.length < 2}>{purchaseGroupBusy ? 'Grouping…' : 'Group & Apply Category'}</button><button type="button" class="secondary" on:click={onClearGroup} disabled={purchaseGroupBusy}>Cancel</button></div></form>
  {/if}
  {#if purchaseGroupError}<output class="error purchase-group-error" role="alert">{purchaseGroupError}</output>{/if}
  <TransactionTable {rows} source="ledger" {money} {accounts} {categories} bind:filters {filteredRows} {toggleSort} {sortIndicator} bind:editingId bind:edit bind:editError {savingEdit} bind:splittingId bind:splitMode bind:splitShares bind:splitItems {highlightedTransactionId} groupEnabled={true} {purchaseGroupSelection} {purchaseGroupBusy} {purchaseGroupActionId} {canGroupPurchase} {togglePurchaseGroupSelection} {ungroupPurchaseGroup} {needsAttention} onEdit={onEdit} onReviewLater={onReviewLater} onStartSplit={onStartSplit} onConfirmEdit={onConfirmEdit} onCancelEdit={onCancelEdit} {splitOwner} {splitDirection} {splitPreview} {onSetSplitMode} {onAddSplitPerson} {onRemoveSplitPerson} {onAddSplitItem} {onRemoveSplitItem} {onAddSplitItemShare} {onRemoveSplitItemShare} {onCancelSplit} {splitSummary} />
</section>
