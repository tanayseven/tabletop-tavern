<!--
  The Spider table: the stock, the completed runs and the ten columns. It only
  draws a Table and reports clicks, so the local game (SpiderSolitaire.svelte)
  and the online screen (Online.svelte) share it and each decides what a click
  does. Face-down cards from the online host arrive without their faces.
-->
<script lang="ts">
  import {
    isRed,
    KING,
    longName,
    RANK_LABELS,
    SUIT_NAMES,
    SUIT_SYMBOLS,
    type Card,
  } from './cards'
  import { dealsLeft, isWon, RUNS_TO_WIN, type Game } from './game'
  import { isSelected, type Table } from './table'

  let {
    table,
    locked = false,
    chrome,
    onstock,
    oncard,
    onempty,
  }: {
    table: Table
    /** Every card refuses clicks, e.g. once an online board is finished. */
    locked?: boolean
    /** Overrides the height kept free for everything around the table. */
    chrome?: string
    onstock: (event: Event) => void
    oncard: (column: number, index: number, event: Event) => void
    onempty: (column: number, event: Event) => void
  } = $props()

  const game = $derived(table.game)
  const won = $derived(isWon(game))

  /** One space per run, filled in the order the runs leave the table. */
  const RUN_SPACES = Array.from({ length: RUNS_TO_WIN }, (_, k) => k)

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

<div
  class="table"
  style:--chrome={chrome}
  role="group"
  aria-label="Spider Solitaire table"
>
  <div class="top-row">
    <div class="pile">
      {#if dealsLeft(game) > 0}
        <button
          class="card down stock"
          disabled={locked}
          aria-label={stockLabel(game)}
          onclick={onstock}
          ><span class="left" aria-hidden="true">{dealsLeft(game)}</span
          ></button
        >
      {:else}
        <!-- Still a button: clicking the empty place says why nothing
             happened, as the design doc asks. -->
        <button
          class="card slot"
          aria-label={stockLabel(game)}
          disabled={locked || won}
          onclick={onstock}>–</button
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
            disabled={locked || won}
            onclick={(event) => onempty(c, event)}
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
              disabled={locked}
              onclick={(event) => oncard(c, i, event)}
            >
              {#if card.faceUp}{@render face(card)}{/if}
            </button>
          {/each}
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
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

  .card:disabled {
    cursor: default;
  }
</style>
