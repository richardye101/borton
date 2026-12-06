<script>
  import { onMount } from 'svelte';

  export let preview = '';
  export let onClose;

  let dialog;
  function close() { dialog?.close(); }
  function closeOnBackdrop(event) { if (event.target === dialog) close(); }
  onMount(() => dialog.showModal());
</script>

<dialog bind:this={dialog} class="receipt-preview-modal" aria-label="Receipt preview" on:close={onClose} on:click={closeOnBackdrop}>
  <button class="secondary" type="button" on:click={close} aria-label="Close receipt preview">×</button>
  <img src={preview} alt="Receipt preview">
</dialog>
