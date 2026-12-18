<!--
  The privacy policy inside the app, so it can be read offline and from the
  Android app without leaving it. The website shows the same text at /privacy/.
-->
<script lang="ts">
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import { router } from '../lib/router.svelte'
  import Policy from '../privacy/Policy.svelte'
</script>

<div class="host">
  <header>
    <button class="back" onclick={() => router.navigate('/menu')}
      >← <span class="wide-only">Menu</span></button
    >
    <h1>Privacy policy</h1>
    <ThemeToggle />
  </header>
  <div class="scroller">
    <Policy />
  </div>
</div>

<style>
  .host {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-page);
    color: var(--text);
    padding-top: env(safe-area-inset-top);
    padding-bottom: env(safe-area-inset-bottom);
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--gap-grid);
    padding: var(--pad-page);
    border-bottom: 1px solid var(--border);
  }

  h1 {
    margin: 0 auto 0 0;
    font-size: clamp(1.125rem, 5vw, 1.5rem);
    font-weight: 600;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .back {
    white-space: nowrap;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  .back:hover {
    background: var(--btn-hover);
  }

  .back:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .scroller {
    flex: 1;
    overflow: auto;
    padding: var(--pad-page);
  }
</style>
