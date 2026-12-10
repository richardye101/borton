<script>
  import Picker from '../../lib/Picker.svelte';

  export let rows = [];
  export let source = 'ledger';
  export let money;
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
  export let highlightedTransactionId = '';
  export let groupEnabled = false;
  export let purchaseGroupSelection = [];
  export let purchaseGroupBusy = false;
  export let purchaseGroupActionId = '';
  export let canGroupPurchase;
  export let togglePurchaseGroupSelection;
  export let ungroupPurchaseGroup;
  export let needsAttention = () => false;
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

<table class="transactions">
  <thead>
    <tr>
      <th><button class="column-sort" type="button" on:click={() => toggleSort('date')}>Date {sortIndicator('date')}</button></th>
      <th><button class="column-sort" type="button" on:click={() => toggleSort('merchant')}>Merchant {sortIndicator('merchant')}</button></th>
      <th><button class="column-sort" type="button" on:click={() => toggleSort('account')}>Account {sortIndicator('account')}</button></th>
      <th><button class="column-sort" type="button" on:click={() => toggleSort('category')}>Category {sortIndicator('category')}</button></th>
      <th>Notes</th>
      <th class="amount"><button class="column-sort" type="button" on:click={() => toggleSort('amount')}>Amount {sortIndicator('amount')}</button></th>
      <th class="row-actions"><span class="sr-only">Actions</span></th>
    </tr>
    <tr class="column-filters">
      <th><input bind:value={filters.date} aria-label="Filter date" placeholder="Filter"></th>
      <th><input bind:value={filters.merchant} aria-label="Filter merchant" placeholder="Filter"></th>
      <th><input bind:value={filters.account} aria-label="Filter account" placeholder="Filter"></th>
      <th><input bind:value={filters.category} aria-label="Filter category" placeholder="Filter"></th>
      <th></th>
      <th><input bind:value={filters.amount} aria-label="Filter amount" placeholder="Filter"></th>
      <th></th>
    </tr>
  </thead>
  <tbody>
    {#each filteredRows(rows) as row (row.id)}
      <tr id={`transaction-${row.id}`} class:editing={editingId === row.id} class:highlighted={highlightedTransactionId === row.id}>
        {#if editingId === row.id}
          <td><input id={`edit-${row.id}-date`} bind:value={edit.date} type="date" aria-label="Date"></td>
          <td><input id={`edit-${row.id}-merchant`} bind:value={edit.merchant} aria-label="Merchant"></td>
          <td><Picker label="" inputId={`edit-${row.id}-account`} items={accounts} bind:value={edit.account} placeholder="Account" /></td>
          <td><Picker label="" inputId={`edit-${row.id}-category`} items={categories} bind:value={edit.category} placeholder="Category" /></td>
          <td><textarea id={`edit-${row.id}-note`} bind:value={edit.note} rows="2" aria-label="Notes"></textarea></td>
          <td class="amount"><input id={`edit-${row.id}-amount`} bind:value={edit.amount} inputmode="decimal" aria-label="Amount"></td>
          <td class="edit-actions">
            {#if edit.hasSharedDebt}
              <button class="table-icon secondary" type="button" disabled title="Already a shared expense" aria-label="Already a shared expense"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 16 20M16 4 8 20"/></svg></button>
            {:else}
              <button class="table-icon secondary" type="button" on:click={onStartSplit} disabled={savingEdit} title="Convert to shared expense" aria-label="Convert to shared expense"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 16 20M16 4 8 20"/></svg></button>
            {/if}
            <button class="table-icon" type="button" on:click={onConfirmEdit} disabled={savingEdit} title="Save changes" aria-label="Save changes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button>
            <button class="table-icon secondary" type="button" on:click={onCancelEdit} title="Cancel editing" aria-label="Cancel editing"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
          </td>
        {:else}
          <td><button class="cell-edit" type="button" on:click={() => onEdit(row, 'date', source)}>{row.date}</button></td>
          <td class="purchase-group-merchant">
            {#if groupEnabled && canGroupPurchase(row)}
              <label class="purchase-group-select">
                <input type="checkbox" checked={purchaseGroupSelection.some((member) => member.id === row.id)} on:change={(event) => togglePurchaseGroupSelection(row, event.currentTarget.checked)} disabled={purchaseGroupBusy || (purchaseGroupSelection.length >= 50 && !purchaseGroupSelection.some((member) => member.id === row.id))}>
                <span class="sr-only">Select {row.merchant} for a purchase group</span>
              </label>
            {/if}
            <button class="cell-edit" type="button" on:click={() => onEdit(row, 'merchant', source)}>{row.merchant}</button>
            <small class="transaction-context">{row.account} · {row.category || 'Uncategorized'}</small>
            {#if needsAttention(row.id)}<span class="transaction-attention">Needs attention</span>{/if}
            {#if groupEnabled && row.purchaseGroup}
              <small class="purchase-group-comment"><strong>Group comment:</strong> {row.purchaseGroup.comment}</small>
              <button type="button" class="secondary purchase-group-ungroup" on:click={() => ungroupPurchaseGroup(row)} disabled={purchaseGroupActionId === row.purchaseGroup.id}>{purchaseGroupActionId === row.purchaseGroup.id ? 'Removing…' : 'Ungroup'}</button>
            {/if}
          </td>
          <td><button class="cell-edit" type="button" on:click={() => onEdit(row, 'account', source)}>{row.account}</button></td>
          <td><button class="cell-edit" type="button" on:click={() => onEdit(row, 'category', source)} aria-label={`Edit category${row.category ? `: ${row.category}` : ' (empty)'}`}>{row.category || ''}</button></td>
          <td><button class="cell-edit" type="button" on:click={() => onEdit(row, 'note', source)}>{row.note || '—'}</button></td>
          <td class="amount"><button class="cell-edit" type="button" on:click={() => onEdit(row, 'amount', source)}>{#if row.splitDetails?.length || row.sharedDebt}<small class="split-total">Total</small>{/if}{money(row.amountCents)}</button></td>
          <td class="row-actions">
            <button class="row-action" type="button" on:click={() => onEdit(row, 'merchant', source)} aria-label="Edit expense" title="Edit expense"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button>
            <button class="row-action secondary" type="button" on:click={() => onReviewLater(row)} aria-label="Review later" title="Review later"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg></button>
          </td>
        {/if}
      </tr>
      {#if editingId === row.id && editError}<tr class="edit-error"><td colspan="7"><output class="error">{editError}</output></td></tr>{/if}
      {#if splittingId === row.id}
        {@const preview = splitPreview()}
        <tr class="split-editor"><td colspan="7"><div>
          <strong>{splitDirection()}</strong>
          {#if !splitItems.length}<div class="split-mode" role="group" aria-label="Split method">
            <button class:pressed={splitMode === 'equal'} class="secondary" type="button" on:click={() => onSetSplitMode('equal')}>Equal</button>
            <button class:pressed={splitMode === 'amount'} class="secondary" type="button" on:click={() => onSetSplitMode('amount')}>$</button>
            <button class:pressed={splitMode === 'percent'} class="secondary" type="button" on:click={() => onSetSplitMode('percent')}>%</button>
          </div>
          {#if splitOwner()}
            <label class="split-value">{splitMode === 'equal' ? 'Your share' : splitMode === 'amount' ? 'Your amount' : 'Your %'}
              {#if splitMode !== 'equal'}<input bind:value={splitShares[0].value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Your share">{/if}
            </label>
          {:else}
            <div class="split-people">{#each splitShares as share, index}<div>
              <input bind:value={share.person} placeholder="Name" aria-label="Person sharing this expense">
              {#if splitMode !== 'equal'}<input bind:value={share.value} inputmode="decimal" placeholder={splitMode === 'amount' ? '0.00' : '0'} aria-label="Share amount">{/if}
              {#if splitShares.length > 1}<button class="secondary split-remove" type="button" on:click={() => onRemoveSplitPerson(index)} aria-label={`Remove ${share.person || 'person'}`}>×</button>{/if}
            </div>{/each}<button class="secondary split-add" type="button" on:click={onAddSplitPerson}>+ Person</button></div>
          {/if}{/if}
          {#if !splitOwner() && !splitItems.length}<button class="secondary split-items-trigger" type="button" on:click={onAddSplitItem}>Split by items</button>{:else if splitItems.length}<button class="secondary split-items-trigger" type="button" on:click={() => splitItems = []}>Use person-level split</button>{/if}
          {#if preview && !splitItems.length}<small>You: {money(preview.yourCents)}</small>{/if}
          <small>Use Save changes to save</small><button class="secondary" type="button" on:click={onCancelSplit} aria-label="Cancel split">Cancel split</button>
        </div></td></tr>
      {/if}
      {#if splittingId === row.id && splitItems.length}
        <tr class="split-items"><td colspan="7"><section><header><div><strong>Item allocations</strong><small>Each item can be shared with more than one person. Your remainder stays yours.</small></div><button class="secondary" type="button" on:click={onAddSplitItem}>Add item</button></header>
          {#each splitItems as item, itemIndex}<article><div class="split-item-core"><input bind:value={item.label} placeholder="Item" aria-label="Item name"><input bind:value={item.amount} inputmode="decimal" placeholder="0.00" aria-label="Item amount"></div><div class="split-item-shares">{#each item.shares as share, shareIndex}<div><input bind:value={share.person} placeholder="Person" aria-label={`Person sharing ${item.label || 'item'}`}><input bind:value={share.amount} inputmode="decimal" placeholder="0.00" aria-label="Share amount">{#if item.shares.length > 1}<button class="secondary split-remove" type="button" on:click={() => onRemoveSplitItemShare(itemIndex, shareIndex)} aria-label="Remove item share">×</button>{/if}</div>{/each}<button class="secondary split-add" type="button" on:click={() => onAddSplitItemShare(itemIndex)}>+ Person</button></div><button class="secondary split-remove" type="button" on:click={() => onRemoveSplitItem(itemIndex)}>Remove item</button></article>{/each}
        </section></td></tr>
      {/if}
      {#if splitSummary(row) && editingId !== row.id}
        {@const sharing = splitSummary(row)}
        <tr class:negative={sharing.direction === 'you_owe_them'} class="split-line split-summary"><td></td><td colspan="2"><span class="split-label">↳ {sharing.direction === 'they_owe_you' ? `${sharing.person} owes you` : `You owe ${sharing.person}`}</span></td><td><span>{sharing.account}</span></td><td></td><td class="amount">{money(sharing.amountCents)}</td><td></td></tr>
      {/if}
    {:else}
      <tr><td colspan="7" class="muted">No transactions found.</td></tr>
    {/each}
  </tbody>
</table>
