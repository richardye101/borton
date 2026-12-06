<script>
  export let title = 'Borton';
  export let navigation = [];
  export let activePath = '';
</script>

<div class="app-shell">
  <a class="skip-link" href="#app-content">Skip To Content</a>

  <aside class="app-shell-sidebar" aria-label="Workspace">
    <div class="app-shell-brand">
      <slot name="brand"><strong>{title}</strong></slot>
    </div>

    <nav aria-label="Main navigation">
      {#each navigation as item}
        <a href={item.href} class:active={activePath === item.href} aria-current={activePath === item.href ? 'page' : undefined}>{item.label}</a>
      {/each}
    </nav>

    <footer class="app-shell-account">
      <slot name="account" />
    </footer>
  </aside>

  <div class="app-shell-workspace">
    <nav class="app-shell-mobile-nav" aria-label="Main navigation">
      {#each navigation as item}
        <a href={item.href} class:active={activePath === item.href} aria-current={activePath === item.href ? 'page' : undefined}>{item.label}</a>
      {/each}
    </nav>

    <main id="app-content" class="app-shell-content motion-orient" tabindex="-1">
      <slot />
    </main>
  </div>
</div>

<style>
  .app-shell {
    display: grid;
    grid-template-columns: 13rem minmax(0, 1fr);
    min-block-size: 100dvh;
    background: var(--color-surface);
    color: var(--color-text);
  }

  .skip-link {
    position: fixed;
    inset-block-start: var(--space-2);
    inset-inline-start: var(--space-2);
    z-index: 2;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--color-text);
    color: var(--color-surface);
    text-decoration: none;
    transform: translateY(-150%);
  }

  .skip-link:focus-visible {
    transform: translateY(0);
  }

  .app-shell-sidebar {
    position: sticky;
    inset-block-start: 0;
    display: flex;
    flex-direction: column;
    block-size: 100dvh;
    padding: var(--space-6) var(--space-4);
    border-inline-end: 1px solid var(--color-border);
    background: var(--color-surface-muted);
  }

  .app-shell-brand {
    padding-inline: var(--space-3);
    font-size: 1.25rem;
    letter-spacing: -0.02em;
  }

  .app-shell-sidebar nav,
  .app-shell-mobile-nav {
    display: grid;
    gap: var(--space-1);
  }

  .app-shell-sidebar nav {
    margin-block-start: var(--space-7);
  }

  .app-shell-sidebar nav a,
  .app-shell-mobile-nav a {
    min-block-size: 2.5rem;
    padding: 0.625rem var(--space-3);
    border-radius: var(--radius-md);
    color: var(--color-text);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
  }

  @media (hover: hover) {
    .app-shell-sidebar nav a:hover,
    .app-shell-mobile-nav a:hover {
      background: var(--color-surface-accent);
    }
  }

  .app-shell-sidebar nav a.active,
  .app-shell-mobile-nav a.active {
    background: var(--color-accent);
    color: var(--color-surface);
  }

  .app-shell-account {
    margin-block-start: auto;
  }

  .app-shell-workspace {
    min-inline-size: 0;
  }

  .app-shell-mobile-nav {
    display: none;
  }

  .app-shell-content {
    min-inline-size: 0;
    padding: var(--space-6) var(--space-7);
  }

  @media (max-width: 48rem) {
    .app-shell {
      display: block;
    }

    .app-shell-sidebar {
      display: none;
    }

    .app-shell-mobile-nav {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      display: flex;
      min-block-size: var(--shell-mobile-height);
      align-items: center;
      gap: var(--space-1);
      overflow-x: auto;
      padding: var(--space-2) var(--space-4);
      border-block-end: 1px solid var(--color-border);
      background: var(--color-surface);
      overscroll-behavior-inline: contain;
    }

    .app-shell-mobile-nav a {
      flex: 0 0 auto;
    }

    .app-shell-content {
      padding: var(--space-5) var(--space-4);
    }
  }
</style>
