<!--
  The 6x6 board on its own: shared by the local puzzle and the online one.
  Clicking or focusing a cell selects it, and the arrow keys move the
  selection while a cell has focus. What a digit does to the selected cell is
  the screen's business, not the board's.
-->
<script lang="ts">
  import { conflicts, highlightOf, isGiven, type Game } from './game'
  import { coords, SHAPE, step, type Direction } from './grid'

  let {
    game,
    selected = $bindable(null),
    boardEl = $bindable(),
  }: {
    game: Game
    selected?: number | null
    boardEl?: HTMLElement
  } = $props()

  const clashes = $derived(conflicts(game))

  /** Visual cell order: the board holds six boxes, each box six cells. */
  const BOXES = Array.from({ length: SHAPE.size }, (_, box) =>
    [...Array(SHAPE.cellCount).keys()].filter((i) => SHAPE.boxOf[i] === box),
  )

  const ARROWS: Record<string, Direction> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  }

  const cellEls: HTMLButtonElement[] = []

  function cellLabel(index: number): string {
    const { row, column } = coords(index)
    const value = game.cells[index]
    const what =
      value === null ? 'empty' : isGiven(game, index) ? `given ${value}` : value
    return (
      `row ${row}, column ${column}, ${what}` +
      (clashes.has(index) ? ', conflicts' : '')
    )
  }

  /**
   * One tab stop for the whole board: the selected cell, or the top-left one
   * when nothing is selected yet. Arrow keys move within it.
   */
  function tabIndexOf(index: number): number {
    return index === (selected ?? 0) ? 0 : -1
  }

  function onCellKey(event: KeyboardEvent) {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    const next = selected === null ? 0 : step(selected, direction)
    cellEls[next]?.focus()
    selected = next
  }
</script>

<!-- `group` rather than `grid`: the DOM is box-major (each box is its own
     2x3 grid, so the heavier box lines come from the gaps between them),
     which isn't the row-major order ARIA's grid promises. Every cell names
     its own row and column instead. tabindex -1 lets New Puzzle hand focus
     here without selecting a cell. -->
<div
  class="board"
  role="group"
  aria-label="Mini Sudoku board"
  tabindex="-1"
  bind:this={boardEl}
>
  {#each BOXES as box, b (b)}
    <div class="box">
      {#each box as index (index)}
        {@const highlight = highlightOf(game, selected, index)}
        <button
          class="cell"
          class:given={isGiven(game, index)}
          class:entry={game.cells[index] !== null && !isGiven(game, index)}
          class:selected={highlight === 'selected'}
          class:same={highlight === 'same'}
          class:peer={highlight === 'peer'}
          class:conflict={clashes.has(index)}
          tabindex={tabIndexOf(index)}
          aria-label={cellLabel(index)}
          bind:this={cellEls[index]}
          onfocus={() => (selected = index)}
          onclick={() => (selected = index)}
          onkeydown={onCellKey}
        >
          {game.cells[index] ?? ''}
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  /* Sized by the screen's --board-size, so the pad below can match it. */
  .board {
    display: grid;
    /* Three bands of two boxes. Both axes are set, at both nesting levels:
       implicit rows are content-sized, so an empty cell's row would be short
       and grow the moment a digit lands in it. */
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(3, 1fr);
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

  /* A grid item defaults to min-width/min-height: auto and refuses to shrink
     below its content, so a digit could blow out a track. Every item in both
     grids opts out. */
  .box,
  .cell {
    min-width: 0;
    min-height: 0;
  }

  /* No aspect-ratio here: the outer tracks already fix each box, and adding
     it would fight the track distribution. The thin lines between cells are
     lighter than the box lines, so the 2x3 shape reads at a glance. */
  .box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 1px;
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    padding: 0;
    background: var(--game-bg);
    color: var(--game-text);
    /* Derived from the board rather than the viewport, so the digit tracks
       the cell it sits in at every size. */
    font-size: calc(var(--board-size) / 11);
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
     they read the same over the light and dark boards. Strongest last. */
  .cell.peer {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 14%,
      var(--game-bg)
    );
  }

  .cell.same {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 38%,
      var(--game-bg)
    );
  }

  /* The ring carries the selection for anyone who can't separate the tints. */
  .cell.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-grid);
  }

  /* A clash: warning colour plus a wavy underline, so it reads without
     colour, and ", conflicts" in the cell's label for screen readers. */
  .cell.conflict {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  .cell.conflict:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 16%, var(--game-bg));
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* Hover is a nicety only, so it is gated to devices that have it. */
  @media (hover: hover) and (pointer: fine) {
    .cell:not(.selected, .same, .peer, .conflict):hover {
      background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
