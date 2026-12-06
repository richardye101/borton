<script>
  export let heading = '';
  export let description = '';
  export let headingId = '';
  export let tone = 'default';
  export let compact = false;
</script>

<section
  class:compact
  class={`section-surface section-surface--${tone}`}
  aria-labelledby={heading && headingId ? headingId : undefined}
>
  {#if heading || description}
    <header class="section-surface-header">
      <div>
        {#if heading}<h2 id={headingId || undefined}>{heading}</h2>{/if}
        {#if description}<p>{description}</p>{/if}
      </div>
      <slot name="actions" />
    </header>
  {/if}

  <div class="section-surface-content">
    <slot />
  </div>
</section>

<style>
  .section-surface {
    min-inline-size: 0;
    padding: var(--space-6);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .section-surface--muted {
    background: var(--color-surface-muted);
  }

  .section-surface--accent {
    border-color: transparent;
    background: var(--color-surface-accent);
  }

  .section-surface.compact {
    padding: var(--space-4);
  }

  .section-surface-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    margin-block-end: var(--space-5);
  }

  h2 {
    margin: 0;
    font-size: 1.125rem;
    line-height: 1.25;
    letter-spacing: -0.01em;
  }

  p {
    max-inline-size: 65ch;
    margin: var(--space-1) 0 0;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    line-height: 1.5;
    text-wrap: pretty;
  }

  .section-surface-content {
    min-inline-size: 0;
  }

  @media (max-width: 48rem) {
    .section-surface {
      padding: var(--space-4);
    }
  }
</style>
