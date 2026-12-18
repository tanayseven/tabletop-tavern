<!--
  The board on its own: the lines and the 24 points. Shared by the hot-seat
  and computer game and the online one, which differ only in what a click on
  a point asks for and how each point is described.
-->
<script lang="ts">
  import { COORDS, type Cell } from './game'

  let {
    board,
    selected,
    targets,
    removals,
    last,
    label,
    onpoint,
  }: {
    board: readonly Cell[]
    /** The piece picked up, waiting for a destination. */
    selected: number | null
    /** Where the selected piece may go. */
    targets: readonly number[]
    /** Pieces that may be removed now. */
    removals: readonly number[]
    /** Where the last placement or move landed. */
    last: number | null
    label: (point: number) => string
    onpoint: (point: number) => void
  } = $props()
</script>

<!-- `group` rather than `grid`: the 24 points are scattered over a 7x7
     layout, not rows of cells, and each is a real button in reading
     order, so Tab walks them top-left to bottom-right. -->
<div class="board" role="group" aria-label="Nine Men's Morris board">
  <!-- Absolutely positioned behind the points, so the lines never take
       part in sizing the tracks. -->
  <svg class="lines" viewBox="0 0 7 7" aria-hidden="true">
    {#each [0, 1, 2] as k (k)}
      <rect x={0.5 + k} y={0.5 + k} width={6 - 2 * k} height={6 - 2 * k} />
    {/each}
    <line x1="3.5" y1="0.5" x2="3.5" y2="2.5" />
    <line x1="3.5" y1="4.5" x2="3.5" y2="6.5" />
    <line x1="0.5" y1="3.5" x2="2.5" y2="3.5" />
    <line x1="4.5" y1="3.5" x2="6.5" y2="3.5" />
  </svg>

  {#each COORDS as [column, row], point (point)}
    {@const cell = board[point]}
    <button
      class="point"
      class:selected={point === selected}
      class:target={targets.includes(point)}
      class:last={point === last}
      style:grid-column={column + 1}
      style:grid-row={row + 1}
      aria-label={label(point)}
      onclick={() => onpoint(point)}
    >
      <span
        class="piece"
        class:light={cell === 'light'}
        class:dark={cell === 'dark'}
        aria-hidden="true"
      ></span>
      {#if removals.includes(point)}
        <span class="cross" aria-hidden="true"></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  /* The shared sizing rule, so every board game reasons about one number.
     Each point's button fills one seventh of it: 60px in the 600x900 window,
     about 47px at the 400x600 minimum. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    position: relative;
    display: grid;
    /* Both axes explicit, so no track is ever content-sized. */
    grid-template-columns: repeat(7, 1fr);
    grid-template-rows: repeat(7, 1fr);
    width: var(--board-size);
    aspect-ratio: 1;
    background: var(--game-bg);
    border-radius: 8px;
  }

  .lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .lines rect,
  .lines line {
    fill: none;
    stroke: var(--game-grid);
    stroke-width: 0.06;
  }

  .point {
    position: relative;
    /* A grid item won't shrink below its content by default; a piece, ring or
       cross appearing must never resize a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* An empty point is a small dot where the lines meet. */
  .piece {
    width: 24%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--game-grid);
    transition: background-color 120ms ease;
  }

  /* Light: a hollow ring. Dark: a solid disc. Shape as well as hue tells them
     apart, so the names hold in both palettes and in greyscale. */
  .piece.light {
    width: 70%;
    background: var(--game-bg);
    border: calc(var(--board-size) / 60) solid var(--game-o);
  }

  .piece.dark {
    width: 70%;
    background: var(--game-x);
  }

  /* The last placement or move: a thin outline. */
  .point.last .piece {
    box-shadow:
      0 0 0 2px var(--game-bg),
      0 0 0 4px var(--game-grid);
  }

  /* The selected piece: a thick one, in the highlight colour. */
  .point.selected .piece {
    box-shadow:
      0 0 0 3px var(--game-bg),
      0 0 0 7px var(--game-win-highlight);
  }

  /* A legal destination: a dashed ring round the empty point. */
  .point.target::after {
    content: '';
    position: absolute;
    width: 52%;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 3px dashed var(--game-win-highlight);
  }

  /* A piece that may be removed: a cross over it, edged in the board colour
     so it reads on a Dark disc and a Light ring alike. */
  .cross {
    position: absolute;
    width: 56%;
    aspect-ratio: 1;
    pointer-events: none;
  }

  .cross::before,
  .cross::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 100%;
    height: 18%;
    border-radius: 2px;
    background: var(--game-win-highlight);
    box-shadow: 0 0 0 2px var(--game-bg);
    transform: translate(-50%, -50%) rotate(45deg);
  }

  .cross::after {
    transform: translate(-50%, -50%) rotate(-45deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .piece {
      transition: none;
    }
  }
</style>
