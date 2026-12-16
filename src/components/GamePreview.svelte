<script lang="ts">
  import { onTick } from '../previews/clock'
  import {
    finalFrame,
    frameAt,
    loopLength,
    type Sprite,
  } from '../previews/scene'
  import { sceneFor } from '../previews/scenes'

  let { id }: { id: string } = $props()

  const scene = $derived(sceneFor(id))

  let tick = $state(0)
  let onScreen = $state(false)
  let svg = $state<SVGSVGElement>()

  // Not every webview implements matchMedia (jsdom doesn't), so a missing one
  // reads as "no preference".
  const reducedMotion =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches

  // Steps only while the card is on screen: a long menu scrolled past costs
  // nothing. Where IntersectionObserver is missing, it just runs.
  $effect(() => {
    if (!svg) return
    if (typeof IntersectionObserver !== 'function') {
      onScreen = true
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
    })
    observer.observe(svg)
    return () => observer.disconnect()
  })

  $effect(() => {
    if (!scene || reducedMotion || !onScreen) return
    return onTick(() => tick++)
  })

  const frame = $derived(
    scene ? (reducedMotion ? finalFrame(scene) : frameAt(scene, tick)) : {},
  )
  // On the tick the loop starts again, everything jumps straight back rather
  // than sliding home, which would read as a move being played backwards.
  const restarting = $derived(
    scene !== undefined && tick > 0 && tick % loopLength(scene) === 0,
  )
</script>

{#snippet shape(s: Sprite)}
  {#if s.kind === 'rect'}
    <rect
      x={-(s.w ?? 0) / 2}
      y={-(s.h ?? 0) / 2}
      width={s.w}
      height={s.h}
      rx={s.r ?? 0}
      class="role-{s.role}"
      class:stroke={s.stroke}
      class:outlined={s.outlined}
    />
  {:else if s.kind === 'circle'}
    <circle r={s.r} class="role-{s.role}" class:stroke={s.stroke} />
  {:else if s.kind === 'line'}
    <line x2={s.w ?? 0} y2={s.h ?? 0} class="line role-{s.role}" />
  {:else}
    <text
      class="role-{s.role}"
      font-size={s.size ?? 6}
      text-anchor="middle"
      dominant-baseline="central">{s.text}</text
    >
  {/if}
{/snippet}

{#if scene}
  <!-- Decoration only: hidden from assistive technology, and it never takes
       a click away from the card it sits in. -->
  <svg
    bind:this={svg}
    class="preview"
    class:restarting
    viewBox="0 0 {scene.width} {scene.height}"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
    focusable="false"
  >
    {#each scene.board as s, i (i)}
      <g transform="translate({s.x} {s.y})">{@render shape(s)}</g>
    {/each}
    {#each Object.entries(frame) as [key, s] (key)}
      <g
        class="sprite"
        class:hidden={s.hidden}
        style:transform="translate({s.x}px, {s.y}px)"
      >
        {@render shape(s)}
      </g>
    {/each}
  </svg>
{/if}

<style>
  .preview {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }

  /* Transform and opacity only, so the browser can move the pieces on the
     compositor without laying anything out. */
  .sprite {
    transition:
      transform 280ms ease-out,
      opacity 200ms ease-out;
  }

  .restarting .sprite {
    transition: none;
  }

  .hidden {
    opacity: 0;
  }

  .role-x {
    fill: var(--game-x);
    stroke: var(--game-x);
  }
  .role-o {
    fill: var(--game-o);
    stroke: var(--game-o);
  }
  .role-grid {
    fill: var(--game-grid);
    stroke: var(--game-grid);
  }
  .role-bg {
    fill: var(--game-bg);
    stroke: var(--game-bg);
  }
  .role-win {
    fill: var(--game-win-highlight);
    stroke: var(--game-win-highlight);
  }
  .role-text {
    fill: var(--game-text);
    stroke: var(--game-text);
  }
  .role-muted {
    fill: var(--text-muted);
    stroke: var(--text-muted);
  }

  rect,
  circle {
    stroke-width: 0;
  }

  .stroke {
    fill: none;
    stroke-width: 0.6;
  }

  .outlined {
    stroke: var(--game-grid);
    stroke-width: 0.5;
  }

  .line {
    stroke-width: 0.6;
    stroke-linecap: round;
  }

  .line.role-win,
  .line.role-x {
    stroke-width: 1.4;
  }

  text {
    stroke-width: 0;
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    .sprite {
      transition: none;
    }
  }
</style>
