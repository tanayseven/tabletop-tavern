<!-- The website's /privacy/ page: the policy under a plain heading. -->
<script lang="ts">
  import Policy from '../privacy/Policy.svelte'
</script>

<main>
  <p class="home"><a href="/">← Tabletop Tavern</a></p>
  <h1>Privacy policy</h1>
  <Policy />
</main>

<style>
  /* The game shell pins html, body and #app to the viewport and scrolls inside
     its own containers; this page scrolls like a document. */
  :global(html),
  :global(body),
  :global(#app) {
    height: auto;
    min-height: 100%;
  }

  :global(body) {
    background: var(--bg-page);
    color: var(--text);
  }

  main {
    max-width: 70ch;
    margin: 0 auto;
    padding: var(--gap-page) var(--pad-page) 4rem;
  }

  h1 {
    margin: 1rem 0 0.5rem;
    font-size: var(--fs-title);
  }

  .home a {
    color: var(--text-muted);
  }

  a:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
</style>
