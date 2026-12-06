<script>
  export let preview = '';
  export let onClose;
</script>

<button class="receipt-preview-scrim" aria-label="Close receipt preview" on:click={onClose}></button>
<dialog class="receipt-preview-modal" open aria-label="Receipt preview">
  <button class="secondary" type="button" on:click={onClose} aria-label="Close receipt preview">×</button>
  <img src={preview} alt="Receipt preview">
</dialog>
