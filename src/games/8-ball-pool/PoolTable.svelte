<!--
  The pool table as drawn: rails, felt, pockets, the aim line and the balls.
  It holds no game state; the local screen and the online screen both feed it
  and handle its pointer and key events. Its width comes from the parent's
  --table-width.
-->
<script module lang="ts">
  /** Rail width around the felt, in table inches. */
  export const RAIL = 3.5
</script>

<script lang="ts">
  import { groupOf } from './game'
  import {
    aimEnd,
    BALL_RADIUS,
    FOOT_SPOT,
    HEAD_STRING,
    LENGTH,
    POCKETS,
    WIDTH,
    type Ball,
    type Drop,
    type Vec,
  } from './table'

  let {
    svg = $bindable(null),
    balls,
    drops,
    aim,
    showAim,
    called,
    /** Ring the cue ball: it is being placed by hand. */
    placing,
    label,
    onpointerdown,
    onpointermove,
    onpointerup,
    onpointercancel,
    onkeydown,
  }: {
    svg?: SVGSVGElement | null
    balls: readonly Ball[]
    drops: readonly Drop[]
    aim: Vec
    showAim: boolean
    called: number | null
    placing: boolean
    label: string
    onpointerdown?: (event: PointerEvent) => void
    onpointermove?: (event: PointerEvent) => void
    onpointerup?: (event: PointerEvent) => void
    onpointercancel?: (event: PointerEvent) => void
    onkeydown?: (event: KeyboardEvent) => void
  } = $props()

  const cue = $derived(balls[0])
  const aimLine = $derived(aimEnd(balls, cue, aim))

  function ballClass(id: number): string {
    const g = groupOf(id)
    return g === 'cue' ? 'cue' : g === 'eight' ? 'eight' : g
  }

  function ballLabel(b: Ball): string {
    if (b.id === 0) return 'Cue ball'
    return `${b.id} ball, ${ballClass(b.id) === 'eight' ? 'the 8' : ballClass(b.id).slice(0, -1)}`
  }
</script>

<!-- The table takes focus for the keyboard controls; every one of them
     also has a visible button beside it. "application" is the right role for
     a surface that handles its own keys, but Svelte's checker doesn't
     count it as interactive. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<svg
  bind:this={svg}
  class="table"
  class:placing
  viewBox={`${-RAIL} ${-RAIL} ${WIDTH + 2 * RAIL} ${LENGTH + 2 * RAIL}`}
  role="application"
  aria-label={label}
  tabindex="0"
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  {onpointercancel}
  {onkeydown}
