<script>
  export let data = null;
  export let error = '';
  export let hideAmounts = false;
  export let money;
  export let balanceLabel;
  export let entryLabel;
  export let balancePercent;
  export let onToggleAmounts;
  export let onRefresh;
  export let onRetry;
</script>

<section class="card shared-page">
  <div class="toolbar page-toolbar"><h2>Shared Expenses</h2><div class="toolbar-actions"><button class="icon-button" class:pressed={hideAmounts} type="button" on:click={onToggleAmounts} aria-label={hideAmounts ? 'Show amounts' : 'Hide amounts'} title={hideAmounts ? 'Show amounts' : 'Hide amounts'}>◉</button><button class="icon-button" type="button" on:click={onRefresh} aria-label="Refresh shared expenses" title="Refresh shared expenses">↻</button></div></div>
  {#if error}<section class="route-error" role="alert"><h2>Unable to load Shared</h2><p>{error}</p><button type="button" on:click={onRetry}>Retry</button></section>{/if}
  {#if data?.people?.length}<div class="shared-grid">{#each data.people as person}<article class="shared-person"><header><div><h3>{person.name}</h3><small>{balanceLabel(person)}</small></div><strong class:negative={person.balanceCents < 0}>{money(Math.abs(person.balanceCents))}</strong></header><div class="shared-balance-rail" aria-label={`${person.name}: ${money(Math.abs(person.balanceCents))}`}><i class:negative={person.balanceCents < 0} style={`width:${balancePercent(person.balanceCents)}%`}></i></div><ol>{#each person.entries as entry}<li><div><strong>{entry.merchant || 'Settlement'}</strong><small>{entry.date}{#if entry.note} · {entry.note}{/if}</small></div><div><span class:negative={entry.direction === 'you_owe_them'}>{entryLabel(entry)} · {money(entry.amountCents)}</span><small>Balance: {money(Math.abs(entry.runningBalanceCents))} {entry.runningBalanceCents >= 0 ? 'owed to you' : 'you owe'}</small></div></li>{/each}</ol></article>{/each}</div>{:else if data}<p class="muted">No shared balances yet.</p>{:else}<p class="muted">Loading shared expenses…</p>{/if}
</section>
