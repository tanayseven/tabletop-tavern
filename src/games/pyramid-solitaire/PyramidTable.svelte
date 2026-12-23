<!--
  The Pyramid Solitaire table: the pyramid, the stock, the waste and the info
  beside them. It only draws a game and reports clicks, so the local game
  (PyramidSolitaire.svelte) and the online screen (Online.svelte) share it and
  each decides what a click does. An online stock arrives with its faces
  hidden; only its size is ever drawn.
-->
<script lang="ts">
  import {
    isRed,
    longName,
    RANK_LABELS,
    SUIT_SYMBOLS,
    type Card,
  } from './cards'
  import {
    columnOf,
    isAvailable,
    pyramidLeft,
    rowOf,
    stockTurn,
    type Game,
    type Ref,
  } from './game'
  import { passText } from './table'

  let {
    game,
    selected,
    locked = false,
    info = true,
    pyramidEl = $bindable(),
    stockEl = $bindable(),
    oncard,
    onstock,
  }: {
    game: Game
    selected: Ref | null
    /** Every card refuses clicks, e.g. once an online board is finished. */
    locked?: boolean
    /** Draw the deal, pass and cards left beside the piles. */
    info?: boolean
    pyramidEl?: HTMLElement
    stockEl?: HTMLButtonElement
    oncard: (ref: Ref, event: Event) => void
    onstock: (event: Event) => void
  } = $props()

  function cardState(g: Game, ref: Ref): string {
    if (selected === ref) return 'selected'
    return isAvailable(g, ref) ? 'available' : 'covered'
  }

  function cardLabel(g: Game, position: number, card: Card): string {
    return (
      `${longName(card)}, row ${rowOf(position) + 1} card ` +
      `${columnOf(position) + 1}, ${cardState(g, position)}`
    )
  }

  function stockLabel(g: Game): string {
    switch (stockTurn(g)) {
      case 'turned': {
        const cards = g.stock.length === 1 ? 'card' : 'cards'
        return `Stock, ${g.stock.length} ${cards}. Turn the top card`
      }
      case 'recycled':
        return 'Stock empty. Turn the waste back over'
      case 'no-passes':
        return 'Stock empty. No passes left'
      case 'empty':
        return 'Stock and waste empty'
    }
  }

  function wasteLabel(g: Game, top: Card): string {
    const cards = g.waste.length === 1 ? 'card' : 'cards'
    return `Waste: ${longName(top)}, ${cardState(g, 'waste')}. ${g.waste.length} ${cards} in the waste`
  }

  /** Half-card tracks: each row starts half a card further left. */
  function gridColumn(position: number): string {
    return `${6 - rowOf(position) + 2 * columnOf(position) + 1} / span 2`
  }

  /** The empty stock's mark: turn back over, or nothing left to turn. */
  function stockMark(g: Game): string {
    return stockTurn(g) === 'recycled' ? '↻' : '✕'
  }
</script>

