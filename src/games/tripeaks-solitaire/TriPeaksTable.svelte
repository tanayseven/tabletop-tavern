<!--
  The TriPeaks table: the three peaks, the stock and the pile. It only draws a
  game and reports clicks, so the local game (TriPeaksSolitaire.svelte) and
  the online screen (Online.svelte) share it and each decides what a click
  does. Face-down cards may arrive from the online host with their faces
  hidden; they are drawn as backs either way.
-->
<script lang="ts">
  import { isRed, longName, shortName, type Card } from './cards'
  import { isFaceUp, PLACES, topOfPile, type Game } from './game'
  import { stockLabel } from './text'

  let {
    game,
    locked = false,
    onplay,
    onturn,
  }: {
    game: Game
    /** Every card refuses clicks: the game is over, or this is a watcher. */
    locked?: boolean
    onplay: (place: number, event: Event) => void
    onturn: (event: Event) => void
  } = $props()

  const top = $derived(topOfPile(game))

  /** Grid lines for a place: each card spans two half-card tracks each way. */
  function area(place: number): string {
    const { row, x } = PLACES[place]
    return `${row + 1} / ${x * 2 + 1} / span 2 / span 2`
  }
</script>

{#snippet face(card: Card)}
  <span aria-hidden="true">{shortName(card)}</span>
{/snippet}

<div class="table" role="group" aria-label="TriPeaks table">
  <!-- Every card has a fixed grid area, so cards leaving never move or
         resize the ones that remain. DOM order is reading order, top row
         first, and also paint order: each row lies over the one above. -->
  <div class="tableau">
    {#each game.tableau as card, place (place)}
      {#if card}
        {#if isFaceUp(game, place)}
          <button
            class="card"
            class:red={isRed(card)}
            style:grid-area={area(place)}
            data-place={place}
            disabled={locked}
            aria-label={longName(card)}
            onclick={(event) => onplay(place, event)}
            >{@render face(card)}</button
          >
        {:else}
          <div
            class="card down"
            style:grid-area={area(place)}
            role="img"
            aria-label="Face-down card"
          ></div>
        {/if}
      {/if}
    {/each}
  </div>

  <div class="lower">
    <button
      class="card"
      class:down={game.stock.length > 0}
      class:slot={game.stock.length === 0}
      data-place={PLACES.length}
      disabled={locked || game.stock.length === 0}
      aria-label={stockLabel(game)}
      onclick={onturn}
      >{game.stock.length > 0 ? game.stock.length : 'Empty'}</button
    >
    <div
      class="card pile"
      class:red={isRed(top)}
      role="img"
      aria-label="Pile: {longName(top)}"
    >
      {@render face(top)}
    </div>
  </div>
</div>

<style>
  /*
   * Not the shared min(90vw, 55vh, 420px) square: ten cards across is a
   * table, not a board, and at 420px a card would be needlessly small in the
   * 600px window. The table takes the width available, capped at 540px --
   * about 54px a card at 600x900 and 36px at the 400x600 minimum.
   */
  .table {
    width: min(100%, 540px);
    container-type: inline-size;
    padding: 8px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Twenty half-card tracks across and five half-card tracks down, both axes
     set explicitly so the tracks stay equal however many cards are left. A
     card is 10% of the width and 1.4 times as tall as it is wide. */
  .tableau {
    display: grid;
    grid-template-columns: repeat(20, minmax(0, 1fr));
    grid-template-rows: repeat(5, minmax(0, 1fr));
    width: 100%;
    height: calc(100cqi * 0.35);
  }

  .lower {
    display: grid;
    grid-template-columns: repeat(2, 10cqi);
    grid-template-rows: 14cqi;
    column-gap: 6cqi;
    justify-content: center;
    margin-top: 10px;
  }

  /* Grid items opt out of min-size: auto, so a card's text can never blow
     out a track. */
  .card {
    min-width: 0;
    min-height: 0;
    margin: 1px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 1px solid var(--game-grid);
    border-radius: 6px;
    background: var(--bg-page);
    color: var(--game-text);
    font: inherit;
    font-size: max(11px, 3.4cqi);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  /* Red suits use the X mark's colour and black suits the ink; each suit also
     has its own symbol, and the rules never depend on colour. */
  .card.red {
    color: var(--game-x);
  }

  .card:disabled {
    cursor: default;
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .card.down {
    color: var(--bg-page);
    font-size: max(10px, 2.6cqi);
    background: repeating-linear-gradient(
      45deg,
      var(--game-x) 0 4px,
      color-mix(in srgb, var(--game-x) 55%, var(--game-bg)) 4px 8px
    );
  }

  div.card.down {
    cursor: default;
  }

  .card.slot {
    border: 2px dashed color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
    color: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    font-size: max(10px, 2.6cqi);
  }

  .card.pile {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--bg-page)
    );
    cursor: default;
  }
</style>
