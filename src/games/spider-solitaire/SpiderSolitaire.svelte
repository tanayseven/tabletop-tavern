<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import {
    isRed,
    KING,
    longName,
    RANK_LABELS,
    SUIT_NAMES,
    SUIT_SYMBOLS,
    type Card,
    type SuitCount,
  } from './cards'
  import {
    deal,
    dealsLeft,
    isWon,
    RUNS_TO_WIN,
    SUIT_OPTIONS,
    type Game,
  } from './game'
  import { lastSuits, rememberSuits } from './session'
  import {
    canUndo,
    clickCard,
    clickEmpty,
    clickStock,
    isSelected,
    newTable,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` makes
   * the shuffle reproducible, and `start` skips the suit choice and opens on a
   * prepared table.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the suits are being chosen. Raw state: every table is a fresh
  // immutable value, so there is nothing for deep reactivity to track.
  let table = $state.raw<Table | null>(initialTable())

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const status = $derived(table ? statusText(table) : '')
  const remembered = lastSuits()

  /** One space per run, filled in the order the runs leave the table. */
  const RUN_SPACES = Array.from({ length: RUNS_TO_WIN }, (_, k) => k)

  function begin(suits: SuitCount) {
    rememberSuits(suits)
    table = newTable(deal(suits, rng))
  }

  function newDeal() {
    if (game) begin(game.suits)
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
   * A card that moves is a new button in its new place, and a column that
   * empties turns into a slot, so the button just pressed can vanish -- and
   * with it the keyboard player's place on the table. When that happens, focus
   * lands on the last live button of the same column (or the stock) instead of
   * falling back to the top of the page.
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

  /** The remembered suit choice takes focus, so Enter deals it straight away. */
  function focusIfRemembered(suits: SuitCount) {
    return (node: HTMLElement) => {
      if (suits === remembered) node.focus()
    }
  }

  /** Face-up cards say what they are and where; face-down cards only that. */
  function cardLabel(card: Card, column: number, selected: boolean): string {
    if (!card.faceUp) return `Face-down card, column ${column + 1}`
    const name = `${longName(card)}, column ${column + 1}`
    return selected ? `${name}, selected` : name
  }

  /** How many face-down and face-up cards sit above position `index`. */
  function fanOffsets(column: readonly Card[], index: number) {
    const down = countDown(column)
    return { down: Math.min(index, down), up: Math.max(0, index - down) }
  }

  function countDown(column: readonly Card[]): number {
    return column.filter((card) => !card.faceUp).length
  }

  function stockLabel(g: Game): string {
    const left = dealsLeft(g)
    if (left === 0) return 'Stock, no deals left'
    return `Stock, ${left} ${left === 1 ? 'deal' : 'deals'} left`
  }
</script>

{#snippet face(card: Pick<Card, 'rank' | 'suit'>)}
  <span class="index" aria-hidden="true"
    >{RANK_LABELS[card.rank - 1]}{SUIT_SYMBOLS[card.suit]}</span
  >
  <span class="pip" aria-hidden="true">{SUIT_SYMBOLS[card.suit]}</span>
{/snippet}

<div class="game">
  {#if !table || !game}
    <h2>Choose the suits</h2>
    <div class="choices">
      {#each SUIT_OPTIONS as option (option.suits)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:remembered={option.suits === remembered}
          aria-label={option.label}
          aria-describedby="suits-blurb-{option.suits}"
          onclick={() => begin(option.suits)}
          {@attach focusIfRemembered(option.suits)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="suits-blurb-{option.suits}"
            >{option.blurb}</span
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
      <span class="count">Moves: {game.moves}</span>
      <span class="count">Runs: {game.completed.length} of {RUNS_TO_WIN}</span>
    </div>

    <div class="table" role="group" aria-label="Spider Solitaire table">
      <div class="top-row">
        <div class="pile">
          {#if dealsLeft(game) > 0}
            <button
              class="card down stock"
              aria-label={stockLabel(game)}
              onclick={(event) => act(clickStock, event)}
              ><span class="left" aria-hidden="true">{dealsLeft(game)}</span
              ></button
            >
          {:else}
            <!-- Still a button: clicking the empty place says why nothing
                 happened, as the design doc asks. -->
            <button
              class="card slot"
              aria-label={stockLabel(game)}
              disabled={won}
              onclick={(event) => act(clickStock, event)}>–</button
            >
          {/if}
        </div>

        <!-- An empty track between the stock and the completed runs. -->
        <div class="pile"></div>

        {#each RUN_SPACES as k (k)}
          {@const suit = game.completed[k]}
          <div class="pile">
            {#if suit === undefined}
              <div
                class="card slot"
                role="img"
                aria-label="Completed run {k + 1}: empty"
              >
                {k + 1}
              </div>
            {:else}
              <div
                class="card"
                class:red={isRed({ suit })}
                role="img"
                aria-label="Completed run {k + 1}: {SUIT_NAMES[suit]}"
              >
                {@render face({ rank: KING, suit })}
              </div>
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
                disabled={won}
                onclick={(event) => act((t) => clickEmpty(t, c), event)}
              ></button>
            {:else}
              {#each column as card, i (card.id)}
                {@const offset = fanOffsets(column, i)}
                {@const selected = card.faceUp && isSelected(table, c, i)}
                <button
                  class="card"
                  class:down={!card.faceUp}
                  class:red={card.faceUp && isRed(card)}
                  class:selected
                  style:--above-down={offset.down}
                  style:--above-up={offset.up}
                  aria-label={cardLabel(card, c, selected)}
                  onclick={(event) => act((t) => clickCard(t, c, i), event)}
                >
                  {#if card.faceUp}{@render face(card)}{/if}
                </button>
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
    /* Tighter than the other games: every pixel of height goes to the columns. */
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

  /* The last choice this session: a heavier edge as well as the focus it
     takes, so it reads as the default without relying on colour. */
  .choices button.remembered {
    border-width: 3px;
  }

  /* The end-of-game row is as compact as the toolbar: at 400 by 600 every
     pixel of height it gives back goes to the longest columns. */
  .choices.row button {
    width: auto;
    min-width: 160px;
    padding: 6px 14px;
    font-size: 1rem;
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

  /* Three lines reserved: a completed run adds a sentence to the move that
     finished it, and a status line that grew would push the table down. */
  .status {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: 3.9em;
    text-align: center;
  }

  /* One line at the 400px minimum: two short buttons and two counters. */
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .toolbar button {
    padding: 6px 12px;
    font-size: 1rem;
  }

  .count {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    white-space: nowrap;
  }

  /*
   * Not the shared min(90vw, 55vh, 420px) square: ten columns of cards are a
   * table, not a board, and at 420px across a card would be under 40px wide
   * even in the 600px window. The table takes the width available instead,
   * up to where cards stop growing at about 56px -- roughly 53px in the
   * default window and 33px at the 400px minimum.
   *
   * `--chrome` is everything above and below the tableau that isn't a card:
   * the host header, stage padding, status line, toolbar, top-row margin,
   * table padding and the reserved endgame row. The tableau gets what's left
   * of the viewport, and a column that would run past it squeezes its fan
   * rather than making the screen scroll.
   */
  .table {
    --gap: 4px;
    --card-w: calc((100cqw - 9 * var(--gap)) / 10);
    --card-h: calc(var(--card-w) * 1.4);
    /* The corner index never drops below 10px, the smallest that still reads. */
    --index: max(10px, calc(var(--card-w) * 0.22));
    --fan-down: calc(var(--card-w) * 0.12);
    --fan-up: max(14px, calc(var(--card-w) * 0.42));
    /* However long a column gets, each face-up strip keeps its index showing. */
    --fan-min: var(--index);
    --chrome: 300px;
    /* A long late-game column: five face-down cards and twenty-four face up. */
    --longest: calc(var(--card-h) + 5 * var(--fan-down) + 23 * var(--fan-up));
    --tableau-h: min(
      var(--longest),
      max(calc(var(--card-h) * 2), calc(100dvh - var(--chrome) - var(--card-h)))
    );
    width: min(100%, calc(10 * 56px + 9 * 4px + 16px));
    container-type: inline-size;
    padding: 8px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Both axes fixed on both grids: the ten tracks stay equal and never resize
     as cards arrive, and the tableau's height is reserved up front so the
     endgame row below it never moves. */
  .top-row,
  .tableau {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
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

  /* Each column's fan: face-up strips shrink to fit `--tableau-h` if the full
     strip would run past it, but never below the height of the corner index. */
  .column {
    --fan: max(
      var(--fan-min),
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
    left: 0;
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
    font-size: var(--index);
    line-height: 1;
    cursor: pointer;
    /* Quick taps on small cards must not zoom the page or select text. */
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .pile .card {
    top: 0;
  }

  /* Red suits use the X mark's colour and black suits the ink; every card also
     shows its suit symbol, and in two- and four-suit games the symbol is what
     matters, so suit is never told by colour alone. */
  .card.red {
    color: var(--game-x);
  }

  .card .index {
    position: absolute;
    top: 4%;
    left: 6%;
    font-weight: 700;
    letter-spacing: -0.04em;
    white-space: nowrap;
  }

  .card .pip {
    position: absolute;
    inset: 22% 0 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--card-w) * 0.5);
  }

  /* Below about 40px a card is too small for the middle symbol, so only the
     corner index shows -- all a fanned card shows anyway. */
  @container (max-width: 450px) {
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

  .stock .left {
    display: inline-grid;
    place-items: center;
    min-width: 1.6em;
    padding: 2px;
    border-radius: 4px;
    background: var(--game-bg);
    color: var(--game-text);
    font-weight: 700;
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
    cursor: default;
  }

  button.card.slot:not(:disabled) {
    cursor: pointer;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toolbar button {
      transition: none;
    }
  }
</style>
