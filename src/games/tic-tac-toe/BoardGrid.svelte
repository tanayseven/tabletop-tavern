<!--
  The 3x3 board on its own: shared by the hot-seat/computer game and the online
  one, which differ only in who decides that a cell can be taken.
-->
<script lang="ts">
  import StrikeThrough from '../shared/StrikeThrough.svelte'
  import type { Cell, Line } from './board'

  let {
    cells,
    line,
    disabled,
    ontake,
  }: {
    cells: readonly Cell[]
    line: Line | null
    disabled: (index: number) => boolean
    ontake: (index: number) => void
  } = $props()
</script>

<div class="board" role="grid" aria-label="Tic Tac Toe board">
  {#each cells as cell, index (index)}
    <button
      class="cell"
      class:x={cell === 'X'}
      class:o={cell === 'O'}
      class:winning={line?.includes(index)}
      disabled={disabled(index)}
      aria-label={`Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}${cell ? `: ${cell}` : ': empty'}`}
      onclick={() => ontake(index)}
    >
      {cell ?? ''}
    </button>
  {/each}
  {#if line}
    <StrikeThrough {line} weight={0.07} />
  {/if}
</div>

<style>
  .board {
    /* Anchors the strike-through drawn over a winning line. */
    position: relative;
    display: grid;
    /* Both axes are explicit. Leaving the rows implicit makes them content-sized,
       so an empty cell's row is short and grows the moment a mark lands in it. */
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 8px;
    /* The grid lines are the board showing through the gaps, so the container
       carries --game-grid and the cells sit on top of it. The padding extends
       the same colour around the outside as a frame. Both are inside the
       border-box, so neither changes the square. */
    padding: 8px;
    background: var(--game-grid);
    /* Square, and never taller than the space available -- which is what keeps
       the whole board visible in a phone's landscape orientation. */
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: clamp(2rem, 12vw, 4rem);
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* The marks differ in hue *and* lightness, so they stay apart for a
     red-green colour-blind player and in greyscale. */
  .cell.x {
    color: var(--game-x);
  }

  .cell.o {
    color: var(--game-o);
  }

  /* Towards the grid colour, which lightens the cell in dark mode and darkens
     it in light mode -- either way it reads as a hover. */
  .cell:hover:not(:disabled) {
    background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
  }

  .cell:disabled {
    cursor: default;
  }

  /* A ring at full strength with only a wash behind it. A solid highlight fill
     would drop the mark on top of it below a readable contrast, and the mark is
     the thing the player is looking at. */
  .cell.winning {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 18%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 4px var(--game-win-highlight);
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
