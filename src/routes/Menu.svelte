<script lang="ts">
  import GameCard from '../components/GameCard.svelte'
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import { GAMES } from '../lib/games'
  import { menuSections } from '../lib/menu-search'
  import { isDesktopApp, isWeb, quitApp } from '../lib/platform'
  import { router } from '../lib/router.svelte'

  /** Where the source of this program is offered, as the AGPL requires. */
  const SOURCE_URL = 'https://github.com/tanayseven/tabletop-tavern'

  let query = $state('')

  const sections = $derived(menuSections(GAMES, query))
  const matchCount = $derived(
    sections.reduce((n, section) => n + section.games.length, 0),
  )
  const searching = $derived(query.trim() !== '')

  // Escape clears the field. Browsers disagree on whether a search input does
  // this by itself, so it's done here rather than left to chance.
  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && query !== '') {
      query = ''
      event.preventDefault()
    }
  }
</script>

<main class="page">
  <!-- Outside the scroll container, so the title and the theme toggle stay put
       while the games scroll under them. -->
  <div class="header">
    <div class="topbar">
      <button class="online" onclick={() => router.navigate('/online')}>
        Play online
      </button>
      <ThemeToggle />
    </div>

    <h1>Tabletop Tavern</h1>

    <!-- In the fixed header, not the scroller, so it stays in reach however far
         down the list the player has scrolled. -->
    <div class="search" role="search">
      <input
        type="search"
        bind:value={query}
        onkeydown={onKeydown}
        placeholder="Search games"
        aria-label="Search games"
        autocomplete="off"
        spellcheck="false"
      />
    </div>
    <!-- Announced only while searching: a count read out on every page load
         would just be noise. -->
    <p class="visually-hidden" aria-live="polite">
      {#if searching}
        {matchCount === 1 ? '1 game' : `${matchCount} games`} found
      {/if}
    </p>
  </div>

  <div class="scroller">
    <div class="content" class:searching>
      <!-- The Bevy version chunked these into explicit rows of three to dodge a
           taffy layout bug (see the old src/menu.rs). CSS has no such bug, so
           this is a plain wrapping flex row -- which also happens to be what
           makes the menu work on a narrow phone. Flex (not grid) so the short
           final row stays centred, matching how the ten buttons used to look. -->
      {#each sections as section (section.category)}
        {@const headingId = `section-${section.category.replace(/\W+/g, '-')}`}
        <section class="section" aria-labelledby={headingId}>
          <h2 id={headingId}>{section.category}</h2>
          <div class="grid">
            {#each section.games as game (game.id)}
              <GameCard {game} />
            {/each}
          </div>
        </section>
      {:else}
        <p class="empty">No games match “{query.trim()}”.</p>
      {/each}

      <!-- Links, not buttons, so they read as the small print they are. The
           source link is what the AGPL asks of a game people play over a
           network, so it must point at the code of what's running. The apps
           show the address as text instead: a link would load GitHub inside
           the game's own window, and an installed copy isn't played over a
           network anyway (its release page carries the source). -->
      <p class="small-print">
        <a href="#/privacy">Privacy policy</a>
        <span aria-hidden="true">·</span>
        {#if isWeb}
          <a href={SOURCE_URL}>Source code (AGPL-3.0)</a>
        {:else}
          <span
            >Source code (AGPL-3.0): {SOURCE_URL.replace('https://', '')}</span
          >
        {/if}
      </p>

      {#if isDesktopApp}
        <button class="quit" onclick={quitApp}>Quit</button>
      {/if}
    </div>
  </div>
</main>

<style>
  .small-print {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 0.5em;
    margin: var(--gap-page) auto 0;
    color: var(--text-muted);
    font-size: var(--fs-note);
  }

  .small-print a {
    color: inherit;
  }

  .small-print a:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .page {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--pad-page);
    /* Plus the iOS notch/home-indicator insets, which the Bevy build never
       had to think about. */
    padding-top: max(var(--pad-page), env(safe-area-inset-top));
    padding-bottom: max(var(--pad-page), env(safe-area-inset-bottom));
    background: var(--bg-page);
    /* The page itself no longer scrolls -- .scroller does, so that the header
       above it stays put. */
    overflow: hidden;
  }

  .header {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    row-gap: var(--gap-page);
    width: 100%;
    max-width: var(--grid-max);
    padding-top: var(--pad-page);
    /* Matches the row gap the title used to have above the first row of games,
       now that they're in separate containers and no gap spans the two. */
    padding-bottom: var(--gap-page);
  }

  /* Full width of the header, so the button lines up with the right edge of the
     card grid below it. In the column rather than fixed to the corner: fixed
     positioning would overlap the title once the viewport is narrow enough for
     the two to meet. */
  .topbar {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    width: 100%;
  }

  .online {
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  .online:hover {
    background: var(--btn-hover);
  }

  .online:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  /*
   * The only thing that scrolls. `min-height: 0` is what lets it: a flex item
   * defaults to `min-height: auto`, which refuses to shrink below its content,
   * so without this the games would push the header off the top of the page
   * instead of scrolling under it.
   */
  .scroller {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    overflow-y: auto;
  }

  /*
   * Centred with auto margins rather than `justify-content: center`.
   *
   * With `center`, content taller than the scroll container overflows off its
   * *top*, where scrolling cannot reach it -- on a short screen that clipped
   * the first row of games away entirely. `justify-content: safe center` is the
   * textbook fix, but Vite's CSS minifier drops the `safe` keyword and silently
   * reintroduces the bug. Auto margins behave the same way and survive
   * minification: they centre when there's room and collapse to 0 when there
   * isn't.
   */
  .content {
    display: flex;
    flex-direction: column;
    align-items: center;
    row-gap: var(--gap-page);
    width: 100%;
    max-width: var(--grid-max);
    margin-block: auto;
    padding-bottom: var(--pad-page);
  }

  .search {
    width: 100%;
    max-width: calc(2 * var(--card-width) + var(--gap-grid));
  }

  .search input {
    width: 100%;
    padding: 10px 14px;
    border: 2px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    /* 16px at least: iOS zooms the page into any smaller input on focus. */
    font-size: max(1rem, var(--fs-note));
  }

  .search input::placeholder {
    color: var(--text-muted);
  }

  .search input:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .section {
    display: flex;
    flex-direction: column;
    align-items: center;
    row-gap: 16px;
    width: 100%;
  }

  h2 {
    margin: 0;
    width: 100%;
    max-width: calc(2 * var(--card-width) + var(--gap-grid));
    padding-bottom: 4px;
    border-bottom: 2px solid var(--border);
    font-size: var(--fs-button);
    font-weight: 600;
    color: var(--text);
  }

  .empty {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-button);
    text-align: center;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* While searching, results start at the top. Centred, they would jump up and
     down with every keystroke as the list grows and shrinks under the
     player's eyes. */
  .content.searching {
    margin-block: 0 auto;
  }

  h1 {
    margin: 0;
    font-size: var(--fs-title);
    font-weight: 600;
    text-align: center;
  }

  /* Two per row, as an explicit grid rather than a wrapping flex row. The cards
     are clamped to a minimum width, so a wrapping row would fit three or four
     per line on a wide window instead of the intended two. */
  .grid {
    display: grid;
    /* Explicit column widths rather than `auto`: a card sized as a percentage
       of an `auto` column is circular, and collapses the card to its text. */
    grid-template-columns: repeat(2, var(--card-width));
    justify-content: center;
    row-gap: 32px;
    column-gap: var(--gap-grid);
    width: 100%;
    max-width: var(--grid-max);
  }

  /* Two 220px cards plus the gap don't fit a phone, so drop to one column
     before they start overflowing. The Bevy build never had to handle this. */
  @media (max-width: 520px) {
    .grid {
      grid-template-columns: minmax(0, var(--card-width));
    }
  }

  .quit {
    flex: none;
    width: 200px;
    max-width: 100%;
    margin-top: var(--gap-grid);
    padding: var(--pad-btn);
    border: none;
    font-size: var(--fs-button);
    background: var(--quit);
    color: var(--quit-text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .quit:hover {
    background: var(--quit-hover);
  }

  .quit:active {
    background: var(--quit-active);
  }

  @media (prefers-reduced-motion: reduce) {
    .quit {
      transition: none;
    }
  }
</style>
