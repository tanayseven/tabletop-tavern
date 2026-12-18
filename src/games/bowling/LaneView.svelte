<!--
  The lane seen from above: pins, ball, aim line and the pin indicator.
  Shared by the local game and the online one; it only draws what it is given.
  Anything passed as children is laid over the lane (the pause screen).
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import {
    BALL_R,
    BOARD,
    boardX,
    DOWN_R,
    GUTTER,
    HEAD_Y,
    LANE_HALF,
    PIN_R,
    PIN_SPOTS,
    PIT_Y,
    type Pin,
    type PinId,
  } from './lane'

  let {
    pins,
    ball,
    aim,
    indicated,
    children,
  }: {
    pins: readonly Pin[]
    /** `null` hides the ball. */
    ball: { x: number; y: number } | null
    /** The aim line from the foul line, or `null` for none. */
    aim: { board: number; angle: number } | null
    /** The pins the indicator shows as standing. */
    indicated: readonly PinId[]
    children?: Snippet
  } = $props()

  // The lane is an SVG in lane units: crisp at any pixel density, and drawn
  // only from the game palette. 155 units square, foul line near the bottom.

  const VIEW = 155
  const X = (x: number) => VIEW / 2 + x
  const Y = (y: number) => VIEW - 10 - y
  const ARROWS = [-3, -2, -1, 0, 1, 2, 3]

  /** A fallen pin lies along the way it is sliding. */
  function lieAngle(p: Pin): number {
    if (p.vx === 0 && p.vy === 0) return 90
    return (Math.atan2(-p.vy, p.vx) * 180) / Math.PI
  }

  const aimEnd = $derived(
    aim
      ? {
          x: boardX(aim.board) + Math.tan((aim.angle * Math.PI) / 180) * HEAD_Y,
          y: HEAD_Y,
        }
      : null,
  )

  // The pin indicator, in the margin to the right of the lane.
  const IND_R = 4.3
  const IND_GAP = IND_R * 2.5
  const IND_X = (X(LANE_HALF + GUTTER) + VIEW) / 2
  const IND_Y = VIEW * 0.14
  const indicator = PIN_SPOTS.map((s) => ({
    id: s.id,
    x: IND_X + (s.x / 12) * IND_GAP,
    y: IND_Y + (3 - s.row) * IND_GAP * 0.87,
  }))
</script>

<div class="lane-box">
  <svg
    class="lane"
    viewBox={`0 0 ${VIEW} ${VIEW}`}
    role="img"
    aria-label="Bowling lane"
  >
    <rect class="surface" x="0" y="0" width={VIEW} height={VIEW} />
    <rect
      class="gutter"
      x={X(-LANE_HALF - GUTTER)}
      y="0"
      width={2 * (LANE_HALF + GUTTER)}
      height={VIEW}
    />
    <rect
      class="deck"
      x={X(-LANE_HALF)}
      y={Y(PIT_Y)}
      width={2 * LANE_HALF}
      height={PIT_Y + 10}
    />
    <line
      class="foul"
      x1={X(-LANE_HALF)}
      y1={Y(0)}
      x2={X(LANE_HALF)}
      y2={Y(0)}
    />
    {#each ARROWS as k (k)}
      {@const ax = X(k * 5 * BOARD)}
      {@const ay = Y(36 - Math.abs(k) * 3)}
      <path
        class="arrow"
        d={`M${ax} ${ay - 3} L${ax - 1.5} ${ay + 1.5} L${ax + 1.5} ${ay + 1.5} Z`}
      />
    {/each}

    {#each pins as p (p.id)}
      {#if p.state === 'standing'}
        <circle class="pin" cx={X(p.x)} cy={Y(p.y)} r={PIN_R} />
        <circle class="stripe" cx={X(p.x)} cy={Y(p.y)} r={PIN_R * 0.55} />
      {:else if p.state === 'down'}
        <ellipse
          class="pin-down"
          cx={X(p.x)}
          cy={Y(p.y)}
          rx={DOWN_R * 1.6}
          ry={PIN_R * 0.8}
          transform={`rotate(${lieAngle(p)} ${X(p.x)} ${Y(p.y)})`}
        />
      {/if}
    {/each}

    {#if aim && aimEnd}
      <line
        class="aim"
        x1={X(boardX(aim.board))}
        y1={Y(0)}
        x2={X(aimEnd.x)}
        y2={Y(aimEnd.y)}
      />
    {/if}
    {#if ball}
      <circle class="ball" cx={X(ball.x)} cy={Y(ball.y)} r={BALL_R} />
    {/if}

    <g class="indicator" aria-hidden="true">
      {#each indicator as s (s.id)}
        {#if indicated.includes(s.id)}
          <circle class="ind-up" cx={s.x} cy={s.y} r={IND_R} />
          <text class="ind-num" x={s.x} y={s.y}>{s.id}</text>
        {:else}
          <circle class="ind-down" cx={s.x} cy={s.y} r={IND_R} />
        {/if}
      {/each}
    </g>
  </svg>

  {@render children?.()}
</div>

<style>
  .lane-box {
    position: relative;
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
  }

  .lane {
    display: block;
    width: 100%;
    height: 100%;
  }

  .surface {
    fill: var(--game-bg);
  }

  .gutter {
    fill: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
  }

  .deck {
    fill: color-mix(in srgb, var(--game-win-highlight) 22%, var(--game-bg));
    stroke: var(--game-grid);
    stroke-width: 0.4;
  }

  .foul {
    stroke: var(--game-grid);
    stroke-width: 0.8;
  }

  .arrow {
    fill: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  .pin {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 0.4;
  }

  .stripe {
    fill: none;
    stroke: var(--game-x);
    stroke-width: 0.4;
  }

  .pin-down {
    fill: color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
    stroke: var(--game-grid);
    stroke-width: 0.3;
  }

  .aim {
    stroke: var(--game-x);
    stroke-width: 0.8;
    stroke-dasharray: 2.4 2;
  }

  .ball {
    fill: var(--game-o);
    stroke: var(--game-text);
    stroke-width: 0.6;
  }

  .ind-up {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 0.6;
  }

  .ind-down {
    fill: none;
    stroke: var(--game-grid);
    stroke-width: 0.6;
    stroke-dasharray: 1 1.2;
  }

  .ind-num {
    fill: var(--game-text);
    font-size: 4.6px;
    font-weight: 600;
    text-anchor: middle;
    dominant-baseline: central;
  }
</style>
