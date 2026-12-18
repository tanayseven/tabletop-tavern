<!--
  One six-sided die, drawn as a cube seen a little from above and to the
  right: the front face shows the value, and the top and side show the faces
  that really sit there on a die. The number is written under it as well.

  Purely visual and hidden from assistive technology: the button or span
  around it carries the game's own name for the die ("Die 1: 4").

  While `rolling` it tumbles and flicks through random faces; when it stops it
  shows `value`. A game keeps the result back until then (roll.svelte.ts).
-->
<script lang="ts">
  import { reducedMotion } from '../motion'
  import { orientation, PIP_LAYOUT, randomFace, type Face } from './dice'
  import { FLICK_MS } from './timing'

  let {
    value,
    rolling = false,
    concealed = false,
    tone = 'plain',
    showNumber = true,
  }: {
    /** The face up, or null for a die not rolled yet (a blank cube). */
    value: number | null
    rolling?: boolean
    /** A die whose face is secret: a "?" and no number. */
    concealed?: boolean
    /** selected: held or chosen. muted: used or set aside. counted: scoring. */
    tone?: 'plain' | 'selected' | 'muted' | 'counted'
    showNumber?: boolean
  } = $props()

  /** The face drawn: a random one mid-tumble, the real one otherwise. */
  let flicker = $state<Face | null>(null)

  $effect(() => {
    if (!rolling || reducedMotion()) {
      flicker = null
      return
    }
    flicker = randomFace()
    const timer = setInterval(() => (flicker = randomFace()), FLICK_MS)
    return () => clearInterval(timer)
  })

  const face = $derived<Face | null>(
    concealed
      ? null
      : (flicker ??
          (value !== null && value >= 1 && value <= 6
            ? (value as Face)
            : null)),
  )
  const sides = $derived(face ? orientation(face) : null)

  /** Pip centres on the unit square, row by row. */
  const AT = [0.24, 0.5, 0.76]
  const pips = (f: Face | null) =>
    f
      ? PIP_LAYOUT[f].map((cell) => [AT[cell % 3], AT[Math.floor(cell / 3)]])
      : []

  // Each face is the unit square, mapped onto the cube by an affine matrix:
  // front square, top and right parallelograms.
  // Together they span 6-86 across and 14-94 down; the view box crops to
  // that (plus room for the edge), so --die-size is the cube's own width.
  const FRONT = 'matrix(60 0 0 60 6 34)'
  const TOP = 'matrix(60 0 -20 20 26 14)'
  const RIGHT = 'matrix(20 -20 0 60 66 34)'
</script>

{#snippet side(transform: string, cls: string, f: Face | null)}
  <g {transform}>
    <rect class={`face ${cls}`} x="0" y="0" width="1" height="1" rx="0.14" />
    {#each pips(f) as [x, y], i (i)}
      <circle class="pip" cx={x} cy={y} r="0.085" />
    {/each}
  </g>
{/snippet}

<span
  class="die"
  class:rolling
  class:selected={tone === 'selected'}
  class:muted={tone === 'muted'}
  class:counted={tone === 'counted'}
  aria-hidden="true"
>
  <svg viewBox="5 13 82 82">
    {@render side(TOP, 'top', sides?.top ?? null)}
    {@render side(RIGHT, 'right', sides?.right ?? null)}
    {@render side(FRONT, 'front', face)}
    {#if concealed}
      <text x="36" y="66" class="mystery">?</text>
    {/if}
  </svg>
  {#if showNumber}
    <span class="number">{concealed ? '' : (face ?? '–')}</span>
  {/if}
</span>

<style>
  .die {
    /* Light wood in the light palette and dark wood in the dark one, with the
       pips in the text colour, so they contrast in both. The light falls from
       the top left either way: the top is lit and the side shaded. */
    --die-face: var(--tavern-surface);
    --die-pip: var(--game-text);
    --die-edge: color-mix(in srgb, var(--game-grid) 75%, var(--die-face));

    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    width: var(--die-size, 52px);
    line-height: 1;
  }

  svg {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    overflow: visible;
  }

  .face {
    stroke: var(--die-edge);
    /* In screen pixels (non-scaling), so the edge reads at any size. */
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
    transition:
      fill 120ms ease,
      stroke 120ms ease;
  }

  .front {
    fill: var(--die-face);
  }

  .top {
    fill: color-mix(in srgb, var(--die-face), white 30%);
  }

  .right {
    fill: color-mix(in srgb, var(--die-face), black 25%);
  }

  .pip {
    fill: var(--die-pip);
  }

  .mystery {
    fill: var(--die-pip);
    font-size: 40px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: middle;
  }

  /* One line, always there, so a number appearing never moves the row. */
  .number {
    min-height: 1em;
    font-size: max(0.625rem, calc(var(--die-size, 52px) * 0.24));
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--die-pip);
  }

  /* Tones change the die's own colours rather than fading it, so they read the
     same over either palette (see CLAUDE.md's layout traps). */
  .selected {
    --die-edge: var(--btn-active);
  }

  .selected .face {
    stroke-width: 2.5px;
  }

  /* Used or set aside: dashed edges and a struck-through number as well as
     the paler pips, so it never rests on colour alone. */
  .muted {
    --die-face: color-mix(in srgb, var(--tavern-surface) 45%, var(--game-bg));
    --die-pip: var(--text-muted);
  }

  .muted .face {
    stroke-dasharray: 3 2;
  }

  .muted .number {
    text-decoration: line-through;
  }

  .counted {
    --die-edge: var(--game-win-highlight);
  }

  .counted .face {
    stroke-width: 2.5px;
  }

  /* The tumble. Its duration is pinned to timing.ts by dice.test.ts. */
  .rolling svg {
    animation: tumble 700ms ease-out;
    transform-origin: 50% 60%;
  }

  @keyframes tumble {
    0% {
      transform: translateY(0) rotate(0deg) scale(1);
    }
    20% {
      transform: translateY(-28%) rotate(-110deg) scale(0.92);
    }
    45% {
      transform: translateY(-12%) rotate(-230deg) scale(1);
    }
    65% {
      transform: translateY(-4%) rotate(-320deg) scale(1.04, 0.94);
    }
    82% {
      transform: translateY(0) rotate(-355deg) scale(1);
    }
    100% {
      transform: translateY(0) rotate(-360deg) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rolling svg {
      animation: none;
    }
  }
</style>
