<script lang="ts">
  import { strikeThrough, type Line } from './grid3'

  /**
   * A stroke over the three cells of a winning line. Place it as a direct
   * child of a 3x3 grid that has both axes explicit and `position: relative`:
   * it is absolutely positioned onto the grid's own cell area (padding
   * excluded), so it never takes part in auto-placement or track sizing.
   *
   * `weight` is the stroke width in cells, so it scales with the board.
   */
  let { line, weight = 0.08 }: { line: Line; weight?: number } = $props()

  const s = $derived(strikeThrough(line))
</script>

<svg class="strike" viewBox="0 0 3 3" aria-hidden="true" focusable="false">
  <line
    x1={s.x1}
    y1={s.y1}
    x2={s.x2}
    y2={s.y2}
    pathLength="1"
    stroke-width={weight}
  />
</svg>

<style>
  .strike {
    position: absolute;
    /* An absolutely positioned grid child takes its grid area as the
       containing block, so this covers exactly the nine cells. */
    grid-area: 1 / 1 / 4 / 4;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  line {
    stroke: var(--game-win-highlight);
    stroke-linecap: round;
    /* Drawn on from the first cell to the last. */
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    animation: draw 300ms ease-out forwards;
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    line {
      animation: none;
      stroke-dashoffset: 0;
    }
  }
</style>
