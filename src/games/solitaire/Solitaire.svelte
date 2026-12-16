<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import {
    cardId,
    isRed,
    longName,
    RANK_LABELS,
    SUIT_NAMES,
    SUIT_SYMBOLS,
    SUITS,
    type Card,
  } from './cards'
  import {
    deal,
    DRAW_OPTIONS,
    isWon,
    readyToFinish,
    type Draw,
    type Game,
  } from './game'
  import {
    canUndo,
    clickColumn,
    clickFoundation,
    clickStock,
    clickWaste,
    finishOne,
    isSelected,
    newTable,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` makes
   * the shuffle reproducible, and `start` skips the draw choice and opens on a
   * prepared table.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  /** Between cards of the automatic finish: quick, but slow enough to watch. */
  const FINISH_STEP_MS = 120

  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the draw is being chosen. Raw state: every table is a fresh
  // immutable value, and identity is how the finish effect spots a change.
  let table = $state.raw<Table | null>(initialTable())

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const finishing = $derived(game ? readyToFinish(game) : false)
  const status = $derived(table ? statusText(table) : '')

  function begin(draw: Draw) {
    table = newTable(deal(draw, rng))
  }

  function newDeal() {
    if (game) begin(game.draw)
  }

  function act(next: (t: Table) => Table, event?: Event) {
    if (!table) return
    const button = event?.currentTarget
    const hadFocus =
      button instanceof HTMLElement && button === document.activeElement
    table = next(table)
    if (hadFocus) void keepFocus(button)
  }

  /**
   * A card that moves is a new button in its new place, and the stock turns
   * into an empty slot once it runs out, so the button that was just pressed
   * can vanish -- and with it the keyboard player's place on the table. When
   * that happens, focus lands on the last live button of the same pile or
   * column instead of falling back to the top of the page.
   */
  async function keepFocus(button: HTMLElement) {
    const place = button.closest('.pile, .column')
    await tick()
    if (button.isConnected || !place?.isConnected) return
    const buttons = place.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    )
    buttons[buttons.length - 1]?.focus()
  }

  // The automatic finish: one card per tick. Re-runs on every new table, and
  // a deal or navigation part-way through cancels the pending tick.
  $effect(() => {
    if (!finishing || !table) return
    const snapshot = table
    const timer = setTimeout(() => {
      if (table === snapshot) table = finishOne(snapshot)
    }, FINISH_STEP_MS)
    return () => clearTimeout(timer)
  })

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

<div class="game">
  {#if !table || !game}
    <h2>Choose the draw</h2>
    <div class="choices">
      {#each DRAW_OPTIONS as option (option.draw)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby="draw-blurb-{option.draw}"
          onclick={() => begin(option.draw)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="draw-blurb-{option.draw}">{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <div class="toolbar">
      <!-- Leaving mid-game is allowed: a game of patience can stall with no
           way forward, and making the player finish it would trap them. -->
      <button onclick={newDeal}>New Deal</button>
      <button disabled={!canUndo(table)} onclick={(event) => act(undo, event)}
        >Undo</button
      >
      <span class="moves">Moves: {game.moves}</span>
    </div>

    <div class="table" role="group" aria-label="Solitaire table">
      <div class="top-row">
        <div class="pile">
          {#if game.stock.length > 0}
            <button
              class="card down"
              aria-label={stockLabel(game)}
              onclick={(event) => act(clickStock, event)}
            ></button>
          {:else}
            <button
              class="card slot"
              aria-label={stockLabel(game)}
              disabled={game.waste.length === 0}
              onclick={(event) => act(clickStock, event)}>↺</button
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
                  class="card"
                  class:red={isRed(card)}
                  class:selected
                  style:--spread={i}
                  aria-label="Waste, {cardLabel(card, selected)}"
                  onclick={(event) => act(clickWaste, event)}
                  >{@render face(card)}</button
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
                class="card"
                class:red={isRed(top)}
                class:selected
                aria-label="{SUIT_NAMES[suit]} foundation, {cardLabel(
                  top,
                  selected,
                )}"
                onclick={(event) => act((t) => clickFoundation(t, suit), event)}
                >{@render face(top)}</button
              >
            {:else}
              <button
                class="card slot"
                class:red={suit === 1 || suit === 2}
                aria-label="{SUIT_NAMES[suit]} foundation, empty"
                onclick={(event) => act((t) => clickFoundation(t, suit), event)}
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
                class="card slot"
                aria-label="Column {c + 1}, empty"
                onclick={(event) => act((t) => clickColumn(t, c, null), event)}
                >K</button
              >
            {:else}
              {#each column as card, i (cardId(card))}
                {@const offset = fanOffsets(column, i)}
                {@const selected =
                  card.faceUp &&
                  isSelected(table, { kind: 'tableau', column: c, index: i })}
                <button
                  class="card"
                  class:down={!card.faceUp}
                  class:red={isRed(card)}
                  class:selected
                  style:--above-down={offset.down}
                  style:--above-up={offset.up}
                  aria-label={cardLabel(card, selected)}
                  onclick={(event) => act((t) => clickColumn(t, c, i), event)}
                  >{@render face(card)}</button
                >
              {/each}
            {/if}
          </div>
        {/each}
      </div>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the win. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!won} inert={!won}>
      <button onclick={newDeal}>Deal Again</button>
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
    gap: var(--pad-btn);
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

  .choices.row button {
    width: auto;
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

  /* Two lines reserved: refusal reasons are longer than the idle hint, and a
     status line that grew would push the table down mid-move. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .toolbar button {
    padding: 6px 14px;
    font-size: 1rem;
  }

  .moves {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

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

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toolbar button {
      transition: none;
    }
  }
</style>
