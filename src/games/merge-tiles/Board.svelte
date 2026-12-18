<!--
  The Merge Tiles board, shared by the local and online screens: it draws the
  tiles and reads swipes on itself, handing each one on as a direction.
-->
<script lang="ts">
  import {
    isDeep,
    shadeOf,
    SIZE,
    swipeDirection,
    TARGET,
    where,
    type Cell,
    type Direction,
  } from './game'

  let {
    cells,
    spawned,
    merged,
    onswipe,
    boardEl = $bindable(null),
  }: {
    cells: readonly Cell[]
    /** The tile that appeared after the last move: the dashed ring. */
    spawned: number | null
    /** Tiles made by a merge on the last move: the solid ring. */
    merged: readonly number[]
    onswipe: (direction: Direction) => void
    boardEl?: HTMLElement | null
  } = $props()

  /** A swipe shorter than this fraction of a cell is a tap. */
  const SWIPE_FRACTION = 1 / 5

  // --- Swipe ----------------------------------------------------------------
  // Plain variables rather than state: none of this is ever drawn.
  let swipeStart: { id: number; x: number; y: number } | null = null

  function pointerDown(event: PointerEvent) {
    swipeStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function pointerUp(event: PointerEvent) {
    if (swipeStart === null || swipeStart.id !== event.pointerId) return
    const dx = event.clientX - swipeStart.x
    const dy = event.clientY - swipeStart.y
    swipeStart = null
    const cell = (boardEl?.clientWidth ?? 0) / SIZE
    const direction = swipeDirection(dx, dy, cell * SWIPE_FRACTION)
    if (direction !== null) onswipe(direction)
  }

  function pointerCancel() {
    swipeStart = null
  }

  // --- Drawing --------------------------------------------------------------
  function cellLabel(index: number, cell: Cell): string {
    const place = where(index).replace(/^r/, 'R')
    if (cell === null) return `${place}: empty`
    let label = `${place}: ${cell}`
    if (spawned === index) label += ', new'
    if (merged.includes(index)) label += ', just merged'
    return label
  }

  /**
   * The number's size as a fraction of the cell, stepping down with its digit
   * count so that even a six-digit tile fits on one line in the smallest cell.
   */
  function textScale(cell: number): number {
    const SCALE = [0.5, 0.5, 0.44, 0.36, 0.28, 0.23, 0.19]
    return SCALE[Math.min(String(cell).length, SCALE.length - 1)]
  }
</script>

<!-- `group` rather than `grid`, as in the other games: sixteen cells in one
     flat list, which ARIA's grid/row/gridcell model doesn't describe. The
     cells aren't controls -- the tiles move together, never one at a time --
     so each is an image whose label says what it holds. -->
<div
  class="board"
  role="group"
  aria-label="Merge Tiles board"
  bind:this={boardEl}
  onpointerdown={pointerDown}
  onpointerup={pointerUp}
  onpointercancel={pointerCancel}
>
  {#each cells as cell, index (index)}
    <div
      class="cell"
      class:tile={cell !== null}
      class:deep={cell !== null && isDeep(cell)}
      class:target={cell !== null && cell >= TARGET}
      class:new={spawned === index}
      class:merged={merged.includes(index)}
      style:--shade={cell === null ? undefined : `${shadeOf(cell)}%`}
      style:--scale={cell === null ? undefined : textScale(cell)}
      role="img"
      aria-label={cellLabel(index, cell)}
    >
      {cell ?? ''}
    </div>
  {/each}
</div>

<style>
  /* The shared sizing rule, from the screen's --board-size. Sixteen cells in
     it are the largest in the app: about 95px at the 420px cap and 72px at
     the 400x600 minimum. */
  .board {
    display: grid;
    /* Both axes, so an empty row can't be shorter than one holding a tile. */
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: 8px;
    padding: 8px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
    /* The board reads its own swipes; the browser must not scroll or zoom on
       them, and a drag must not select the numbers. */
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }

  .cell {
    /* Grid items refuse to shrink below their content by default; a long
       number would then blow out a track and un-square the board. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    white-space: nowrap;
    background: var(--game-bg);
    color: var(--game-text);
    /* The cell's own width: the board less its padding and three gaps. */
    font-size: calc((var(--board-size) - 40px) / 4 * var(--scale, 0.5));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  /* Tiles deepen towards the grid colour as they grow, which darkens them in
     the light palette and lightens them in the dark one -- either way away from
     the empty cells. Mixed rather than faded, so the step reads the same in
     both. The number is what carries the meaning; the shade only helps. */
  .cell.tile {
    background: color-mix(
      in srgb,
      var(--game-grid) var(--shade),
      var(--game-bg)
    );
    /* A frame, so even the palest tile reads as a tile and not a gap. */
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  /* Past the middle of the range the board colour is the ink that contrasts. */
  .cell.deep {
    color: var(--game-bg);
  }

  .cell.target {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  /* The two marks are shapes, not tints, in the tile's own ink, so each
     contrasts with whatever shade it sits on in either palette. */
  .cell.new {
    outline: 3px dashed currentColor;
    outline-offset: -8px;
  }

  .cell.merged {
    outline: 3px solid currentColor;
    outline-offset: -8px;
  }
</style>
