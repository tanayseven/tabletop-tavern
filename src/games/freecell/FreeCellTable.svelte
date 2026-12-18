<!--
  The FreeCell table: free cells, foundations and the eight columns. It only
  draws a Table and reports clicks, so the local game (FreeCell.svelte) and the
  online screen (Online.svelte) share it and each decides what a click does.
-->
<script lang="ts">
  import {
    cardId,
    isRed,
    longName,
    RANK_LABELS,
    RANK_NAMES,
    SUIT_NAMES,
    SUIT_SYMBOLS,
    SUITS,
    type Card,
    type Suit,
  } from './cards'
  import { isSelected, type Table } from './table'

  let {
    table,
    locked = false,
    chrome,
    oncell,
    onfoundation,
    oncolumn,
  }: {
    table: Table
    /** Every card refuses clicks, e.g. once an online board is finished. */
    locked?: boolean
    /** Overrides the height kept free for everything around the table. */
    chrome?: string
    oncell: (cell: number, event: Event) => void
    onfoundation: (suit: Suit, event: Event) => void
    oncolumn: (column: number, index: number | null, event: Event) => void
  } = $props()

  /** The places in the top row: free cells on the left, foundations right. */
  const CELL_TRACKS = [0, 1, 2, 3]

  const game = $derived(table.game)

  function cardLabel(card: Card, where: string, selected: boolean): string {
    return `${longName(card)}, ${where}${selected ? ', selected' : ''}`
  }

  function foundationLabel(rank: number, suit: number): string {
    const name = `${SUIT_NAMES[suit]} foundation`
    return rank === 0
      ? `${name}, empty`
      : `${name}, up to the ${RANK_NAMES[rank - 1]}`
  }
</script>

