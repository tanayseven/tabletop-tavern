<!--
  A brass coin: a crown on heads, a tankard on tails. Purely visual, so it is
  hidden from assistive technology; whatever shows it says the result in text.

  It is a real 3D object in CSS: two SVG faces back to back with a stack of
  rim layers between them, so it shows its edge as it turns. When `tossing`
  becomes true it flies up and falls back while spinning about its horizontal
  axis, and the number of half-turns decides which face lands up, so the
  result never depends on a timer. Timings live in timing.ts.
-->
<script lang="ts">
  import type { Coin } from '../setup'

  let {
    face,
    tossing = false,
  }: {
    /** The face that is up: at rest, or once the toss lands. */
    face: Coin
    tossing?: boolean
  } = $props()

  // Gradient ids have to be unique on the page.
  const id = `coin-${Math.random().toString(36).slice(2, 8)}`

  /** Rim layers between the faces, one pixel apart. */
  const RIM = [1, 2, 3, 4, 5]
</script>

{#snippet metal(gradient: string)}
  <defs>
    <radialGradient id={gradient} cx="35%" cy="30%" r="75%">
      <stop offset="0%" style="stop-color: var(--coin-light)" />
      <stop offset="55%" style="stop-color: var(--coin-metal)" />
      <stop offset="100%" style="stop-color: var(--coin-dark)" />
    </radialGradient>
  </defs>
  <circle cx="50" cy="50" r="48" fill={`url(#${gradient})`} />
  <circle cx="50" cy="50" r="46.5" class="rim" />
  <circle cx="50" cy="50" r="39" class="ring" />
{/snippet}

<div
  class="coin"
  class:tossing
  class:tails={face === 'tails'}
  aria-hidden="true"
>
  <div class="flight">
    <div class="spin">
      {#each RIM as depth (depth)}
        <div class="edge" style={`transform: translateZ(-${depth}px)`}></div>
      {/each}
      <svg class="face heads" viewBox="0 0 100 100">
        {@render metal(`${id}-h`)}
        <!-- A crown: band, three points, a jewel on each. -->
        <path
          class="ink"
          d="M29 66 L26 38 L39 50 L50 30 L61 50 L74 38 L71 66 Z"
        />
        <rect class="ink" x="28" y="68" width="44" height="7" rx="2" />
        <circle class="ink" cx="26" cy="35" r="3.5" />
        <circle class="ink" cx="50" cy="27" r="3.5" />
        <circle class="ink" cx="74" cy="35" r="3.5" />
      </svg>
      <svg class="face tails" viewBox="0 0 100 100">
        {@render metal(`${id}-t`)}
        <!-- A tankard: foam, body with hoops, handle. -->
        <path
          class="ink"
          d="M31 37 a6 6 0 0 1 9 -6 a7 7 0 0 1 12 -1 a6 6 0 0 1 10 5 a5 5 0 0 1 1 9 H31 Z"
        />
        <path
          class="ink"
          d="M33 46 H62 V72 a4 4 0 0 1 -4 4 H37 a4 4 0 0 1 -4 -4 Z"
        />
        <path
          class="handle"
          d="M62 51 h5 a6 6 0 0 1 6 6 v6 a6 6 0 0 1 -6 6 h-5"
        />
        <path class="hoop" d="M33 54 H62 M33 66 H62" />
      </svg>
    </div>
  </div>
  <div class="shadow"></div>
</div>

<style>
  .coin {
    /* Brass from the palette's amber, lit and shaded physically: the light
       falls the same way in either theme. */
    --coin-metal: var(--tavern-primary);
    --coin-light: color-mix(in srgb, var(--coin-metal), white 50%);
    --coin-dark: color-mix(in srgb, var(--coin-metal), black 35%);
    --coin-ink: color-mix(in srgb, var(--coin-metal), black 55%);
    --coin-size: 96px;

    position: relative;
    width: var(--coin-size);
    height: var(--coin-size);
    perspective: 600px;
  }

  .flight,
  .spin {
    position: absolute;
    inset: 0;
    transform-style: preserve-3d;
  }

  /* At rest the coin lies tilted towards the player, so it reads as a disc
     with an edge rather than a flat circle. */
  .flight {
    transform: rotateX(22deg);
  }

  .spin {
    transform: rotateX(0deg);
  }

  .coin.tails .spin {
    transform: rotateX(180deg);
  }

  .face,
  .edge {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: 50%;
  }

  .face {
    backface-visibility: hidden;
  }

  .face.tails {
    transform: rotateX(180deg) translateZ(6px);
  }

  .edge {
    background: var(--coin-dark);
  }

  .rim {
    fill: none;
    stroke: var(--coin-dark);
    stroke-width: 3;
  }

  .ring {
    fill: none;
    stroke: var(--coin-ink);
    stroke-width: 1.5;
    stroke-dasharray: 1.5 3;
  }

  .ink {
    fill: var(--coin-ink);
  }

  .handle,
  .hoop {
    fill: none;
    stroke: var(--coin-ink);
    stroke-width: 4;
    stroke-linecap: round;
  }

  .hoop {
    stroke: var(--coin-light);
    stroke-width: 2;
  }

  .shadow {
    position: absolute;
    left: 15%;
    right: 15%;
    bottom: -14%;
    height: 14%;
    border-radius: 50%;
    background: color-mix(in srgb, var(--text) 25%, transparent);
  }

  /* The toss. Offsets are pinned to timing.ts by timing.test.ts. */
  .coin.tossing .flight {
    animation: flight 1600ms both;
  }

  .coin.tossing .spin {
    animation: spin-heads 1600ms both;
  }

  .coin.tossing.tails .spin {
    animation-name: spin-tails;
  }

  .coin.tossing .shadow {
    animation: shadow 1600ms both;
  }

  @keyframes flight {
    0% {
      transform: translateY(0) rotateX(22deg);
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.4, 1);
    }
    42% {
      transform: translateY(-130%) rotateX(22deg);
      animation-timing-function: cubic-bezier(0.6, 0, 0.8, 0.4);
    }
    84% {
      transform: translateY(0) rotateX(22deg);
      animation-timing-function: ease-out;
    }
    92% {
      transform: translateY(-8%) rotateX(22deg);
      animation-timing-function: ease-in;
    }
    100% {
      transform: translateY(0) rotateX(22deg);
    }
  }

  @keyframes spin-heads {
    0% {
      transform: rotateX(0deg);
      animation-timing-function: cubic-bezier(0.3, 0.6, 0.5, 1);
    }
    84% {
      transform: rotateX(1800deg);
    }
    100% {
      transform: rotateX(1800deg);
    }
  }

  @keyframes spin-tails {
    0% {
      transform: rotateX(0deg);
      animation-timing-function: cubic-bezier(0.3, 0.6, 0.5, 1);
    }
    84% {
      transform: rotateX(1980deg);
    }
    100% {
      transform: rotateX(1980deg);
    }
  }

  @keyframes shadow {
    0%,
    84%,
    100% {
      transform: scale(1);
      opacity: 1;
    }
    42% {
      transform: scale(0.45);
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .coin.tossing .flight,
    .coin.tossing .spin,
    .coin.tossing .shadow {
      animation: none;
    }
  }
</style>
