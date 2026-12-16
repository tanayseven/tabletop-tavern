<script module lang="ts">
  import { DEFAULT_PASSES, type Passes } from './game'

  /**
   * The last passes chosen, remembered for the rest of the session so the next
   * game offers it again. Module state, because the component is created
   * afresh each time the game is opened.
   */
  let lastPasses: Passes = DEFAULT_PASSES
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import {
    isRed,
    longName,
    RANK_LABELS,
    SUIT_SYMBOLS,
    type Card,
  } from './cards'
  import {
    columnOf,
    deal,
    isAvailable,
    outcome,
    PASS_OPTIONS,
    pyramidLeft,
    randomDealNumber,
    rowOf,
    stockTurn,
    type Game,
    type Ref,
  } from './game'
  import {
    canUndo,
    clickCard,
    clickStock,
    isSelected,
    newTable,
    passText,
    replay,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` picks
   * the deal number, and `start` skips the passes choice and opens on a
   * prepared layout.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  /** Read once: `start` only ever sets up the first table. */
  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the passes are being chosen. Raw state: every table is a
  // fresh immutable value.
  let table = $state.raw<Table | null>(initialTable())
  let remembered = $state(lastPasses)

  const game = $derived(table?.game)
  const result = $derived(game ? outcome(game) : 'playing')
  const over = $derived(result !== 'playing')
  const status = $derived(table ? statusText(table) : '')

  function begin(passes: Passes) {
    lastPasses = passes
    remembered = passes
    table = newTable(deal(randomDealNumber(rng), passes))
  }

  function newDeal() {
    if (game) begin(game.passes)
  }

  function replayDeal() {
    if (table) table = replay(table)
  }

  let pyramidEl = $state<HTMLElement>()
  let stockEl = $state<HTMLButtonElement>()

  function act(next: (t: Table) => Table, event?: Event) {
    if (!table) return
    const button = event?.currentTarget
    const hadFocus =
      button instanceof HTMLElement && button === document.activeElement
    table = next(table)
    if (hadFocus) void keepFocus(button)
  }

  /**
   * A removed card's button leaves the table, and the keyboard player's place
   * would go with it. Focus moves to the nearest card still there -- by
   * position, so it stays in the same part of the pyramid -- or the stock.
   */
  async function keepFocus(button: HTMLElement) {
    const from = Number(button.dataset.position ?? 27)
    await tick()
    if (button.isConnected) return
    const cards = Array.from(
      pyramidEl?.querySelectorAll<HTMLButtonElement>('button.available') ?? [],
    )
    const nearest = cards.sort(
      (a, b) =>
        Math.abs(Number(a.dataset.position) - from) -
        Math.abs(Number(b.dataset.position) - from),
    )[0]
    ;(nearest ?? stockEl)?.focus()
  }

  function cardState(g: Game, ref: Ref): string {
    if (table && isSelected(table, ref)) return 'selected'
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

  /** The empty stock's mark: turn back over, or nothing left to turn. */
  function stockMark(g: Game): string {
    return stockTurn(g) === 'recycled' ? '↻' : '✕'
  }
</script>

{#snippet face(card: Card, selected: boolean)}
  <span class="index" aria-hidden="true"
    >{RANK_LABELS[card.rank - 1]}{SUIT_SYMBOLS[card.suit]}</span
  >
  <span class="pip" aria-hidden="true">{SUIT_SYMBOLS[card.suit]}</span>
  {#if selected}
    <span class="tick" aria-hidden="true">✓</span>
  {/if}
{/snippet}

<div class="game">
  {#if !table || !game}
    <h2>Choose the passes</h2>
    <div class="choices">
      {#each PASS_OPTIONS as option (option.id)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:remembered={option.id === remembered}
          aria-label={option.label}
          aria-describedby="passes-blurb-{option.id}"
          onclick={() => begin(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="passes-blurb-{option.id}"
            >{option.blurb}{option.id === remembered
              ? ' — your last choice'
              : ''}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <div class="table" role="group" aria-label="Pyramid Solitaire table">
      <div class="pyramid" bind:this={pyramidEl}>
        {#each game.pyramid as card, position (position)}
          {#if card}
            {@const available = isAvailable(game, position)}
            {@const selected = isSelected(table, position)}
            <!-- Covered cards stay buttons (aria-disabled, not disabled) so a
                 click on one can say why it was refused. Each card spans two
                 half-card tracks each way, so it overlaps the two below it. -->
            <button
              class="card"
              class:red={isRed(card)}
              class:available
              class:covered={!available}
              class:selected
              style:grid-column="{6 -
                rowOf(position) +
                2 * columnOf(position) +
                1} / span 2"
              style:grid-row="{rowOf(position) + 1} / span 2"
              data-position={position}
              aria-disabled={!available}
              aria-label={cardLabel(game, position, card)}
              onclick={(event) => act((t) => clickCard(t, position), event)}
              >{@render face(card, selected)}</button
            >
          {/if}
        {/each}
      </div>

      <div class="piles">
        {#if game.stock.length > 0}
          <button
            class="card down"
            bind:this={stockEl}
            aria-label={stockLabel(game)}
            onclick={(event) => act(clickStock, event)}
            ><span class="count" aria-hidden="true">{game.stock.length}</span
            ></button
          >
        {:else}
          <button
            class="card slot"
            bind:this={stockEl}
            aria-label={stockLabel(game)}
            onclick={(event) => act(clickStock, event)}
            ><span aria-hidden="true">{stockMark(game)}</span></button
          >
        {/if}

        {#if game.waste.length > 0}
          {@const top = game.waste[game.waste.length - 1]}
          {@const selected = isSelected(table, 'waste')}
          <button
            class="card available"
            class:red={isRed(top)}
            class:selected
            aria-label={wasteLabel(game, top)}
            onclick={(event) => act((t) => clickCard(t, 'waste'), event)}
            >{@render face(top, selected)}</button
          >
        {:else}
          <div class="card slot" role="img" aria-label="Waste, empty"></div>
        {/if}

        <p class="info">
          <span
            >Deal {game.dealNumber === null ? '—' : `#${game.dealNumber}`}</span
          >
          <span>{passText(game)}</span>
          <span>Pyramid: {pyramidLeft(game)} left</span>
        </p>
      </div>
    </div>

    <div class="toolbar">
      <!-- Undo stays offered after a loss, so the player can step back and try
           a different line; after a win the table is frozen. -->
      <button disabled={!canUndo(table)} onclick={(event) => act(undo, event)}
        >Undo</button
      >
      <!-- Leaving mid-game is allowed: a game of patience can stall, and
           making the player finish it first would trap them. -->
      <button onclick={newDeal}>New Deal</button>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the end. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={replayDeal}>Replay This Deal</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}
</div>

<style>
  /* The pre-game screen follows the other games' shape. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button,
  .toolbar button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  /* The end-of-game row is as compact as the toolbar: the whole screen has to
     fit 600px of height at the minimum window. */
  .choices.row button,
  .toolbar button {
    width: auto;
    padding: 6px 14px;
    font-size: 1rem;
  }

  .choices.row button {
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .toolbar button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .toolbar button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .toolbar button:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  /* The remembered choice: a heavier border, and the blurb says so in words. */
  .wide.remembered {
    border: 2px solid var(--focus-ring);
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .back:hover {
    color: var(--text);
  }

  /* Two lines reserved: refusals and results are longer than the idle prompt,
     and a status line that grew would push the table down mid-move. */
  .status {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    gap: 12px;
  }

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

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toolbar button {
      transition: none;
    }
  }
</style>
