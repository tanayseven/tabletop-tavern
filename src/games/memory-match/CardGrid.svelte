<!--
  The grid of cards, shared by the local and online screens. It draws what
  it's given: a card's symbol only when `glyph` is set, so a screen that
  doesn't know a face-down card's symbol can't show it.
-->
<script lang="ts" module>
  export interface GridCard {
    /** The symbol, or `null` for a card showing its back. */
    glyph: string | null
    label: string
    up: boolean
    claimed: boolean
    /** Whose colour a claimed card takes, if any. */
    seat: 0 | 1 | null
    badge: string | null
    disabled: boolean
  }
</script>

<script lang="ts">
  let {
    size,
    cards,
    onpick,
    onboard,
  }: {
    size: number
    cards: readonly GridCard[]
    onpick: (index: number) => void
    /** A click on the board between the cards. */
    onboard: () => void
  } = $props()

  function onBoard(event: MouseEvent) {
    if (event.target === event.currentTarget) onboard()
  }
</script>

<!-- The gaps and frame between cards also end a mismatch pause, so "a
     tap on the board" works anywhere on it. Keyboard players already
     have every card as a button, so the board itself needs no key
     handler. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  role="group"
  aria-label="Memory Match board"
  style:--n={size}
  onclick={onBoard}
>
  {#each cards as card, index (index)}
    <!-- Never `disabled`: a disabled card would drop out of the Tab order
         as the game goes on, and a click on any card has to be able to
         cut a mismatch pause short. -->
    <button
      class="card"
      class:down={card.glyph === null}
      class:up={card.up}
      class:claimed={card.claimed}
      class:seat0={card.seat === 0}
      class:seat1={card.seat === 1}
      aria-label={card.label}
      aria-disabled={card.disabled}
      onclick={() => onpick(index)}
    >
      {#if card.glyph !== null}
        <span class="face" aria-hidden="true">{card.glyph}</span>
      {:else}
        <span class="back" aria-hidden="true">✦</span>
      {/if}
      {#if card.badge !== null}
        <span class="badge" aria-hidden="true">{card.badge}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .board {
    /* The one sizing rule every board in the app shares. */
    --board: min(90vw, 55vh, 420px);
    --card: calc(var(--board) / var(--n));
    display: grid;
    /* Both axes explicit, so a card's content can never resize a track. */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    grid-template-rows: repeat(var(--n), minmax(0, 1fr));
    gap: 6px;
    padding: 6px;
    background: var(--game-grid);
    width: var(--board);
    aspect-ratio: 1;
  }

  .card {
    position: relative;
    /* Items won't shrink below their content by default, and a large glyph
       would otherwise un-square the grid. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--card) * 0.45);
    line-height: 1;
    cursor: pointer;
    overflow: hidden;
    transition: background-color 120ms ease;
  }

  .card[aria-disabled='true'] {
    cursor: default;
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* The card back: a solid tone with a small ornament and an inner frame, and
     no symbol -- told apart from a face by its content, not only its colour.
     The mix moves towards the grid colour, so it reads as "the other side" in
     both palettes. */
  .card.down {
    background: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    color: var(--game-bg);
    box-shadow: inset 0 0 0 3px
      color-mix(in srgb, var(--game-grid) 80%, var(--game-bg));
  }

  .back {
    font-size: 0.6em;
  }

  /* Face up this turn: the symbol, inside a highlighted ring. */
  .card.up {
    box-shadow: inset 0 0 0 4px var(--game-win-highlight);
  }

  /* Claimed: the symbol, quieter, with the claimer's name in a corner. */
  .card.claimed .face {
    color: color-mix(in srgb, var(--game-text) 70%, var(--game-bg));
  }

  .card.seat0 .face,
  .card.seat0 .badge {
    color: var(--game-x);
  }

  .card.seat1 .face,
  .card.seat1 .badge {
    color: var(--game-o);
  }

  /* Overlaid, so it never takes part in sizing the card or its track. */
  .badge {
    position: absolute;
    right: 3px;
    bottom: 2px;
    font-size: max(10px, calc(var(--card) * 0.18));
    font-weight: 600;
    line-height: 1;
    color: var(--text-muted);
  }

  @media (hover: hover) and (pointer: fine) {
    .card.down:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