{#snippet face(card: Card, isSelected: boolean)}
  <span class="index" aria-hidden="true"
    >{RANK_LABELS[card.rank - 1]}{SUIT_SYMBOLS[card.suit]}</span
  >
  <span class="pip" aria-hidden="true">{SUIT_SYMBOLS[card.suit]}</span>
  {#if isSelected}
    <span class="tick" aria-hidden="true">✓</span>
  {/if}
{/snippet}

<div class="table" role="group" aria-label="Pyramid Solitaire table">
  <div class="pyramid" bind:this={pyramidEl}>
    {#each game.pyramid as card, position (position)}
      {#if card}
        {@const available = isAvailable(game, position)}
        {@const isSelected = selected === position}
        <!-- Covered cards stay buttons (aria-disabled, not disabled) so a
             click on one can say why it was refused. Each card spans two
             half-card tracks each way, so it overlaps the two below it. -->
        <button
          class="card"
          class:red={isRed(card)}
          class:available
          class:covered={!available}
          class:selected={isSelected}
          style:grid-column={gridColumn(position)}
          style:grid-row="{rowOf(position) + 1} / span 2"
          data-position={position}
          disabled={locked}
          aria-disabled={!available}
          aria-label={cardLabel(game, position, card)}
          onclick={(event) => oncard(position, event)}
          >{@render face(card, isSelected)}</button
        >
      {/if}
    {/each}
  </div>

  <div class="piles">
    {#if game.stock.length > 0}
      <button
        class="card down"
        bind:this={stockEl}
        disabled={locked}
        aria-label={stockLabel(game)}
        onclick={(event) => onstock(event)}
        ><span class="count" aria-hidden="true">{game.stock.length}</span
        ></button
      >
    {:else}
      <button
        class="card slot"
        bind:this={stockEl}
        disabled={locked}
        aria-label={stockLabel(game)}
        onclick={(event) => onstock(event)}
        ><span aria-hidden="true">{stockMark(game)}</span></button
      >
    {/if}

    {#if game.waste.length > 0}
      {@const top = game.waste[game.waste.length - 1]}
      {@const isSelected = selected === 'waste'}
      <button
        class="card available"
        class:red={isRed(top)}
        class:selected={isSelected}
        disabled={locked}
        aria-label={wasteLabel(game, top)}
        onclick={(event) => oncard('waste', event)}
        >{@render face(top, isSelected)}</button
      >
    {:else}
      <div class="card slot" role="img" aria-label="Waste, empty"></div>
    {/if}

    {#if info}
      <p class="info">
        <span
          >Deal {game.dealNumber === null ? '—' : `#${game.dealNumber}`}</span
        >
        <span>{passText(game)}</span>
        <span>Pyramid: {pyramidLeft(game)} left</span>
      </p>
    {/if}
  </div>
</div>

<style>
  /*
   * The shared board rule, min(90vw, 55vh, 420px), as the design doc asks.
   * The bottom row is seven cards side by side, so a card is a seventh of the
   * width; rows overlap by half a card, so seven rows are four cards tall.
   * With 5:7 cards that is about four-fifths of the width, and the stock and
   * waste row below takes the rest.
   */
  .table {
    --board-size: min(90vw, 55vh, 420px);
    --pad: 6px;
    --card-w: calc((var(--board-size) - 2 * var(--pad)) / 7);
    --card-h: calc(var(--card-w) * 1.4);
    width: var(--board-size);
    box-sizing: border-box;
    padding: var(--pad);
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Fixed, equal tracks in both directions: fourteen half-card columns and
     eight half-card rows. Removing a card leaves a gap; nothing else moves
     or resizes. */
  .pyramid {
    display: grid;
    grid-template-columns: repeat(14, minmax(0, 1fr));
    grid-template-rows: repeat(8, calc(var(--card-h) / 2));
  }

  .piles {
    display: grid;
    grid-template-columns: var(--card-w) var(--card-w) minmax(0, 1fr);
    grid-template-rows: var(--card-h);
    gap: 0;
  }

  .card {
    position: relative;
    /* Grid items opt out of min-size: auto, so a card's content can never
       blow out a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px solid var(--game-grid);
    border-radius: calc(var(--card-w) * 0.08);
    background: var(--game-bg);
    color: var(--game-text);
    font: inherit;
    font-size: calc(var(--card-w) * 0.26);
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  /* Red suits use the X mark's colour and black suits the ink; every card
     also shows its suit symbol, so nothing relies on colour alone. */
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
    inset: 30% 0 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--card-w) * 0.5);
  }

  /* A covered card is drawn on a darker face by mixing colours rather than
     fading, so it reads the same in both palettes. */
  .card.covered {
    background: color-mix(in srgb, var(--game-grid) 22%, var(--game-bg));
    cursor: default;
  }

  /* Selection: a thick outline, a tint and a tick -- not colour alone. */
  .card.selected {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -2px;
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  .card .tick {
    position: absolute;
    top: 4%;
    right: 7%;
    font-weight: 700;
    color: var(--game-text);
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
    z-index: 1;
  }

  .card.down {
    display: grid;
    place-items: center;
    background: repeating-linear-gradient(
      45deg,
      var(--game-x) 0 4px,
      color-mix(in srgb, var(--game-x) 55%, var(--game-bg)) 4px 8px
    );
  }

  .card .count {
    padding: 2px 4px;
    border-radius: 4px;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--card-w) * 0.24);
    font-variant-numeric: tabular-nums;
  }

  .card.slot {
    display: grid;
    place-items: center;
    border: 2px dashed color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
    color: color-mix(in srgb, var(--game-grid) 60%, var(--game-bg));
    font-size: calc(var(--card-w) * 0.4);
  }

  .info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    min-height: 0;
    margin: 0 0 0 8px;
    font-size: 0.8rem;
    line-height: 1.2;
    color: var(--game-text);
    font-variant-numeric: tabular-nums;
    overflow: hidden;
  }
</style>
