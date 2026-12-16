<script module lang="ts">
  import type { CellCount } from './game'

  /**
   * The options are remembered for next time within the session -- module
   * state outlives the component, which is unmounted on the way back to the
   * menu. A typed deal number is deliberately not remembered.
   */
  const remembered: { cellCount: CellCount; auto: boolean } = {
    cellCount: 4,
    auto: true,
  }
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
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
  } from './cards'
  import {
    CELL_OPTIONS,
    dealColumns,
    isValidDeal,
    isWon,
    MAX_DEAL,
    MIN_DEAL,
  } from './game'
  import {
    canUndo,
    clickCell,
    clickColumn,
    clickFoundation,
    isSelected,
    newTable,
    restart,
    setAuto,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` picks
   * the random deal numbers, and `start` skips the options screen and opens on
   * a prepared layout with the remembered options.
   */
  let {
    rng = Math.random,
    start,
  }: { rng?: Rng; start?: readonly (readonly Card[])[] } = $props()

  /** The places in the top row: free cells on the left, foundations right. */
  const CELL_TRACKS = [0, 1, 2, 3]

  let cellCount = $state<CellCount>(remembered.cellCount)
  let auto = $state(remembered.auto)
  let typed = $state('')
  let optionsMessage = $state('')

  // `null` while the options are being chosen. Raw state: every table is a
  // fresh immutable value.
  let table = $state.raw<Table | null>(
    start ? newTable(start, { cellCount, auto }) : null,
  )

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const status = $derived(table ? statusText(table) : '')

  function randomDeal(): number {
    return MIN_DEAL + Math.floor(rng() * MAX_DEAL)
  }

  function begin(deal: number) {
    remembered.cellCount = cellCount
    remembered.auto = auto
    table = newTable(dealColumns(deal), { cellCount, auto, deal })
  }

  function dealTyped(event: SubmitEvent) {
    event.preventDefault()
    const n = Number(typed.trim())
    if (typed.trim() === '' || !isValidDeal(n)) {
      optionsMessage = 'Enter a deal number from 1 to 1,000,000.'
      return
    }
    begin(n)
  }

  /** Abandons the game for the options screen; no confirmation, by design. */
  function newDeal() {
    table = null
    typed = ''
    optionsMessage = ''
  }

  function toggleAuto() {
    if (!table) return
    auto = !table.auto
    remembered.auto = auto
    table = setAuto(table, auto)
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
   * A card that moves is a new button in its new place, so the button just
   * pressed can vanish -- and with it a keyboard player's place on the table.
   * When that happens, focus lands on the last live button of the same column
   * or place instead of falling back to the top of the page.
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

<div class="game">
  {#if !table || !game}
    <h2>FreeCell</h2>

    <div class="choices" role="group" aria-label="Free cells">
      {#each CELL_OPTIONS as option (option.count)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:chosen={cellCount === option.count}
          aria-pressed={cellCount === option.count}
          aria-label={option.label}
          aria-describedby="cells-blurb-{option.count}"
          onclick={() => (cellCount = option.count)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="cells-blurb-{option.count}"
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>

    <div class="choices">
      <button
        role="switch"
        aria-checked={auto}
        aria-label="Auto-move"
        onclick={() => (auto = !auto)}>Auto-move: {auto ? 'On' : 'Off'}</button
      >
      <button onclick={() => begin(randomDeal())}>Random Deal</button>
    </div>

    <form class="deal-form" onsubmit={dealTyped}>
      <label for="deal-number">Deal number</label>
      <input
        id="deal-number"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        placeholder="1 to 1,000,000"
        bind:value={typed}
      />
      <button type="submit">Deal</button>
    </form>
    <p class="options-message" aria-live="polite">{optionsMessage}</p>

    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <div class="toolbar">
      <!-- Leaving mid-game is allowed: a deal can run into a dead end, and
           making the player finish it first would trap them. -->
      <button onclick={newDeal}>New Deal</button>
      <button onclick={(event) => act(restart, event)}>Restart Deal</button>
      <button disabled={!canUndo(table)} onclick={(event) => act(undo, event)}
        >Undo</button
      >
    </div>

    <div class="toolbar info">
      {#if table.deal !== null}
        <span class="deal">Deal {table.deal}</span>
      {/if}
      <span class="moves">Moves: {game.moves}</span>
      <button
        class="switch"
        role="switch"
        aria-checked={table.auto}
        aria-label="Auto-move"
        onclick={toggleAuto}>Auto-move: {table.auto ? 'On' : 'Off'}</button
      >
    </div>

    <div class="table" role="group" aria-label="FreeCell table">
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
                  class="card"
                  class:red={isRed(card)}
                  class:selected
                  aria-label={cardLabel(
                    card,
                    `free cell ${cell + 1}`,
                    selected,
                  )}
                  onclick={(event) => act((t) => clickCell(t, cell), event)}
                  >{@render face(card)}</button
                >
              {:else}
                <button
                  class="card slot"
                  aria-label="Free cell {cell + 1}, empty"
                  onclick={(event) => act((t) => clickCell(t, cell), event)}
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
                class="card"
                class:red={suit === 1 || suit === 2}
                aria-label={foundationLabel(rank, suit)}
                onclick={(event) => act((t) => clickFoundation(t, suit), event)}
                >{@render face({ rank, suit })}</button
              >
            {:else}
              <button
                class="card slot"
                class:red={suit === 1 || suit === 2}
                aria-label={foundationLabel(0, suit)}
                onclick={(event) => act((t) => clickFoundation(t, suit), event)}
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
                class="card slot"
                aria-label="Column {c + 1}, empty"
                onclick={(event) => act((t) => clickColumn(t, c, null), event)}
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
                  class="card"
                  class:red={isRed(card)}
                  class:selected
                  style:--above={i}
                  aria-label={cardLabel(
                    card,
                    `column ${c + 1}${foot ? ', at the foot' : ''}`,
                    selected,
                  )}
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
      <button onclick={() => begin(randomDeal())}>Deal Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games: every pixel of height goes to the
       columns, which squeeze at 400 by 600. */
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
  .toolbar button,
  .deal-form button {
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

  /* The end-of-game row is as compact as the toolbar, for the same reason. */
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
  .deal-form button:hover,
  .toolbar button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .deal-form button:active,
  .toolbar button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* The chosen number of free cells: a ring rather than a fill, so it never
     reads as the pressed (:active) state. */
  .choices button.chosen {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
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

  .deal-form {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    max-width: 420px;
  }

  .deal-form label {
    flex: none;
  }

  .deal-form input {
    flex: 1;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font: inherit;
  }

  .deal-form button {
    flex: none;
    font-size: 1rem;
  }

  .options-message {
    margin: 0;
    min-height: 1.3em;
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

  /* Two lines reserved: refusal reasons and the list of cards that went up on
     their own are longer than the idle hint, and a status line that grew
     would push the table down mid-move. */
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

  .toolbar.info {
    font-size: 0.9rem;
  }

  .toolbar.info button {
    padding: 4px 10px;
    font-size: 0.9rem;
  }

  .deal,
  .moves {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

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

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .deal-form button,
    .toolbar button {
      transition: none;
    }
  }
</style>