{#snippet face(card: Card)}
  <span class="index" aria-hidden="true"
    >{RANK_LABELS[card.rank - 1]}{SUIT_SYMBOLS[card.suit]}</span
  >
  <span class="pip" aria-hidden="true">{SUIT_SYMBOLS[card.suit]}</span>
{/snippet}

<div
  class="table"
  role="group"
  aria-label="FreeCell table"
  style:--chrome={chrome}
>
  <div class="top-row">
    <!-- Four tracks for free cells whatever the count, so the foundations
         never shift; unused ones stay blank. -->
    {#each CELL_TRACKS as cell (cell)}
      <div class="pile">
        {#if cell < game.cells.length}
          {@const card = game.cells[cell]}
          {#if card}
            {@const selected = isSelected(table, { kind: 'cell', cell })}
            <button
              disabled={locked}
              class="card"
              class:red={isRed(card)}
              class:selected
              aria-label={cardLabel(card, `free cell ${cell + 1}`, selected)}
              onclick={(event) => oncell(cell, event)}
              >{@render face(card)}</button
            >
          {:else}
            <button
              disabled={locked}
              class="card slot"
              aria-label="Free cell {cell + 1}, empty"
              onclick={(event) => oncell(cell, event)}
            ></button>
          {/if}
        {/if}
      </div>
    {/each}

    {#each SUITS as suit (suit)}
      {@const rank = game.foundations[suit]}
      <div class="pile">
        {#if rank > 0}
          <button
            disabled={locked}
            class="card"
            class:red={suit === 1 || suit === 2}
            aria-label={foundationLabel(rank, suit)}
            onclick={(event) => onfoundation(suit, event)}
            >{@render face({ rank, suit })}</button
          >
        {:else}
          <button
            disabled={locked}
            class="card slot"
            class:red={suit === 1 || suit === 2}
            aria-label={foundationLabel(0, suit)}
            onclick={(event) => onfoundation(suit, event)}
            >{SUIT_SYMBOLS[suit]}</button
          >
        {/if}
      </div>
    {/each}
  </div>

  <div class="tableau">
    {#each game.columns as column, c (c)}
      <div
        class="column"
        role="group"
        aria-label="Column {c + 1}, {column.length} cards"
        style:--count={column.length}
      >
        {#if column.length === 0}
          <button
            disabled={locked}
            class="card slot"
            aria-label="Column {c + 1}, empty"
            onclick={(event) => oncolumn(c, null, event)}
          ></button>
        {:else}
          {#each column as card, i (cardId(card))}
            {@const selected = isSelected(table, {
              kind: 'column',
              column: c,
              index: i,
            })}
            {@const foot = i === column.length - 1}
            <button
              disabled={locked}
              class="card"
              class:red={isRed(card)}
              class:selected
              style:--above={i}
              aria-label={cardLabel(
                card,
                `column ${c + 1}${foot ? ', at the foot' : ''}`,
                selected,
              )}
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
   * Not the shared min(90vw, 55vh, 420px) square: eight columns of cards are
   * a table, not a board. The table takes the width available, up to the
   * point where cards stop growing at about 75px -- about 64px in the 600px
   * window and 39px at the 400px minimum.
   *
   * `--chrome` is everything above and below the tableau that isn't a card:
   * the host header, stage padding, status line, both toolbar rows, the gaps,
   * top-row margin, table padding and the reserved endgame row. The tableau
   * gets what's left of the viewport, and a column that would run past it
   * squeezes its fan rather than making the screen scroll.
   */
  .table {
    --gap: 4px;
    --card-w: calc((100cqw - 7 * var(--gap)) / 8);
    --card-h: calc(var(--card-w) * 1.4);
    /* A covered card shows a strip about a third of a card's width. */
    --fan-full: calc(var(--card-w) * 0.36);
    --chrome: 308px;
    /* The longest possible column: seven dealt cards under Queen to Ace. */
    --longest: calc(var(--card-h) + 18 * var(--fan-full));
    --tableau-h: min(
      var(--longest),
      max(calc(var(--card-h) * 2), calc(100dvh - var(--chrome) - var(--card-h)))
    );
    width: min(100%, calc(8 * 75px + 7 * 4px + 16px));
    container-type: inline-size;
    padding: 8px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Both axes fixed on both grids: the eight tracks stay equal and never
     resize as cards arrive, and the tableau's height is reserved up front so
     the endgame row below it never moves. */
  .top-row,
  .tableau {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: var(--gap);
  }

  .top-row {
    grid-template-rows: var(--card-h);
    margin-bottom: 6px;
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

  /* Each column's fan: the full strip, unless that would run past the
     tableau's height, in which case the strips shrink to fit. Short columns
     are never squeezed. */
  .column {
    --fan: min(
      var(--fan-full),
      calc((var(--tableau-h) - var(--card-h)) / max(1, var(--count) - 1))
    );
  }

  .card {
    position: absolute;
    left: 0;
    top: calc(var(--above, 0) * var(--fan, 0px));
    width: var(--card-w);
    height: var(--card-h);
    padding: 0;
    border: 1px solid var(--game-grid);
    border-radius: calc(var(--card-w) * 0.08);
    background: var(--bg-page);
    color: var(--game-text);
    font: inherit;
    font-size: calc(var(--card-w) * 0.24);
    line-height: 1;
    cursor: pointer;
    /* A double-tap is "send it up", so it must not zoom the page (which
       `manipulation` turns off) or select the card's text on the way. */
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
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

  /* Below about 55px a card is too small for the middle symbol, so it is
     dropped and the corner index grows to fill the card's top -- all a fanned
     card shows anyway. */
  @container (max-width: 470px) {
    .card .pip {
      display: none;
    }

    .card .index {
      left: 4%;
      font-size: calc(var(--card-w) * 0.32);
      letter-spacing: -0.04em;
    }
  }

  /* The selected run shifts sideways as well as taking a ring, so what was
     picked is plain even where only a thin strip of each card shows. */
  .card.selected {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -2px;
    transform: translateX(calc(var(--card-w) * 0.1));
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
</style>
