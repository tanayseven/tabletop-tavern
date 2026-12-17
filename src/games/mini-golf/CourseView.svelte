<!--
  The course as seen from above: one hole's turf, hazards, walls, gates, cup,
  the ball and its aim line. Shared by the one-device screen and the online
  one; everything it draws comes in through its props.
-->
<script lang="ts">
  import { COURSE_SIZE, type Hole, type Point } from './course'
  import { BALL_R, CUP_R, type GatePosition } from './physics'

  /** The aim line, from the ball to the end its direction and power set. */
  export interface AimLine {
    x1: number
    y1: number
    x2: number
    y2: number
  }

  let {
    hole,
    gates,
    ball,
    aim,
    trail,
    ripple,
    drawKey,
    label,
    svg = $bindable(null),
    onkeydown,
    onpointerdown,
    onpointermove,
    onpointerup,
    onpointercancel,
  }: {
    hole: Hole
    gates: readonly GatePosition[]
    /** `null` once the round is over. */
    ball: Point | null
    /** `null` unless someone may strike now. */
    aim: AimLine | null
    trail: readonly Point[]
    ripple: { at: Point; key: number } | null
    /** A new key slides a new hole in. */
    drawKey: string
    label: string
    svg?: SVGSVGElement | null
    onkeydown?: (event: KeyboardEvent) => void
    onpointerdown?: (event: PointerEvent) => void
    onpointermove?: (event: PointerEvent) => void
    onpointerup?: (event: PointerEvent) => void
    onpointercancel?: (event: PointerEvent) => void
  } = $props()

  /** Downhill arrows across a ramp, spaced along its width. */
  function rampArrows(area: {
    x1: number
    y1: number
    x2: number
    y2: number
  }) {
    const y = (area.y1 + area.y2) / 2
    const xs: number[] = []
    for (let x = area.x1 + 6; x < area.x2; x += 10) xs.push(x)
    return xs.map(
      (x) => `${x - 2.5},${y - 2} ${x},${y + 2} ${x + 2.5},${y - 2}`,
    )
  }
</script>

<!-- `application`: the course takes its own keys (arrows aim, Space
     putts), which a screen reader would otherwise swallow. Svelte does
     not count that role as interactive, hence the ignore. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<svg
  bind:this={svg}
  class="course"
  viewBox="0 0 {COURSE_SIZE} {COURSE_SIZE}"
  role="application"
  tabindex="0"
  aria-label={label}
  {onkeydown}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  {onpointercancel}
