<!--
  The dots, lines and boxes on their own: shared by the hot-seat/computer game
  and the online one, which differ only in who decides a line can be drawn.
  The board is a single Tab stop; the arrow keys move between lines.
-->
<script lang="ts">
  import { boxName, geometryOf, LETTERS, type Game } from './game'
  import { isArrow, neighbour } from './nav'

  /**
   * The board's tracks, as fr shares of its width: a label track for the
   * coordinates, then dots on narrow tracks and boxes on wide ones. Fixed for
   * both axes, so drawing a line or claiming a box never nudges a track.
   */
  const LABEL_FR = 1.5
  const DOT_FR = 1
  const BOX_FR = 6

  let {
    game,
    canDraw,
    ontake,
    focusLine = $bindable(0),
  }: {
    game: Game
    canDraw: (index: number) => boolean
    ontake: (index: number) => void
    /** The one line in the Tab order; arrows move it. */
    focusLine?: number
  } = $props()

  const lineEls: HTMLButtonElement[] = []

  const geometry = $derived(geometryOf(game.size))

  const tracks = $derived(
    `minmax(0, ${LABEL_FR}fr) repeat(${game.size}, minmax(0, ${DOT_FR}fr) ` +
      `minmax(0, ${BOX_FR}fr)) minmax(0, ${DOT_FR}fr)`,
  )

  type Slot =
    | { kind: 'corner' | 'dot' }
    | { kind: 'label'; text: string }
    | { kind: 'line'; index: number; horizontal: boolean }
    | { kind: 'box'; index: number }

  /** Every grid item in row-major order: labels, dots, lines and boxes. */
  const slots = $derived.by(() => {
    const n = game.size
    const span = 2 * n + 1
    const out: Slot[] = [{ kind: 'corner' }]
    for (let j = 0; j < span; j++) {
      out.push({ kind: 'label', text: j % 2 ? '' : LETTERS[j / 2] })
    }
    for (let k = 0; k < span; k++) {
      out.push({ kind: 'label', text: k % 2 ? '' : String(k / 2 + 1) })
      for (let j = 0; j < span; j++) {
        const r = Math.floor(k / 2)
        const c = Math.floor(j / 2)
        if (k % 2 === 0 && j % 2 === 0) out.push({ kind: 'dot' })
        else if (k % 2 === 1 && j % 2 === 1) {
          out.push({ kind: 'box', index: r * n + c })
        } else if (k % 2 === 0) {
          out.push({ kind: 'line', index: r * n + c, horizontal: true })
        } else {
          out.push({
            kind: 'line',
            index: (n + 1) * n + r * (n + 1) + c,
            horizontal: false,
          })
        }
      }
    }
    return out
  })

  function lineLabel(index: number): string {
    const name = geometry.lines[index].name
    if (!game.drawn[index]) return `Line ${name}, open`
    return index === game.last
      ? `Line ${name}, drawn, last line`
      : `Line ${name}, drawn`
  }

  function boxLabel(index: number): string {
    const owner = game.owners[index]
    return `Box ${boxName(game.size, index)}, ${
      owner ? `claimed by ${owner}` : 'unclaimed'
    }`
  }

  function take(index: number) {
    focusLine = index
    ontake(index)
  }

  function onBoardKey(event: KeyboardEvent) {
    if (!isArrow(event.key)) return
    event.preventDefault()
    focusLine = neighbour(game.size, focusLine, event.key)
    lineEls[focusLine]?.focus()
  }
</script>

<!-- One stop in the Tab order: only the focused line is tabbable, and the
     arrow keys move it. Lines stay focusable when drawn (aria-disabled
     rather than disabled) so moving through them never skips a slot. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  role="group"
  aria-label="Dots and Boxes board"
  style:--n={game.size}
  style:grid-template-columns={tracks}
  style:grid-template-rows={tracks}
  onkeydown={onBoardKey}
