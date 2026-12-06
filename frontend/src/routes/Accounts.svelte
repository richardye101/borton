<script>
  import TransactionTable from '../components/ledger/TransactionTable.svelte';

  export let accountId = '';
  export let data = null;
  export let error = '';
  export let detail = null;
  export let detailError = '';
  export let money;
  export let onRefresh;
  export let onOpenAccount;
  export let onBack;
  export let accounts = [];
  export let categories = [];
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

<section class="accounts-page">
  {#if accountId}
    <section class="account-detail"><button class="back-title" type="button" on:click={onBack} aria-label="Back to accounts">← <span>All accounts</span></button>
      {#if detail}
        <div class="account-detail-heading"><div><h2>{detail.name}</h2><p class="muted">{detail.owner ? `${detail.owner}'s account` : 'Current balance from Actual.'}</p></div><strong class:negative={detail.balanceCents < 0}>{money(Math.abs(detail.balanceCents))}</strong></div>
        <section class="account-activity"><header><div><h3>Recent Account Activity</h3><p class="muted">The latest transactions affecting this balance.</p></div><button class="secondary" type="button" on:click={onRefresh}>Refresh</button></header>
          <TransactionTable rows={detail.transactions} source="account" {money} {accounts} {categories} bind:filters {filteredRows} {toggleSort} {sortIndicator} bind:editingId bind:edit bind:editError {savingEdit} bind:splittingId bind:splitMode bind:splitShares bind:splitItems onEdit={onEdit} onReviewLater={onReviewLater} onStartSplit={onStartSplit} onConfirmEdit={onConfirmEdit} onCancelEdit={onCancelEdit} {splitOwner} {splitDirection} {splitPreview} {onSetSplitMode} {onAddSplitPerson} {onRemoveSplitPerson} {onAddSplitItem} {onRemoveSplitItem} {onAddSplitItemShare} {onRemoveSplitItemShare} {onCancelSplit} {splitSummary} />
        </section>
      {:else if detailError}<output class="error">{detailError}</output>{:else}<p class="muted">Loading account…</p>{/if}
    </section>
  {:else}
    <header class="accounts-heading"><div><h2>Where Your Money Is</h2><p class="muted">Current balances from Actual.</p></div><button class="secondary" type="button" on:click={onRefresh}>Refresh</button></header>
    {#if error}<output class="error">{error}</output>{:else if data}<div class="accounts-total"><span>Across {data.accounts.length} open accounts</span><strong>{money(data.accounts.reduce((total, account) => total + account.balanceCents, 0))}</strong></div><div class="accounts-ledger">{#each data.accounts as account (account.id)}<button class:off-budget={!account.onBudget} class="account-balance" type="button" on:click={() => onOpenAccount(account.id)}><div><h3>{account.name}</h3>{#if account.owner}<p class="muted">{account.owner}'s account</p>{/if}</div><div><strong class:negative={account.balanceCents < 0}>{money(Math.abs(account.balanceCents))}</strong><small>{account.balanceCents < 0 ? 'Credit balance' : 'Current balance'}</small></div></button>{/each}</div>{:else}<p class="muted">Loading accounts…</p>{/if}
  {/if}
</section>
