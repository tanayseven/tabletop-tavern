<!--
  The Klondike table: stock, waste, foundations and the seven columns. It only
  draws a Table and reports clicks, so the local game (Solitaire.svelte) and
  the online screen (Online.svelte) share it and each decides what a click
  does. Face-down cards may arrive with their faces hidden (rank 0) from the
  online host, so they are keyed by position rather than by identity.
-->
<script lang="ts">
  import {
    cardId,
    isRed,
    longName,
    RANK_LABELS,
    SUIT_NAMES,
    SUIT_SYMBOLS,
    SUITS,
    type Card,
    type Suit,
  } from './cards'
  import type { Game } from './game'
  import { isSelected, type Table } from './table'

  let {
    table,
    locked = false,
    chrome,
    onstock,
    onwaste,
    onfoundation,
    oncolumn,
  }: {
    table: Table
    /** Every card refuses clicks, e.g. once an online board is finished. */
    locked?: boolean
    /** Overrides the height kept free for everything around the table. */
    chrome?: string
    onstock: (event: Event) => void
    onwaste: (event: Event) => void
    onfoundation: (suit: Suit, event: Event) => void
    oncolumn: (column: number, index: number | null, event: Event) => void
  } = $props()

  const game = $derived(table.game)

  /** A real card's identity, or its place for a hidden face-down one. */
  function key(card: Card, index: number): string {
    return card.rank === 0 ? `down-${index}` : cardId(card)
  }

  /** Face-up cards say what they are; face-down cards say only that. */
  function cardLabel(card: Card, selected: boolean): string {
    const name = card.faceUp ? `${longName(card)}, face up` : 'Face-down card'
    return selected ? `${name}, selected` : name
  }

  /** How many face-down and face-up cards sit above position `index`. */
  function fanOffsets(column: readonly Card[], index: number) {
    const down = column.filter((card) => !card.faceUp).length
    return { down: Math.min(index, down), up: Math.max(0, index - down) }
  }

  function countDown(column: readonly Card[]): number {
    return column.filter((card) => !card.faceUp).length
  }

  function stockLabel(g: Game): string {
    if (g.stock.length > 0) {
      const cards = g.stock.length === 1 ? 'card' : 'cards'
      const draw = g.draw === 3 ? 'three' : 'one'
      return `Stock, ${g.stock.length} ${cards}. Draw ${draw}`
    }
    return g.waste.length > 0
      ? 'Stock empty. Turn the waste back over'
      : 'Stock and waste empty'
  }
</script>

