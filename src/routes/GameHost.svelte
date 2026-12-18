<script lang="ts">
  import type { Component } from 'svelte'
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import { findGame, WIP_NOTE } from '../lib/games'
  import { router } from '../lib/router.svelte'

  let { id }: { id: string } = $props()

  const game = $derived(findGame(id))

  // Resolves to the game's component, or rejects so the `:catch` block can
  // report a genuinely broken chunk rather than silently showing nothing.
  const loading = $derived.by(async (): Promise<Component | null> => {
    if (!game?.load) return null
    const module = await game.load()
    return module.default
  })

  function back() {
    router.navigate('/menu')
  }
</script>

<div class="host">
  <header>
    <button class="back" onclick={back}
      >← <span class="wide-only">Menu</span></button
    >
    <h1>{game?.title ?? 'Unknown game'}</h1>
    <!-- Online play starts from the game, not only from the menu, so choosing
         between playing here and playing with others is one tap either way.
         It ends any round in progress, as the Menu button does. -->
    {#if game?.online}
      <button
        class="online"
        onclick={() => router.navigate(`/online?game=${game.id}`)}
        ><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path
            d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"
          />
        </svg><span class="wide-only">Play online</span></button
      >
    {/if}
    <!-- Also here, not just on the menu: the glare of the wrong palette is most
         likely to be noticed mid-game, and backing out to change it would end
         the round. -->
    <ThemeToggle />
  </header>

  <div class="stage">
    {#if !game}
      <p class="message">There's no game called “{id}”.</p>
    {:else if game.status === 'wip'}
      <p class="message">{WIP_NOTE}.</p>
    {:else}
      {#await loading}
        <p class="message">Loading…</p>
      {:then Game}
        {#if Game}
          <Game />
        {/if}
      {:catch}
        <p class="message">This game failed to load. Try again?</p>
      {/await}
    {/if}
  </div>
</div>

<style>
  .host {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-page);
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
    /* The auto right margin is what pushes the theme toggle to the far end of
       the header. */
    margin: 0 auto 0 0;
    /* A little smaller in a narrow window, never below 1.125rem. */
    font-size: clamp(1.125rem, 5vw, 1.5rem);
    font-weight: 600;
    /* One line, always. The title gives way before the toggle does, and it is
       truncated rather than wrapped: a wrapped title grew the header by a
       line, and with a wider system font (Linux's DejaVu Sans) that line was
       the difference between a game fitting the 400x600 window and not. */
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
    cursor: pointer;
  }

  .back:hover {
    background: var(--btn-hover);
  }

  .online {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  .online svg {
    width: 1.15em;
    height: 1.15em;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .online:hover {
    background: var(--btn-hover);
  }

  .online:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .stage {
    flex: 1;
    display: flex;
    padding: var(--pad-page);
    overflow: auto;
  }

  /* Auto margins rather than `justify-content: center`, for the same reason as
     the menu: a board bigger than the stage must overflow where it can still be
     scrolled to. */
  .stage > :global(*) {
    margin: auto;
  }

  .message {
    margin: 0;
    font-size: var(--fs-button);
    color: var(--text-muted);
  }
</style>
