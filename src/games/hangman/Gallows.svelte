<!--
  The drawing: the frame from the start and one part per wrong guess. Shared
  by the local and online screens.
-->
<script lang="ts">
  import { MAX_MISSES } from './game'

  let { misses }: { misses: number } = $props()
</script>

<svg
  class="figure"
  viewBox="0 0 120 140"
  role="img"
  aria-label={`Drawing: ${misses} of ${MAX_MISSES} parts`}
>
  <!-- The frame is there from the start; it is not one of the parts. -->
  <g class="frame">
    <line x1="8" y1="132" x2="70" y2="132" />
    <line x1="28" y1="132" x2="28" y2="8" />
    <line x1="28" y1="8" x2="84" y2="8" />
    <line x1="84" y1="8" x2="84" y2="26" />
  </g>
  <g class="parts">
    {#if misses > 0}<circle cx="84" cy="38" r="12" />{/if}
    {#if misses > 1}<line x1="84" y1="50" x2="84" y2="90" />{/if}
    {#if misses > 2}<line x1="84" y1="60" x2="68" y2="78" />{/if}
    {#if misses > 3}<line x1="84" y1="60" x2="100" y2="78" />{/if}
    {#if misses > 4}<line x1="84" y1="90" x2="70" y2="116" />{/if}
    {#if misses > 5}<line x1="84" y1="90" x2="98" y2="116" />{/if}
  </g>
</svg>

<style>
  /* The one thing that gives way first: whatever height is left after the
     fixed parts, between a small but legible figure and 200px. The 500px is
     everything else on the screen at the 400x600 minimum -- header, status,
     tally, category, count, word, four key rows, the end-of-round row and the
     gaps -- so the figure is 100px there and 200px in the default window. */
  .figure {
    display: block;
    align-self: center;
    height: clamp(80px, calc(100vh - 500px), 200px);
    aspect-ratio: 120 / 140;
  }

  .figure line,
  .figure circle {
    fill: none;
    stroke-width: 4;
    stroke-linecap: round;
  }

  .frame {
    stroke: var(--game-grid);
  }

  .parts {
    stroke: var(--game-x);
  }
</style>
