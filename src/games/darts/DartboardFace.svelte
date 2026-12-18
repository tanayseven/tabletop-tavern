<!--
  The dartboard itself: the board, the darts in it, a dart in flight and the
  sight. Shared by the local screen and the online one, which each wrap it in
  their own board button.
-->
<script lang="ts">
  import { RING, type Point } from './board'
  import { BANDS, HALF, LABELS, NUMBER_SIZE } from './drawing'
  import type { Dart } from './game'

  let {
    darts,
    flight = null,
    sight = null,
    aimPoint = null,
  }: {
    darts: readonly Dart[]
    /** A dart in the air: where it lands, and how much of its flight is left (1 to 0). */
    flight?: { at: Point; left: number } | null
    sight?: Point | null
    aimPoint?: Point | null
  } = $props()
</script>

<svg viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`} aria-hidden="true">
  <circle class="surround" r={HALF - 4} />
  {#each BANDS as band, i (i)}
    <path class={band.shade} d={band.d} />
  {/each}
  <circle class="ring-b" r={RING.outerBull} />
  <circle class="ring-a" r={RING.bull} />
  {#each LABELS as label (label.n)}
    <text class="number" x={label.x} y={label.y} font-size={NUMBER_SIZE}
      >{label.n}</text
    >
  {/each}

  {#each darts as dart, i (i)}
    <g transform={`translate(${dart.at.x} ${-dart.at.y})`}>
      <circle class="dart" r="8" />
      <text class="dart-number" font-size="11">{i + 1}</text>
    </g>
  {/each}

  {#if flight}
    <circle
      class="flight"
      cx={flight.at.x}
      cy={-flight.at.y}
      r={8 + 30 * flight.left}
    />
  {/if}

  {#if sight && aimPoint}
    <g class="sight" transform={`translate(${sight.x} ${-sight.y})`}>
      <circle class="halo" r="10" />
      <path class="halo" d="M -16 0 H 16 M 0 -16 V 16" />
      <circle r="10" />
      <path d="M -16 0 H 16 M 0 -16 V 16" />
    </g>
    <circle class="aim-dot" cx={aimPoint.x} cy={-aimPoint.y} r="3" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .surround {
    fill: var(--game-grid);
  }

  path {
    stroke: var(--game-grid);
    stroke-width: 0.8;
  }

  .single-light {
    fill: var(--game-bg);
  }

  .single-dark {
    fill: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
  }

  .ring-a {
    fill: var(--game-x);
  }

  .ring-b {
    fill: var(--game-o);
  }

  .number {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .dart {
    fill: var(--game-text);
    stroke: var(--game-bg);
    stroke-width: 2;
  }

  .dart-number {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .flight {
    fill: none;
    stroke: var(--game-text);
    stroke-width: 2.5;
  }

  /* The sight is drawn twice: a wide halo in the background colour under a
     narrow highlight, so it reads on every area of the board in both palettes. */
  .sight circle,
  .sight path {
    fill: none;
    stroke: var(--game-win-highlight);
    stroke-width: 2.5;
  }

  .sight .halo {
    stroke: var(--game-bg);
    stroke-width: 5.5;
  }

  .aim-dot {
    fill: var(--game-win-highlight);
    stroke: var(--game-bg);
    stroke-width: 1.5;
  }
</style>
