<!--
  A picture of who plays, for any button that chooses players: some people
  followed by some computers, drawn left to right. One person is a solo game,
  two people a hot-seat one, a person and a computer a game against the
  machine, and so on up to a full table.

  It sits beside the button's text, never instead of it, and is hidden from
  assistive technology so the button's name stays the words.

  `compact` packs the figures closer together, for rows of narrow buttons.
  `stacked` centres the picture on a line of its own above the text, for
  buttons too narrow to hold both side by side.
-->
<script lang="ts">
  type Figure = 'person' | 'computer'

  let {
    people = 0,
    computers = 0,
    compact = false,
    stacked = false,
  }: {
    people?: number
    computers?: number
    compact?: boolean
    stacked?: boolean
  } = $props()

  /** Room either side of a figure's centre, before its neighbour's. */
  const HALF = 12
  const HEIGHT = 24

  const figures = $derived<Figure[]>([
    ...Array.from({ length: people }, () => 'person' as const),
    ...Array.from({ length: computers }, () => 'computer' as const),
  ])

  // Centres sit 28 apart, which is the two-figure picture the mode buttons
  // have always had. Compact pulls people in to 20, but a monitor is wider
  // than a person, so any pair with one in it keeps 24.
  const centres = $derived(
    figures.reduce<number[]>((xs, figure, i) => {
      if (i === 0) return [HALF]
      const prev = figures[i - 1]
      const gap = !compact
        ? 28
        : figure === 'person' && prev === 'person'
          ? 20
          : 24
      return [...xs, xs[i - 1] + gap]
    }, []),
  )

  const width = $derived((centres.at(-1) ?? 0) + HALF)
</script>

{#snippet person(x: number)}
  <g class="person">
    <circle cx={x} cy="7" r="4" />
    <path d={`M${x - 8} 23 v-3 a8 7 0 0 1 16 0 v3`} />
  </g>
{/snippet}

{#snippet computer(x: number)}
  <!-- A small monitor with a friendly face, on a stand. -->
  <g class="computer">
    <rect x={x - 11} y="2" width="22" height="15" rx="2.5" />
    <circle class="dot" cx={x - 4} cy="9" r="1.6" />
    <circle class="dot" cx={x + 4} cy="9" r="1.6" />
    <path d={`M${x - 3.5} 12.5 q3.5 2 7 0`} />
    <path d={`M${x} 17 v3 M${x - 6} 23 h12`} />
  </g>
{/snippet}

<svg
  class="players-icon"
  class:stacked
  viewBox={`0 0 ${width} ${HEIGHT}`}
  style:--ratio={width / HEIGHT}
  aria-hidden="true"
>
  {#each figures as figure, i (i)}
    {#if figure === 'person'}
      {@render person(centres[i])}
    {:else}
      {@render computer(centres[i])}
    {/if}
  {/each}
</svg>

<style>
  .players-icon {
    display: inline-block;
    /* Width follows the number of figures, so every picture is drawn at the
       same scale whatever it holds. */
    width: calc(1.4em * var(--ratio));
    height: 1.4em;
    margin-right: 0.6em;
    vertical-align: -0.3em;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* On a line of its own the picture needn't match the text's height, and
     a smaller one lets a full table fit a narrow button. */
  .players-icon.stacked {
    display: block;
    width: calc(1.1em * var(--ratio));
    height: 1.1em;
    margin: 0 auto 0.2em;
  }

  .dot {
    fill: currentColor;
    stroke: none;
  }
</style>
