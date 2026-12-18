<!--
  The Fifteen Puzzle's board, shared by the local and online screens. It draws
  the tiles and turns taps and arrow keys into requests; the screen around it
  decides what they do.
-->
<script lang="ts">
  import { canSlide, columnOf, rowOf, type Cell, type Direction } from './game'

  let {
    tiles,
    solved,
    locked = false,
    ontap,
    onarrow,
    boardEl = $bindable(null),
  }: {
    tiles: readonly Cell[]
    solved: boolean
    /** No tile can be moved: the board is finished or only being watched. */
    locked?: boolean
    ontap: (index: number) => void
    onarrow: (direction: Direction) => void
    boardEl?: HTMLElement | null
  } = $props()

  const ARROWS: Record<string, Direction> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
  }

  function keyDown(event: KeyboardEvent) {
    const direction = ARROWS[event.key]
    if (!direction) return
    // Never scroll the page, even when the arrow has nothing to move.
    event.preventDefault()
    onarrow(direction)
  }

  function label(index: number): string {
    const tile = tiles[index]
    const where = `row ${rowOf(index) + 1}, column ${columnOf(index) + 1}`
    if (tile === null) return `Empty space, ${where}`
    const slidable = !solved && !locked && canSlide(tiles, index)
    return `Tile ${tile}, ${where}${slidable ? ', can slide' : ''}`
  }
</script>

<!-- `group` rather than `grid`, as in Advanced Tic Tac Toe: the tiles are
     plain buttons in one flat list, which ARIA's grid model doesn't
     describe. Every tile is its own Tab stop. The board itself takes focus
     only by a click on its frame (tabindex -1), so the arrow keys work from
     there as well as from any tile; the listener catches what bubbles up.
     Cells are keyed by position, not by tile, so a focused cell is never
     torn down when its tile slides away. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  class:solved
  role="group"
  aria-label="Fifteen Puzzle board. Arrow keys slide a tile into the space."
  tabindex="-1"
  bind:this={boardEl}
  onkeydown={keyDown}
>
  {#each tiles as tile, index (index)}
    <!-- The space is a button too, never swapped for another element, so
         focus on a tile survives it sliding away. It is out of the Tab
         order and announced as unavailable, and tapping it does nothing. -->
    <button
      class="tile"
      class:space={tile === null}
      tabindex={tile === null ? -1 : 0}
      aria-disabled={tile === null || locked ? 'true' : undefined}
      aria-label={label(index)}
      onclick={() => ontap(index)}
    >
      {tile ?? ''}
    </button>
  {/each}
</div>

<style>
  /* The shared sizing rule. Sixteen tiles in it make the roomiest board in
     the app: about 100px a tile at the 420px cap, 78px at 400x600. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes, so no row or column ever resizes as the space moves. */
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: 6px;
    padding: 6px;
    background: var(--game-grid);
    border-radius: 8px;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .board:focus-visible {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: 3px;
  }

  /* The face is the board colour warmed a little towards the highlight, so a
     tile reads as a raised piece rather than a hole in the frame. */
  .tile {
    /* Grid items refuse to shrink below their content by default; a two-digit
       number would then blow out a track and un-square the board. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 0;
    border: 2px solid var(--game-grid);
    border-radius: 6px;
    background: color-mix(
      in srgb,
      var(--game-bg) 78%,
      var(--game-win-highlight)
    );
    color: var(--game-text);
    /* Sized with the tile, not the window, so "15" fits at any size. */
    font-size: calc(var(--board-size) / 4 * 0.42);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tile:focus-visible {
    outline: 3px solid var(--game-text);
    outline-offset: -6px;
  }

  /* Sunken, blank and dashed: the space differs from a tile by shape and
     content as well as colour. */
  .tile.space {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    border: 2px dashed var(--game-bg);
    box-shadow: inset 0 3px 6px
      color-mix(in srgb, var(--game-grid) 60%, transparent);
    cursor: default;
  }

  /* The "home" colour, backed up by the status line saying so in words. */
  .board.solved .tile:not(.space) {
    background: color-mix(
      in srgb,
      var(--game-bg) 55%,
      var(--game-win-highlight)
    );
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .tile {
      transition: none;
    }
  }
</style>
