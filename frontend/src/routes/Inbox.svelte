<script>
  import { tick } from 'svelte';
  import ReviewQueue from '../components/reviews/ReviewQueue.svelte';
  import ReviewPanel from '../components/reviews/ReviewPanel.svelte';

  export let rows = [];
  export let total = 0;
  export let loading = false;
  export let error = '';
  export let busyId = '';
  export let categories = [];
  export let accounts = [];
  export let money;
  export let accountName;
  export let pending;
  export let candidates;
  export let candidateLabel;
  export let confirmLabel;
  export let onPropose;
  export let onConfirm;
  export let onComplete;
  export let onIgnore;
  export let onLoadMore;

  export let selectedId = '';
  let mobilePanelOpen = false;
  let reviewQueue;
  let reviewPanel;

  $: if (selectedId && rows.length && !rows.some((row) => row.id === selectedId)) selectedId = '';
  $: selected = rows.find((row) => row.id === selectedId) || null;
  $: if (selectedId && selectedId !== linkedSelection && rows.some((row) => row.id === selectedId)) { linkedSelection = selectedId; void openLinkedReview(); }

  let linkedSelection = '';
  function reducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function panelEnter() {
    const reduced = reducedMotion();
    return {
      duration: reduced ? 0 : 350,
      css: (t) => `opacity: ${t};${reduced ? '' : ` transform: translateY(${(1 - t) * 8}px);`}`,
    };
  }

  function panelExit() {
    const reduced = reducedMotion();
    return {
      duration: reduced ? 0 : 150,
      css: (t) => `opacity: ${t};${reduced ? '' : ` transform: translateY(${(1 - t) * -4}px);`}`,
    };
  }

  function mobileLayout() {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 48rem)').matches;
  }

  async function openLinkedReview() {
    await tick();
    if (mobileLayout()) {
      mobilePanelOpen = true;
      await tick();
      reviewPanel?.focusBack();
    } else {
      reviewQueue?.focusSelected();
    }
  }

  async function openMobilePanel() {
    mobilePanelOpen = true;
    if (!mobileLayout()) return;
    await tick();
    reviewPanel?.focusBack();
  }

  async function closeMobilePanel() {
    mobilePanelOpen = false;
    if (!mobileLayout()) return;
    await tick();
    reviewQueue?.focusSelected();
  }

  async function completeReview(action, row) {
    await action(row);
    await tick();
    reviewPanel?.focusPanel();
  }
</script>

<section class:mobile-panel-open={mobilePanelOpen} class:has-selection={selected} class="review-inbox" aria-label="Open review inbox">
  {#if error}<output class="error" role="alert">{error}</output>{/if}
  {#if rows.length}
    <div class="review-inbox-queue">
      <ReviewQueue bind:this={reviewQueue} bind:selectedId {rows} {total} {loading} {money} {accountName} on:select={openMobilePanel} on:more={onLoadMore} />
    </div>
    {#if selected}
      {#key selectedId}
        <div class="review-inbox-detail" in:panelEnter out:panelExit>
          <ReviewPanel
            bind:this={reviewPanel}
            row={selected}
            {categories}
            {accounts}
            {busyId}
            {money}
            {accountName}
            {pending}
            {candidates}
            {candidateLabel}
            {confirmLabel}
            on:back={closeMobilePanel}
            on:propose={(event) => onPropose(event.detail)}
            on:confirm={(event) => completeReview(onConfirm, event.detail)}
            on:complete={(event) => completeReview(onComplete, event.detail)}
            on:ignore={(event) => completeReview(onIgnore, event.detail)}
          />
        </div>
      {/key}
    {/if}
  {:else if loading}
    <p class="review-inbox-status" aria-live="polite">Loading reviews…</p>
  {:else}
    <section class="review-inbox-empty"><h2>No Open Reviews</h2><p>New bank transactions and receipts appear here before anything changes in Actual.</p></section>
  {/if}
</section>

<style>
  .review-inbox { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-6); max-inline-size: 72rem; }
  .review-inbox.has-selection { grid-template-columns: minmax(17rem, 0.72fr) minmax(0, 1.28fr); }
  .review-inbox-queue { min-inline-size: 0; }
  .review-inbox-detail { min-inline-size: 0; }
  .error { grid-column: 1 / -1; color: var(--color-danger); font-size: 0.875rem; line-height: 1.5; }
  .review-inbox-status, .review-inbox-empty { padding: var(--space-6); border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface-muted); color: var(--color-text-muted); line-height: 1.5; }
  .review-inbox-empty h2, .review-inbox-empty p { margin: 0; }
  .review-inbox-empty h2 { color: var(--color-text); font-size: 1.25rem; }
  .review-inbox-empty p { max-inline-size: 45ch; margin-block-start: var(--space-2); }
  @media (max-width: 48rem) { .review-inbox { display: block; margin-inline: calc(-1 * var(--space-4)); } .review-inbox-detail { display: none; } .review-inbox.mobile-panel-open .review-inbox-queue { display: none; } .review-inbox.mobile-panel-open .review-inbox-detail { display: block; } .review-inbox-status, .review-inbox-empty { margin: var(--space-4); } }
</style>