{#snippet face(card: Card)}
  {#if card.faceUp}
    <span class="index" aria-hidden="true"
      >{RANK_LABELS[card.rank - 1]}{SUIT_SYMBOLS[card.suit]}</span
    >
    <span class="pip" aria-hidden="true">{SUIT_SYMBOLS[card.suit]}</span>
  {/if}
{/snippet}

<div
  class="table"
  role="group"
  aria-label="Solitaire table"
  style:--chrome={chrome}
>
  <div class="top-row">
    <div class="pile">
      {#if game.stock.length > 0}
        <button
          disabled={locked}
          class="card down"
          aria-label={stockLabel(game)}
          onclick={(event) => onstock(event)}
        ></button>
      {:else}
        <button
          class="card slot"
          aria-label={stockLabel(game)}
          disabled={locked || game.waste.length === 0}
          onclick={(event) => onstock(event)}>↺</button
        >
      {/if}
    </div>

    <div class="pile">
      {#if game.waste.length === 0}
        <div class="card slot" role="img" aria-label="Waste, empty"></div>
      {:else}
        {@const shown = game.waste.slice(game.draw === 3 ? -3 : -1)}
        {#each shown as card, i (cardId(card))}
          {#if i === shown.length - 1}
            {@const selected = isSelected(table, { kind: 'waste' })}
            <button
              disabled={locked}
              class="card"
              class:red={isRed(card)}
              class:selected
              style:--spread={i}
              aria-label="Waste, {cardLabel(card, selected)}"
              onclick={(event) => onwaste(event)}>{@render face(card)}</button
            >
          {:else}
            <!-- Only the top card of the waste can be played, so the ones
                 fanned beneath it are pictures, not buttons. -->
            <div
              class="card buried"
              class:red={isRed(card)}
              style:--spread={i}
              role="img"
              aria-label={cardLabel(card, false)}
            >
              {@render face(card)}
            </div>
          {/if}
        {/each}
      {/if}
    </div>

    <!-- The third track is left empty, as on a real table; Draw Three's
         fanned waste spreads into it. -->
    <div class="pile spacer"></div>

    {#each SUITS as suit (suit)}
      {@const pile = game.foundations[suit]}
      {@const top = pile[pile.length - 1]}
      <div class="pile">
        {#if top}
          {@const selected = isSelected(table, {
            kind: 'foundation',
            suit,
          })}
          <button
            disabled={locked}
            class="card"
            class:red={isRed(top)}
            class:selected
            aria-label="{SUIT_NAMES[suit]} foundation, {cardLabel(
              top,
              selected,
            )}"
            onclick={(event) => onfoundation(suit, event)}
            >{@render face(top)}</button
          >
        {:else}
          <button
            disabled={locked}
            class="card slot"
            class:red={suit === 1 || suit === 2}
            aria-label="{SUIT_NAMES[suit]} foundation, empty"
            onclick={(event) => onfoundation(suit, event)}
            >{SUIT_SYMBOLS[suit]}</button
          >
        {/if}
      </div>
    {/each}
  </div>

  <div class="tableau">
    {#each game.tableau as column, c (c)}
      <div
        class="column"
        role="group"
        aria-label="Column {c + 1}"
        style:--downs={countDown(column)}
        style:--ups={column.length - countDown(column)}
      >
        {#if column.length === 0}
          <button
            disabled={locked}
            class="card slot"
            aria-label="Column {c + 1}, empty"
            onclick={(event) => oncolumn(c, null, event)}>K</button
          >
        {:else}
          {#each column as card, i (key(card, i))}
            {@const offset = fanOffsets(column, i)}
            {@const selected =
              card.faceUp &&
              isSelected(table, { kind: 'tableau', column: c, index: i })}
            <button
              disabled={locked}
              class="card"
              class:down={!card.faceUp}
              class:red={isRed(card)}
              class:selected
              style:--above-down={offset.down}
              style:--above-up={offset.up}
              aria-label={cardLabel(card, selected)}
              onclick={(event) => oncolumn(c, i, event)}
              >{@render face(card)}</button
            >
          {/each}
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  /*
   * Not the shared min(90vw, 55vh, 420px) square: seven columns of cards are a
   * table, not a board, and at 420px across a card would be about 56px wide
   * even in the 600px window. The table takes the width available instead, up
   * to the point where cards stop growing at about 90px.
   *
   * `--chrome` is everything above and below the tableau that isn't a card:
   * the host header, stage padding, status line, toolbar, top-row margin,
   * table padding and the reserved endgame row. The tableau gets what's left
   * of the viewport, and a column that would run past it squeezes its fan
   * rather than making the screen scroll.
   */
  .table {
    --gap: 6px;
    --card-w: calc((100cqw - 6 * var(--gap)) / 7);
    --card-h: calc(var(--card-w) * 1.4);
    --fan-down: calc(var(--card-w) * 0.12);
    --fan-up: calc(var(--card-w) * 0.3);
    --chrome: 304px;
    /* The longest possible column: six face-down cards under King-to-Ace. */
    --longest: calc(var(--card-h) + 6 * var(--fan-down) + 12 * var(--fan-up));
    --tableau-h: min(
      var(--longest),
      max(calc(var(--card-h) * 2), calc(100dvh - var(--chrome) - var(--card-h)))
    );
    width: min(100%, calc(7 * 90px + 6 * 6px + 16px));
    container-type: inline-size;
    padding: 8px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Both axes fixed on both grids: the seven tracks stay equal and never
     resize as cards arrive, and the tableau's height is reserved up front so
     the endgame row below it never moves. */
  .top-row,
  .tableau {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--gap);
  }

  .top-row {
    grid-template-rows: var(--card-h);
    margin-bottom: 10px;
  }

  .tableau {
    grid-template-rows: var(--tableau-h);
  }

  /* Grid items opt out of min-size: auto, so a card's content can never blow
     out a track. Cards are absolutely positioned and take no part in sizing. */
  .pile,
  .column {
    position: relative;
    min-width: 0;
    min-height: 0;
  }

  /* Each column's fan: face-up strips shrink to fit `--tableau-h` if the full
     strip would run past it, but never below a face-down strip. */
  .column {
    --fan: max(
      var(--fan-down),
      min(
        var(--fan-up),
        calc(
          (var(--tableau-h) - var(--card-h) - var(--downs) * var(--fan-down)) /
            max(1, var(--ups) - 1)
        )
      )
    );
  }

  .card {
    position: absolute;
    /* Only the waste sets --spread: Draw Three fans its last three cards into
       the empty track beside it. */
    left: calc(var(--spread, 0) * var(--card-w) * 0.24);
    top: calc(
      var(--above-down, 0) * var(--fan-down) + var(--above-up, 0) * var(--fan)
    );
    width: var(--card-w);
    height: var(--card-h);
    padding: 0;
    border: 1px solid var(--game-grid);
    border-radius: calc(var(--card-w) * 0.08);
    background: var(--bg-page);
    color: var(--game-text);
    font: inherit;
    font-size: calc(var(--card-w) * 0.21);
    line-height: 1;
    cursor: pointer;
    /* A double-tap is "send it up", so it must not zoom the page (which
       `manipulation` turns off) or select the card's text on the way. */
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .pile .card {
    top: 0;
  }

  /* Red suits use the X mark's colour and black suits the ink; each suit also
     has its own symbol, so a card never relies on colour alone. */
  .card.red {
    color: var(--game-x);
  }

  .card .index {
    position: absolute;
    top: 5%;
    left: 7%;
    font-weight: 700;
    white-space: nowrap;
  }

  .card .pip {
    position: absolute;
    inset: 22% 0 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--card-w) * 0.5);
  }

  /* At the 400px minimum a card is about 50px wide: too small for the middle
     symbol, so only the corner index shows -- all a fanned card shows anyway. */
  @container (max-width: 420px) {
    .card .pip {
      display: none;
    }
  }

  .card.down {
    background: repeating-linear-gradient(
      45deg,
      var(--game-x) 0 4px,
      color-mix(in srgb, var(--game-x) 55%, var(--game-bg)) 4px 8px
    );
  }

  .card.buried {
    cursor: default;
  }

  /* The selected run shifts sideways as well as taking a ring, so what was
     picked is plain even where only a thin strip of each card shows. */
  .card.selected {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -2px;
    transform: translateX(calc(var(--card-w) * 0.08));
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
    z-index: 1;
  }

  .card.slot {
    display: grid;
    place-items: center;
    border: 2px dashed color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
    color: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    font-size: calc(var(--card-w) * 0.4);
  }

  .card.slot.red {
    color: color-mix(in srgb, var(--game-x) 60%, var(--game-bg));
  }

  .card.slot:disabled {
    cursor: default;
  }

  .card:disabled {
    cursor: default;
  }
</style>
