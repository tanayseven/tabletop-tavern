<!--
  The 9x9 board with its cage outlines and totals, shared by the local puzzle
  and the online one. Clicking or focusing a cell selects it, and the arrow
  keys move the selection while the board has focus. What a digit does to the
  selected cell is the screen's business, not the board's.
-->
<script lang="ts">
  import {
    badCages,
    cageOfCell,
    clashes,
    describeCell,
    directionForKey,
    highlight,
    isCageHead,
    move,
    outline,
    valueAt,
    type Game,
  } from './game'
  import { BOX, SIZE } from './grid'

  let {
    game,
    building = false,
    selected = $bindable(null),
    boardEl = $bindable(),
  }: {
    /** Null while a puzzle is being built: the board stays, empty. */
    game: Game | null
    building?: boolean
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

  /** True when `cell`'s side faces the next box, across the heavier line. */
  function onBoxEdge(cell: number, side: 'top' | 'bottom' | 'left' | 'right') {
    const r = Math.floor(cell / SIZE) % BOX
    const c = (cell % SIZE) % BOX
    if (side === 'top') return r === 0
    if (side === 'bottom') return r === BOX - 1
    if (side === 'left') return c === 0
    return c === BOX - 1
  }

  const cellEls: HTMLButtonElement[] = []
  const clashing = $derived(game ? clashes(game) : new Set<number>())
  const failing = $derived(game ? badCages(game) : new Set<number>())

  /** The board's single tab stop: the selected cell, or the first one. */
  const tabStop = $derived(selected ?? 0)

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return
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
     without selecting a cell. The board is always there, empty while a
     puzzle is built, so its space never moves. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  role="group"
  aria-label="Killer Sudoku board"
  aria-busy={building}
  tabindex="-1"
  bind:this={boardEl}
  {onkeydown}
>
  {#if game}
    {#each BOXES as cells, box (box)}
      <div class="box">
        {#each cells as cell (cell)}
          {@const value = valueAt(game, cell)}
          {@const lit = highlight(game, selected, cell)}
          {@const sides = outline(game, cell)}
          {@const bad = failing.has(game.cageOf[cell])}
          <button
            bind:this={cellEls[cell]}
            class="cell"
            class:selected={lit === 'selected'}
            class:same={lit === 'same'}
            class:in-cage={lit === 'cage'}
            class:peer={lit === 'peer'}
            class:clash={clashing.has(cell)}
            tabindex={cell === tabStop ? 0 : -1}
            aria-label={describeCell(game, cell, clashing, failing)}
            onfocus={() => (selected = cell)}
            onclick={() => (selected = cell)}
          >
            <!-- The outline: drawn just inside the cell on the sides that
                 meet another cage, and reaching across the line to its
                 neighbour where the cage carries on. -->
            <span
              class="edge"
              class:t={sides.top}
              class:b={sides.bottom}
              class:l={sides.left}
              class:r={sides.right}
              class:join-t={!sides.top}
              class:join-b={!sides.bottom}
              class:join-l={!sides.left}
              class:join-r={!sides.right}
              class:wide-t={!sides.top && onBoxEdge(cell, 'top')}
              class:wide-b={!sides.bottom && onBoxEdge(cell, 'bottom')}
              class:wide-l={!sides.left && onBoxEdge(cell, 'left')}
              class:wide-r={!sides.right && onBoxEdge(cell, 'right')}
              class:bad
              aria-hidden="true"
            ></span>
            {#if isCageHead(game, cell)}
              <span class="total" class:bad aria-hidden="true"
                >{cageOfCell(game, cell).total}</span
              >
            {/if}
            <span class="digit" aria-hidden="true">{value ?? ''}</span>
          </button>
        {/each}
      </div>
    {/each}
  {/if}
</div>

<style>
  .board {
    /* The dashed cage outline, and the warning colour a cage turns when it
       does not add up. Mixed from the palette, never new colours. */
    --cage-line: color-mix(in srgb, var(--game-text) 75%, var(--game-bg));
    --cage-inset: 3px;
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
    /* The outline and total are laid over the cell, absolutely, so neither
       ever takes part in sizing it. */
    position: relative;
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-o);
    /* Sized with the board, not the window, so the digit tracks its cell. */
    font-size: calc(var(--board-size) / 17);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Centred, and a little low, to stay clear of the total in the corner. */
  .digit {
    position: relative;
    top: 0.1em;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. The cage tint sits
     between the row/column/box tint and the same-digit highlight. */
  .cell.peer {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .cell.in-cage {
    background: color-mix(in srgb, var(--game-grid) 20%, var(--game-bg));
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
  }

  .cell.clash .digit {
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  /* Same-digit outranks the clash tint, so selecting one of a clashing pair
     still lights its partner; the partner keeps its colour and underline. */
  .cell.clash:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  /* The cage outline: dashed, set just inside the cell so it never hides the
     solid cell and box lines, drawn only on sides facing another cage. Where
     the cage carries on, the box reaches across the line to meet its
     neighbour's, so the dashes run unbroken along the cage. */
  .edge {
    position: absolute;
    inset: var(--cage-inset);
    pointer-events: none;
    border: 0 dashed var(--cage-line);
  }

  .edge.t {
    border-top-width: 1.5px;
  }

  .edge.b {
    border-bottom-width: 1.5px;
  }

  .edge.l {
    border-left-width: 1.5px;
  }

  .edge.r {
    border-right-width: 1.5px;
  }

  .edge.join-t {
    top: -1px;
  }

  .edge.join-b {
    bottom: -1px;
  }

  .edge.join-l {
    left: -1px;
  }

  .edge.join-r {
    right: -1px;
  }

  /* Across the heavier box line the gap is wider. */
  .edge.wide-t {
    top: -2px;
  }

  .edge.wide-b {
    bottom: -2px;
  }

  .edge.wide-l {
    left: -2px;
  }

  .edge.wide-r {
    right: -2px;
  }

  /* A cage that does not add up: the dashes turn solid and heavier, in the
     warning colour, so the change reads by shape and not colour alone. */
  .edge.bad {
    border-style: solid;
    border-color: var(--game-x);
  }

  .edge.bad.t {
    border-top-width: 2.5px;
  }

  .edge.bad.b {
    border-bottom-width: 2.5px;
  }

  .edge.bad.l {
    border-left-width: 2.5px;
  }

  .edge.bad.r {
    border-right-width: 2.5px;
  }

  /* The total sits in the top-left corner on the cell's own background, so
     the outline breaks around it rather than running through it. Sized with
     the board, but never below about 9px. */
  .total {
    position: absolute;
    top: 1px;
    left: 1px;
    padding: 0 1px;
    background: inherit;
    color: var(--game-text);
    font-size: max(9px, calc(var(--board-size) / 40));
    font-weight: 700;
    line-height: 1.1;
    pointer-events: none;
  }

  .total.bad {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-underline-offset: 0.15em;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
