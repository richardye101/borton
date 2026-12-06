<script>
  import DictationButton from '../lib/DictationButton.svelte';

  export let tab = 'chat';
  export let jobs = [];
  export let text = '';
  export let csrf = '';
  export let error = '';
  export let receiptLoading = false;
  export let pendingReceipt = null;
  export let pendingReceiptPreview = '';
  export let queueLabel;
  export let onClose;
  export let onTabChange;
  export let onSubmit;
  export let onUpload;
  export let onPreview;
  export let onRemoveReceipt;

  let imageInput;
  $: activeJobs = jobs.filter((job) => ['queued', 'processing', 'retry'].includes(job.status));
</script>

<button class="chat-scrim" aria-label="Close chat" on:click={onClose}></button>
<section class="chat" aria-label="Borton chat">
  <header class="chat-header"><div><strong>Borton</strong><small>Private budget assistant</small></div><button class="chat-close" type="button" on:click={onClose} aria-label="Close chat">×</button></header>
  <nav class="chat-tabs"><button type="button" class:active={tab === 'chat'} on:click={() => onTabChange('chat')}>Chat</button><button type="button" class:active={tab === 'queue'} on:click={() => onTabChange('queue')}>Activity{#if activeJobs.length}<span>{activeJobs.length}</span>{/if}</button></nav>
  {#if tab === 'chat'}
    <div class="messages">{#each [...jobs].reverse() as job}<article class="chat-thread"><div class="message user">{job.text}</div>{#if job.status === 'complete'}<div class="message assistant">{job.response}</div>{:else}<small class:failed={job.status === 'failed'} class="message-status">{queueLabel(job)}</small>{/if}</article>{:else}<div class="chat-empty"><strong>Ask Borton anything</strong><span>It can check receipts, find duplicates, and stage bulk changes for confirmation.</span></div>{/each}</div>
    {#if error}<output class="error chat-error">{error}</output>{/if}
    {#if receiptLoading}<small class="chat-receipt-status">Reading receipt…</small>{/if}
    <form class="chat-composer" on:submit|preventDefault={onSubmit}>
      <input class="sr-only" bind:this={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" on:change={onUpload}>
      <div class:with-receipt={pendingReceipt} class="chat-input-wrap"><textarea id="chat-message" bind:value={text} rows="1" placeholder="Message Borton" on:keydown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void onSubmit(); } }}></textarea>{#if pendingReceipt}<div class="chat-attachment"><button class="receipt-thumb" type="button" on:click={onPreview} aria-label="Preview receipt"><img src={pendingReceiptPreview} alt="Receipt preview"></button><button class="secondary" type="button" on:click|stopPropagation={onRemoveReceipt} aria-label="Remove receipt" title="Remove receipt">×</button></div>{/if}</div>
      <button type="button" class="chat-photo" on:click={() => imageInput?.click()} aria-label="Upload receipt photo" title="Upload receipt photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l1.5-2h5L16 7h4v12H4V7Z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
      <DictationButton bind:value={text} {csrf} />
      <button aria-label={pendingReceipt ? 'Read receipt' : 'Send message'} title={pendingReceipt ? 'Read receipt' : 'Send'} disabled={receiptLoading}>↑</button>
    </form>
  {:else}
    <div class="message-activity">{#each jobs as job}<article><div><strong>{job.status === 'complete' ? 'Delivered' : queueLabel(job)}</strong><small>{new Date(job.createdAt).toLocaleString()}</small></div><p>{job.text}</p>{#if job.response}<p class="activity-response">{job.response}</p>{/if}</article>{:else}<div class="chat-empty"><strong>No message activity yet</strong><span>Queued and completed web messages will appear here.</span></div>{/each}</div>
  {/if}
</section>
