<!--
  The 9x9 board on its own: shared by the local puzzle and the online one.
  Clicking or focusing a cell selects it, and the arrow keys move the
  selection while the board has focus. What a digit does to the selected cell
  is the screen's business, not the board's.
-->
<script lang="ts">
  import {
    clashes,
    describeCell,
    directionForKey,
    highlight,
    isGiven,
    move,
    valueAt,
    type Game,
  } from './game'
  import { BOX, SIZE } from './puzzle'

  let {
    game,
    selected = $bindable(null),
    boardEl = $bindable(),
  }: {
    game: Game
    selected?: number | null
    boardEl?: HTMLElement
  } = $props()

  /**
   * The cells of each box, in reading order. The board is two nested grids --
   * boxes, then cells -- so the heavy lines between boxes are simply the outer
   * grid's gap, and the DOM order is box-major.
   */
  const BOXES: readonly (readonly number[])[] = Array.from(
    { length: SIZE },
    (_, b) =>
      Array.from({ length: SIZE }, (_, k) => {
        const row = Math.floor(b / BOX) * BOX + Math.floor(k / BOX)
        const column = (b % BOX) * BOX + (k % BOX)
        return row * SIZE + column
      }),
  )

  const cellEls: HTMLButtonElement[] = []
  const clashing = $derived(clashes(game))

  /** The board's single tab stop: the selected cell, or the first one. */
  const tabStop = $derived(selected ?? 0)

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    // Arrows only drive the board when it has focus, so they never steal
    // scrolling or another control's keys.
    const direction = directionForKey(event.key)
    if (!direction || selected === null) return
    event.preventDefault()
    selected = move(selected, direction)
    cellEls[selected]?.focus()
  }
</script>

<!-- `group` rather than `grid`: the DOM order is box-major, not the
     row-major order ARIA's grid model promises. Each cell names its own
     row and column instead. tabindex -1 lets New Puzzle park focus here
     without selecting a cell. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  role="group"
  aria-label="Sudoku board"
  tabindex="-1"
  bind:this={boardEl}
  {onkeydown}
>
  {#each BOXES as cells, box (box)}
    <div class="box">
      {#each cells as cell (cell)}
        {@const value = valueAt(game, cell)}
        {@const lit = highlight(game, selected, cell)}
        <button
          bind:this={cellEls[cell]}
          class="cell"
          class:given={isGiven(game, cell)}
          class:entry={value !== null && !isGiven(game, cell)}
          class:selected={lit === 'selected'}
          class:same={lit === 'same'}
          class:peer={lit === 'peer'}
          class:clash={clashing.has(cell)}
          tabindex={cell === tabStop ? 0 : -1}
          aria-label={describeCell(game, cell, clashing)}
          onfocus={() => (selected = cell)}
          onclick={() => (selected = cell)}
        >
          {value ?? ''}
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .board {
    display: grid;
    /* Both axes, at both nesting levels: implicit rows are content-sized, so
       an empty cell's row would be short and grow when a digit lands in it. */
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    /* The heavy lines between boxes. */
    gap: 3px;
    padding: 3px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* Focus is only parked here by New Puzzle; the cells draw their own ring. */
  .board:focus {
    outline: none;
  }

  .box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    /* The thin lines between cells: lighter as well as narrower, so the
       board reads as nine boxes at a glance. */
    gap: 1px;
    background: color-mix(in srgb, var(--game-grid) 40%, var(--game-bg));
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
  }

  .cell {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    /* Sized with the board, not the window, so the digit tracks its cell. */
    font-size: calc(var(--board-size) / 17);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Givens and entries differ by weight as well as colour, so the difference
     never rests on colour alone. */
  .cell.given {
    font-weight: 700;
    color: var(--game-text);
  }

  .cell.entry {
    font-weight: 400;
    color: var(--game-o);
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. */
  .cell.peer {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .cell.same {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--game-bg)
    );
  }

  .cell.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 50%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* A clash is a warning colour plus an underline, so it does not rest on
     colour alone; the cell's label announces it too. */
  .cell.clash {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  /* Same-digit outranks the clash tint, so selecting one of a clashing pair
     still lights its partner; the partner keeps its colour and underline. */
  .cell.clash:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
