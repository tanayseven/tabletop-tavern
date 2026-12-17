<!--
  The Four in a Row board on its own: shared by the hot-seat/computer game and
  the online one, which differ only in who decides that a column can take a
  disc. The board owns its keyboard focus (one column in the tab order, moved
  with the arrow keys).
-->
<script lang="ts">
  import {
    CENTRE_ORDER,
    COLUMNS,
    indexOf,
    ROWS,
    type Game,
    type Side,
  } from './game'

  let {
    game,
    canDrop,
    ontake,
  }: {
    game: Game
    canDrop: (column: number) => boolean
    ontake: (column: number) => void
  } = $props()

  const SIDE_NAME: Record<Side, string> = { solid: 'Solid', ring: 'Ring' }

  /** Top row first, because that is the order a column is drawn in. */
  const ROWS_TOP_DOWN = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i)
  const COLUMN_LIST = Array.from({ length: COLUMNS }, (_, c) => c)

  /** The one column in the tab order; the arrow keys move it. */
  let focusColumn = $state(CENTRE_ORDER[0])
  const columnButtons: HTMLButtonElement[] = []

  function columnLabel(column: number): string {
    const height = game.heights[column]
    const free = ROWS - height
    const discs = Array.from(
      { length: height },
      (_, row) => game.cells[indexOf(column, row)],
    )
    const solid = discs.filter((disc) => disc === 'solid').length
    const top = discs[height - 1]
    const winning = discs.some((_, row) =>
      game.winningCells.includes(indexOf(column, row)),
    )
    return (
      `Column ${column + 1}, ` +
      (free === 0
        ? 'full'
        : `${free} ${free === 1 ? 'space' : 'spaces'} free`) +
      (top
        ? `; ${solid} Solid, ${height - solid} Ring, top disc ${SIDE_NAME[top]}`
        : '; empty') +
      (winning ? '; part of the winning line' : '')
    )
  }

  function take(column: number) {
    focusColumn = column
    ontake(column)
  }

  function onColumnKey(event: KeyboardEvent, column: number) {
    let next: number
    if (event.key === 'ArrowRight') next = (column + 1) % COLUMNS
    else if (event.key === 'ArrowLeft') next = (column - 1 + COLUMNS) % COLUMNS
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = COLUMNS - 1
    else return // Enter and Space are the button's own click.
    event.preventDefault()
    focusColumn = next
    columnButtons[next]?.focus()
  }
</script>

<!-- `group` rather than `grid`: the whole column is the control, not the
       space, so there is nothing for a grid's row/cell model to describe. -->
<div class="board" role="group" aria-label="Four in a Row board">
  {#each COLUMN_LIST as column (column)}
    <button
      bind:this={columnButtons[column]}
      class="column"
      tabindex={column === focusColumn ? 0 : -1}
      aria-disabled={!canDrop(column)}
      aria-label={columnLabel(column)}
      onclick={() => take(column)}
      onkeydown={(event) => onColumnKey(event, column)}
    >
      {#each ROWS_TOP_DOWN as row (row)}
        {@const index = indexOf(column, row)}
        {@const disc = game.cells[index]}
        {@const winning = game.winningCells.includes(index)}
        <span
          class="slot"
          class:winning
          class:last={game.lastMove === index}
          aria-hidden="true"
        >
          {#if disc}
            <span class="disc {disc}">
              {#if winning}<span class="star">★</span>{/if}
            </span>
          {/if}
        </span>
      {/each}
    </button>
  {/each}
</div>

<style>
  /* The app's one board-sizing rule, applied to the *width* because this
     board is wider than it is tall; the height follows at six-sevenths. That
     is 420 x 360 in the 600x900 window and about 330 x 283 at 400x600. */
  .board {
    --board-width: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes, at both levels: seven equal columns here and six equal rows
       inside each, so the board never changes shape as discs land. */
    grid-template-columns: repeat(7, 1fr);
    grid-template-rows: 1fr;
    gap: 4px;
    padding: 4px;
    background: var(--game-grid);
    width: var(--board-width);
    aspect-ratio: 7 / 6;
  }

  /* The whole column is the tap target -- about 42px wide and the full board
     tall even at the minimum window. */
  .column {
    display: grid;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(6, 1fr);
    gap: 4px;
    /* A grid item won't shrink below its content by default; opting out keeps
       a disc or star from blowing out a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: var(--game-grid);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .column[aria-disabled='true'] {
    cursor: default;
  }

  .column:focus-visible {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: 2px;
    position: relative;
    z-index: 1;
  }

  .slot {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: var(--game-bg);
    transition: background-color 120ms ease;
  }

  /* Gated, because hover is not universal; nothing depends on it. */
  @media (hover: hover) and (pointer: fine) {
    .column:hover:not([aria-disabled='true']) .slot {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  /* The last disc is easy to lose on a busy board. */
  .slot.last {
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
  }

  /* A changed background *and* a star, so the line never rests on colour
     alone. The background is mixed from the space's own colour rather than
     faded with opacity, so it reads the same in both palettes. */
  .slot.winning {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 60%,
      var(--game-bg)
    );
  }

  /* Absolutely placed, so a disc never takes part in sizing the tracks. */
  .disc {
    position: absolute;
    inset: 10%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-size: calc(var(--board-width) / 16);
    line-height: 1;
  }

  /* Solid is filled; Ring is hollow with a thick rim. Shape tells them apart
     as well as colour. */
  .disc.solid {
    background: var(--game-x);
    color: var(--game-bg);
  }

  .disc.ring {
    border: calc(var(--board-width) / 48) solid var(--game-o);
    color: var(--game-o);
  }

  .star {
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    .slot {
      transition: none;
    }
  }
</style>
