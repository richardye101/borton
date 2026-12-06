<script>
  import Picker from '../lib/Picker.svelte';
  import DictationButton from '../lib/DictationButton.svelte';

  export let batch = [];
  export let accounts = [];
  export let categories = [];
  export let csrf = '';
  export let error = '';
  export let onSave;
</script>

<section class="card">
  <h2>Review expenses</h2>
  {#if batch.length}
    <section class="batch">{#each batch as row (row.clientId)}<article class="receipt"><label>Merchant<input bind:value={row.merchant}></label><label>Amount<input bind:value={row.amount} inputmode="decimal"></label><label>Date<input bind:value={row.date} type="date"></label><Picker label="Paid from" items={accounts} bind:value={row.account} placeholder="Search accounts" /><Picker label="Category" items={categories} bind:value={row.category} placeholder="Search categories" /><label class="receipt-note notes-field">Notes<textarea bind:value={row.note} rows="2"></textarea><DictationButton bind:value={row.note} {csrf} /></label>{#if row.duplicates?.length}<label class="duplicate-choice">Likely duplicate <input bind:checked={row.duplicateAcknowledged} type="checkbox"> intentionally new</label>{/if}</article>{/each}</section>
    <button on:click={onSave}>Save expenses</button>
    {#if error}<output class="error">{error}</output>{/if}
  {:else}
    <p class="muted">Use Check an expense to upload a receipt, or add one from Home.</p>
  {/if}
</section>
