<!--
  Your hand: two fixed rows of seven cards, so it keeps its size as cards are
  played. Shared by the local and online screens; the parent sets
  --table-size, --hand-gap, --hand-card-w and --hand-card-h.
-->
<script lang="ts">
  import { isRed, rankLabel, SUIT_SYMBOLS, suitOf, type Card } from './cards'

  let {
    cards,
    chosen,
    unplayable,
    fresh,
    disabled,
    pressable,
    label,
    onclick,
    element = $bindable(null),
  }: {
    cards: readonly Card[]
    /** Picked to pass. */
    chosen: (card: Card) => boolean
    /** Your turn, but this card may not be played. */
    unplayable: (card: Card) => boolean
    /** Passed to you this hand. */
    fresh: (card: Card) => boolean
    disabled: (card: Card) => boolean
    /** Cards toggle (choosing a pass) rather than play. */
    pressable: boolean
    label: (card: Card) => string
    onclick: (card: Card) => void
    element?: HTMLElement | null
  } = $props()
</script>

<div
  class="hand"
  role="group"
  aria-label="Your hand"
  tabindex="-1"
  bind:this={element}
>
  {#each cards as card (card)}
    {@const isChosen = chosen(card)}
    <button
      class="card"
      class:red={isRed(card)}
      class:chosen={isChosen}
      class:unplayable={unplayable(card)}
      class:fresh={fresh(card)}
      disabled={disabled(card)}
      aria-pressed={pressable ? isChosen : undefined}
      aria-label={label(card)}
      onclick={() => onclick(card)}
    >
      <span class="rank">{rankLabel(card)}</span>
      <span class="suit">{SUIT_SYMBOLS[suitOf(card)]}</span>
      {#if isChosen}<span class="lift" aria-hidden="true">▲</span>{/if}
    </button>
  {/each}
</div>

<style>
  /* Two fixed rows of seven, so the hand keeps its size as cards are played. */
  .hand {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(2, var(--hand-card-h));
    gap: var(--hand-gap);
    width: var(--table-size);
  }

  .hand:focus-visible {
    outline: 2px dashed var(--focus-ring);
    outline-offset: 4px;
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px solid var(--game-grid);
    border-radius: 4px;
    background: var(--game-bg);
    color: var(--game-text);
    line-height: 1;
    font-weight: 700;
    font-size: calc(var(--hand-card-w) * 0.36);
    cursor: pointer;
    transition:
      transform 120ms ease,
      background-color 120ms ease;
  }

  .card.red {
    color: var(--game-x);
  }

  .card:disabled {
    cursor: default;
  }

  /* Chosen to pass: lifted, ringed and marked, never colour alone. */
  .card.chosen {
    transform: translateY(-8%);
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -1px;
  }

  .lift {
    position: absolute;
    top: 1px;
    right: 2px;
    font-size: 0.5em;
    color: var(--game-win-highlight);
  }

  /* Not playable now: a dashed edge as well as a duller face. The face is a
     colour mix rather than an opacity fade, which would blend into the felt
     differently in each palette. */
  .card.unplayable {
    border-style: dashed;
    background: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    color: color-mix(in srgb, var(--game-text) 55%, var(--game-bg));
  }

  .card.unplayable.red {
    color: color-mix(in srgb, var(--game-x) 55%, var(--game-bg));
  }

  /* The cards just passed to you, until the first trick is collected. */
  .card.fresh {
    box-shadow: inset 0 -3px 0 var(--game-o);
  }

  @media (hover: hover) and (pointer: fine) {
    .card:hover:not(:disabled):not(.unplayable) {
      background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
