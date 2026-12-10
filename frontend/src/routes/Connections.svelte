<script>
  export let data = null;
  export let error = '';
  export let busy = false;
  export let isSyncing;
  export let onLink;
  export let onSaveMapping;
  export let onSync;
  export let onDisconnect;
</script>

<section class="card connections-page">
  <div class="toolbar page-toolbar"><div><h2>Connections</h2><p class="muted">Choose which bank accounts Borton imports.</p></div>{#if data?.configured}<button on:click={() => onLink()} disabled={busy}>Connect account</button>{/if}</div>
  {#if error}<output class="error">{error}</output>{/if}
  {#if data && !data.configured}
    <p class="muted">Plaid is not configured on this server yet.</p>
  {:else if data}
    {#each data.connections as connection}
      <article class="connection-card"><header><div><h3>{connection.institution}</h3><small>{connection.status === 'reconnect_needed' ? 'Your sign-in information changed. Reconnect to continue importing.' : connection.lastSyncedAt ? `Last synced ${new Date(connection.lastSyncedAt).toLocaleString()}` : 'Choose accounts to import'}</small></div><div>{#if connection.status === 'reconnect_needed'}<button on:click={() => onLink(connection.id)} disabled={busy}>Reconnect {connection.institution}</button>{:else}<button class="secondary" on:click={() => onSync(connection)} disabled={isSyncing(connection.id) || !connection.accounts.some((account) => account.actualAccountId)}>{isSyncing(connection.id) ? 'Syncing…' : 'Sync now'}</button>{/if}</div></header><div class="connection-map">{#each connection.accounts as account}<label>{account.name}{#if account.mask} · ••••{account.mask}{/if}<select bind:value={account.actualAccountId}><option value="">Don't import</option>{#each data.actualAccounts as actualAccount}<option value={actualAccount.id}>{actualAccount.name}</option>{/each}</select></label>{/each}</div><button on:click={() => onSaveMapping(connection)} disabled={isSyncing(connection.id)}>Save accounts</button><button class="danger" type="button" on:click={() => onDisconnect(connection)} disabled={busy}>Disconnect</button></article>
    {:else}<p class="muted">No connected accounts yet.</p>{/each}
  {/if}
</section>

<style>
  .connection-card > .danger { margin-block-start: var(--space-3); background: var(--color-danger); color: #fff; }
</style>