>
  {#each slots as slot, i (i)}
    {#if slot.kind === 'line'}
      <button
        bind:this={lineEls[slot.index]}
        class="item line"
        class:h={slot.horizontal}
        class:v={!slot.horizontal}
        class:drawn={game.drawn[slot.index]}
        class:last={game.last === slot.index}
        tabindex={focusLine === slot.index ? 0 : -1}
        aria-disabled={!canDraw(slot.index)}
        aria-label={lineLabel(slot.index)}
        onclick={() => take(slot.index)}
      ></button>
    {:else if slot.kind === 'box'}
      <div
        class="item box"
        class:x={game.owners[slot.index] === 'X'}
        class:o={game.owners[slot.index] === 'O'}
        role="img"
        aria-label={boxLabel(slot.index)}
      >
        {#if game.owners[slot.index]}
          <span class="owner" aria-hidden="true">{game.owners[slot.index]}</span
          >
        {/if}
      </div>
    {:else if slot.kind === 'dot'}
      <div class="item dot" aria-hidden="true"></div>
    {:else if slot.kind === 'label'}
      <div class="item label" aria-hidden="true">{slot.text}</div>
    {:else}
      <div class="item" aria-hidden="true"></div>
    {/if}
  {/each}
</div>

<style>
  /* The same sizing rule as every other board game. Both axes' tracks are set
     inline from the board size: implicit rows would be content-sized, and a
     box would grow the moment a letter landed in it. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    width: var(--board-size);
    height: var(--board-size);
    background: var(--game-bg);
  }

  /* Grid items default to min-width/min-height: auto and refuse to shrink
     below their content; every item here opts out. */
  .item {
    position: relative;
    min-width: 0;
    min-height: 0;
  }

  .label {
    display: grid;
    place-items: center;
    font-size: calc(var(--board-size) / 30);
    color: var(--text-muted);
    pointer-events: none;
  }

  /* The dot overflows its narrow track on purpose; it sits above the lines so
     a tap on a dot lands on the dot, which does nothing. */
  .dot {
    z-index: 2;
  }

  .dot::before {
    content: '';
    position: absolute;
    inset: -20%;
    border-radius: 50%;
    background: var(--game-text);
  }

  .line {
    z-index: 1;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .line[aria-disabled='true'] {
    cursor: default;
  }

  /* The visible stroke: thin and faint while open, the full track once drawn. */
  .line::before {
    content: '';
    position: absolute;
    background: color-mix(in srgb, var(--game-grid) 22%, var(--game-bg));
    transition: background-color 120ms ease;
  }

  .line.h::before {
    left: 0;
    right: 0;
    top: 35%;
    bottom: 35%;
  }

  .line.v::before {
    top: 0;
    bottom: 0;
    left: 35%;
    right: 35%;
  }

  .line.drawn::before {
    inset: 0;
    background: var(--game-grid);
  }

  .line.last::before {
    background: var(--game-win-highlight);
  }

  /* The hit target: the line's own band plus the nearest quarter of each box
     beside it, cut on the diagonals so neighbouring lines' targets meet
     without overlapping. A box is BOX_FR / DOT_FR = 6 line-thicknesses deep,
     so a quarter of it is 150% of the line's own thickness. The box's centre
     belongs to no line. */
  .line::after {
    content: '';
    position: absolute;
  }

  .line.h::after {
    left: 0;
    right: 0;
    top: -150%;
    bottom: -150%;
    clip-path: polygon(
      25% 0,
      75% 0,
      100% 37.5%,
      100% 62.5%,
      75% 100%,
      25% 100%,
      0 62.5%,
      0 37.5%
    );
  }

  .line.v::after {
    top: 0;
    bottom: 0;
    left: -150%;
    right: -150%;
    clip-path: polygon(
      0 25%,
      37.5% 0,
      62.5% 0,
      100% 25%,
      100% 75%,
      62.5% 100%,
      37.5% 100%,
      0 75%
    );
  }

  @media (hover: hover) and (pointer: fine) {
    .line:not([aria-disabled='true']):hover::before {
      background: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    }
  }

  .line:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  /* Claimed boxes carry their owner twice: the tint, and the letter for
     anyone who can't separate the two hues. */
  .box.x {
    background: color-mix(in srgb, var(--game-x) 22%, var(--game-bg));
    color: var(--game-x);
  }

  .box.o {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    color: var(--game-o);
  }

  /* Absolutely positioned, so the letter never takes part in sizing tracks. */
  .owner {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--board-size) / var(--n) * 0.45);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .line::before {
      transition: none;
    }
  }
</style>