>
  <defs>
    <!-- Every surface carries a pattern as well as a colour, so none is
         told apart by colour alone. -->
    <pattern id="golf-sand" width="3" height="3" patternUnits="userSpaceOnUse">
      <rect class="sand" width="3" height="3" />
      <circle class="sand-dot" cx="1.5" cy="1.5" r="0.4" />
    </pattern>
    <pattern id="golf-water" width="8" height="4" patternUnits="userSpaceOnUse">
      <rect class="water" width="8" height="4" />
      <path class="wave" d="M0 2 Q2 0.8 4 2 T8 2" />
    </pattern>
    <pattern
      id="golf-hatch"
      width="2"
      height="2"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <rect class="gate" width="2" height="2" />
      <line class="hatch" x1="0" y1="0" x2="0" y2="2" />
    </pattern>
  </defs>

  <!-- Keyed by the hole, so each new hole slides in. Decoration only:
       reduced motion turns it into an instant change. -->
  {#key drawKey}
    <g class="hole-drawing">
      <rect class="outside" width={COURSE_SIZE} height={COURSE_SIZE} />
      {#each hole.floor as poly, i (i)}
        <polygon
          class="turf"
          points={poly.map((p) => `${p.x},${p.y}`).join(' ')}
        />
      {/each}
      {#each hole.ramps as ramp, i (i)}
        <rect
          class="ramp"
          x={ramp.area.x1}
          y={ramp.area.y1}
          width={ramp.area.x2 - ramp.area.x1}
          height={ramp.area.y2 - ramp.area.y1}
        />
        {#each rampArrows(ramp.area) as points (points)}
          <polyline class="ramp-arrow" {points} />
        {/each}
      {/each}
      {#each hole.sand as r, i (i)}
        <rect
          x={r.x1}
          y={r.y1}
          width={r.x2 - r.x1}
          height={r.y2 - r.y1}
          fill="url(#golf-sand)"
        />
      {/each}
      {#each hole.water as r, i (i)}
        <rect
          x={r.x1}
          y={r.y1}
          width={r.x2 - r.x1}
          height={r.y2 - r.y1}
          fill="url(#golf-water)"
        />
      {/each}
      {#each hole.blocks as r, i (i)}
        <rect
          class="block"
          x={r.x1}
          y={r.y1}
          width={r.x2 - r.x1}
          height={r.y2 - r.y1}
        />
      {/each}
      {#each hole.walls as w, i (i)}
        <line class="wall" x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
      {/each}
      {#each gates as g, i (i)}
        <rect
          class="gate-edge"
          x={g.x1}
          y={g.y1}
          width={g.x2 - g.x1}
          height={g.y2 - g.y1}
          fill="url(#golf-hatch)"
        />
      {/each}

      <rect
        class="tee"
        x={hole.tee.x - 2}
        y={hole.tee.y - 2}
        width="4"
        height="4"
      />
      <circle class="cup" cx={hole.cup.x} cy={hole.cup.y} r={CUP_R} />
      <line
        class="pole"
        x1={hole.cup.x}
        y1={hole.cup.y}
        x2={hole.cup.x}
        y2={hole.cup.y - 7}
      />
      <polygon
        class="flag"
        points="{hole.cup.x},{hole.cup.y - 7} {hole.cup.x + 4},{hole.cup.y -
          5.8} {hole.cup.x},{hole.cup.y - 4.6}"
      />

      {#if trail.length > 1}
        <polyline
          class="trail"
          points={trail.map((p) => `${p.x},${p.y}`).join(' ')}
        />
      {/if}
      {#if ripple}
        {#key ripple.key}
          <circle class="ripple" cx={ripple.at.x} cy={ripple.at.y} r="1" />
        {/key}
      {/if}

      {#if aim}
        <!-- Direction and strength only: never the path or where it stops. -->
        <line class="aim" x1={aim.x1} y1={aim.y1} x2={aim.x2} y2={aim.y2} />
      {/if}
      {#if ball}
        <circle class="ball" cx={ball.x} cy={ball.y} r={BALL_R} />
      {/if}
    </g>
  {/key}
</svg>

<style>
  /* The palette has no greens or blues, so the surfaces are mixed from it --
     and every one also carries a pattern, so none depends on its colour
     alone. The size comes from the screen, as --course-size. */
  .course {
    --turf: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    --outside: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    --rail: var(--game-grid);
    --sand: color-mix(in srgb, var(--game-win-highlight) 40%, var(--game-bg));
    --water: color-mix(in srgb, var(--game-o) 70%, var(--game-bg));
    --ramp: color-mix(in srgb, var(--game-grid) 25%, var(--turf));
    --gate: color-mix(in srgb, var(--game-x) 65%, var(--game-bg));

    display: block;
    width: var(--course-size);
    height: var(--course-size);
    aspect-ratio: 1;
    /* Drags aim the ball; they must not scroll or zoom the page. */
    touch-action: none;
    cursor: crosshair;
  }

  .outside {
    fill: var(--outside);
  }

  .hole-drawing {
    animation: slide-in 300ms ease-out;
  }

  @keyframes slide-in {
    from {
      transform: translateX(100px);
    }
  }

  .turf {
    fill: var(--turf);
  }

  .ramp {
    fill: var(--ramp);
  }

  .ramp-arrow {
    fill: none;
    stroke: var(--rail);
    stroke-width: 0.6;
  }

  .sand {
    fill: var(--sand);
  }

  .sand-dot {
    fill: var(--game-text);
  }

  .water {
    fill: var(--water);
  }

  .wave {
    fill: none;
    stroke: var(--game-bg);
    stroke-width: 0.5;
  }

  .gate {
    fill: var(--gate);
  }

  .hatch {
    stroke: var(--game-bg);
    stroke-width: 0.5;
  }

  .gate-edge {
    stroke: var(--rail);
    stroke-width: 0.3;
  }

  .block {
    fill: var(--rail);
  }

  .wall {
    stroke: var(--rail);
    stroke-width: 1.2;
    stroke-linecap: round;
  }

  .tee {
    fill: none;
    stroke: var(--rail);
    stroke-width: 0.4;
  }

  .cup {
    fill: var(--game-grid);
    stroke: var(--game-bg);
    stroke-width: 0.3;
  }

  .pole {
    stroke: var(--game-text);
    stroke-width: 0.4;
  }

  .flag {
    fill: var(--game-x);
  }

  .trail {
    fill: none;
    /* Mixed into the turf rather than faded, so it reads alike in both
       palettes. */
    stroke: color-mix(in srgb, var(--game-text) 30%, var(--turf));
    stroke-width: 0.8;
    stroke-linecap: round;
  }

  .ripple {
    fill: none;
    stroke: var(--game-bg);
    stroke-width: 0.5;
    animation: ripple 600ms ease-out forwards;
  }

  @keyframes ripple {
    to {
      r: 8;
      stroke-opacity: 0;
    }
  }

  .aim {
    stroke: var(--game-win-highlight);
    stroke-width: 0.7;
    stroke-dasharray: 1.5 1;
    stroke-linecap: round;
  }

  .ball {
    fill: var(--game-bg);
    stroke: var(--game-text);
    stroke-width: 0.5;
  }

  /* Reduced motion keeps the rolling and the gates -- they are the game --
     and drops only decoration: no trail or ripple, and a new hole appears
     without sliding in. */
  @media (prefers-reduced-motion: reduce) {
    .ripple,
    .trail {
      display: none;
    }

    .hole-drawing {
      animation: none;
    }
  }
</style>