>
  <defs>
    <clipPath id="pool-ball-clip">
      <circle r={BALL_RADIUS} />
    </clipPath>
  </defs>
  <rect
    class="rail"
    x={-RAIL}
    y={-RAIL}
    width={WIDTH + 2 * RAIL}
    height={LENGTH + 2 * RAIL}
    rx="1.5"
  />
  <rect class="felt" x="0" y="0" width={WIDTH} height={LENGTH} />
  <line
    class="head-string"
    x1="0"
    y1={HEAD_STRING}
    x2={WIDTH}
    y2={HEAD_STRING}
  />
  <circle class="spot" cx={FOOT_SPOT.x} cy={FOOT_SPOT.y} r="0.35" />

  {#each POCKETS as pocket, i (i)}
    <circle class="pocket" cx={pocket.x} cy={pocket.y} r={pocket.r} />
    {#if called === i}
      <circle class="called" cx={pocket.x} cy={pocket.y} r={pocket.r + 0.6} />
      <text
        class="called-label"
        x={pocket.x === 0 ? 4.5 : pocket.x === WIDTH ? WIDTH - 4.5 : pocket.x}
        y={pocket.y === 0 ? 4.5 : pocket.y === LENGTH ? LENGTH - 4.5 : pocket.y}
      >
        8
      </text>
    {/if}
  {/each}

  {#if showAim}
    <line class="aim" x1={cue.x} y1={cue.y} x2={aimLine.x} y2={aimLine.y} />
    {#if aimLine.ball !== null}
      <circle class="ghost" cx={aimLine.x} cy={aimLine.y} r={BALL_RADIUS} />
    {/if}
  {/if}

  {#each drops as drop (drop.id)}
    {@const p = POCKETS[drop.pocket]}
    <g transform={`translate(${p.x} ${p.y})`}>
      <g class="sinking">
        <circle class={`ball ${ballClass(drop.id)}`} r={BALL_RADIUS} />
      </g>
    </g>
  {/each}

  {#each balls as b (b.id)}
    {#if !b.down}
      <g
        class="ball-group"
        transform={`translate(${b.x} ${b.y})`}
        aria-label={ballLabel(b)}
        role="img"
      >
        <circle class={`ball ${ballClass(b.id)}`} r={BALL_RADIUS} />
        {#if groupOf(b.id) === 'stripes'}
          <rect
            class="band"
            clip-path="url(#pool-ball-clip)"
            x={-BALL_RADIUS}
            y={-BALL_RADIUS * 0.55}
            width={BALL_RADIUS * 2}
            height={BALL_RADIUS * 1.1}
          />
        {/if}
        <circle class="edge" r={BALL_RADIUS} />
        {#if b.id !== 0}
          <circle class="number-disc" r={BALL_RADIUS * 0.55} />
          <text class="number" y="0.05">{b.id}</text>
        {/if}
      </g>
    {/if}
  {/each}

  {#if showAim && placing}
    <circle class="in-hand" cx={cue.x} cy={cue.y} r={BALL_RADIUS + 0.8} />
  {/if}
</svg>

<style>
  /* The felt, cushions, pockets and balls are mixed from the game palette, so
     both themes work without a colour of their own. Solids and stripes differ
     by shape (a full colour against a band) and by number, never by colour
     alone. */
  .table {
    --felt: color-mix(in srgb, var(--game-o) 70%, var(--game-bg));
    --rail: color-mix(in srgb, var(--game-x) 55%, var(--game-grid));
    --pocket: color-mix(in srgb, var(--game-text) 80%, var(--game-grid));
    --ball-cue: var(--game-bg);
    --ball-solid: var(--game-x);
    --ball-stripe: var(--game-win-highlight);
    --ball-eight: var(--game-text);
    --aim-line: var(--game-bg);
    --win: var(--game-win-highlight);

    display: block;
    width: var(--table-width);
    aspect-ratio: 57 / 107;
    flex: none;
    touch-action: none;
    cursor: crosshair;
  }

  .table.placing {
    cursor: pointer;
  }

  .rail {
    fill: var(--rail);
  }

  .felt {
    fill: var(--felt);
  }

  /* Mixed towards the felt rather than faded with opacity, so the markings
     read the same in both palettes. */
  .head-string {
    stroke: color-mix(in srgb, var(--aim-line) 60%, var(--felt));
    stroke-width: 0.2;
    stroke-dasharray: 1 1;
  }

  .spot {
    fill: color-mix(in srgb, var(--aim-line) 60%, var(--felt));
  }

  .pocket {
    fill: var(--pocket);
  }

  .called {
    fill: none;
    stroke: var(--win);
    stroke-width: 0.6;
  }

  .called-label {
    fill: var(--win);
    font-size: 2.6px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .aim {
    stroke: var(--aim-line);
    stroke-width: 0.25;
    stroke-dasharray: 0.8 0.6;
  }

  .ghost {
    fill: none;
    stroke: var(--aim-line);
    stroke-width: 0.25;
  }

  .ball.cue,
  .ball.stripes {
    fill: var(--ball-cue);
  }

  .ball.solids {
    fill: var(--ball-solid);
  }

  .ball.eight {
    fill: var(--ball-eight);
  }

  .band {
    fill: var(--ball-stripe);
  }

  .edge {
    fill: none;
    stroke: var(--game-text);
    stroke-width: 0.12;
  }

  .number-disc {
    fill: var(--ball-cue);
  }

  .number {
    fill: var(--game-text);
    font-size: 0.9px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .in-hand {
    fill: none;
    stroke: var(--win);
    stroke-width: 0.3;
    stroke-dasharray: 0.6 0.4;
  }

  /* A ball shrinking into its pocket. Decoration only: reduced motion drops
     it, and the ball simply vanishes. */
  .sinking {
    animation: sink 250ms ease-in forwards;
  }

  @keyframes sink {
    from {
      transform: scale(1);
    }
    to {
      transform: scale(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sinking {
      display: none;
    }
  }
</style>
