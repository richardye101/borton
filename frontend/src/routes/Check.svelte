<script>
  export let error = '';
  export let onExtract;
  export let onAddInChat;
</script>

<section class="card">
  <h2>Check an expense</h2>
  <p>Upload a receipt or ask Chat when you only remember part of it.</p>
  <form on:submit|preventDefault={onExtract}>
    <input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" required>
    <button>Read receipt</button>
    {#if error}<output class="error">{error}</output>{/if}
  </form>
  <details><summary>Enter known details</summary><button type="button" on:click={onAddInChat}>Add in Chat</button></details>
</section>
