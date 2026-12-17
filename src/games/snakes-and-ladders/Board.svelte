<!--
  The board: a hundred squares, the snakes and ladders drawn over them, and
  the tokens. Shared by the one-device screen and the online one, so both
  draw the same board from the same layout.
-->
<script lang="ts">
  import { ladderShape, snakeShape } from './drawing'
  import {
    FINISH,
    ladderAt,
    snakeAt,
    squarePosition,
    type Layout,
  } from './layouts'
  import { squareLabel } from './text'

  let {
    layout,
    positions,
    won = false,
  }: {
    layout: Layout
    /** Each seat's square, as it should be drawn right now. */
    positions: readonly number[]
    /** Light up square 100. */
    won?: boolean
  } = $props()

  const SQUARES = Array.from({ length: FINISH }, (_, k) => k + 1)

  function jumpAt(square: number) {
    const ladder = ladderAt(layout, square)
    if (ladder) return { kind: 'ladder' as const, to: ladder.to }
    const snake = snakeAt(layout, square)
    if (snake) return { kind: 'snake' as const, to: snake.to }
    return null
  }

  function seatsOn(square: number): number[] {
    return positions
      .map((p, seat) => (p === square ? seat : -1))
      .filter((seat) => seat >= 0)
  }
</script>

<div class="board-wrap">
  <ol class="board" aria-label="Snakes and Ladders board">
    {#each SQUARES as square (square)}
      {@const place = squarePosition(square)}
      {@const jump = jumpAt(square)}
      {@const here = seatsOn(square)}
      <li
        class="square"
        class:alt={(place.row + place.column) % 2 === 1}
        class:won={square === FINISH && won}
        style:grid-row={place.row + 1}
        style:grid-column={place.column + 1}
      >
        <span class="sr">{squareLabel(square, jump, here)}</span>
        <span class="num" aria-hidden="true">{square}</span>
        {#if jump}
          <span
            class="link"
            class:up={jump.kind === 'ladder'}
            aria-hidden="true"
            >{jump.kind === 'ladder' ? '↑' : '↓'}{jump.to}</span
          >
        {/if}
        {#if here.length > 0}
          <!-- Absolutely positioned, so a token arriving never resizes
               its square. -->
          <span class="tokens" aria-hidden="true">
            {#each here as seat (seat)}
              <span class="token p{seat + 1} slot{seat + 1}">{seat + 1}</span>
            {/each}
          </span>
        {/if}
      </li>
    {/each}
  </ol>

  <svg
    class="drawing"
    viewBox="0 0 10 10"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {#each layout.ladders as ladder (ladder.from)}
      {@const shape = ladderShape(ladder)}
      <g class="ladder">
        {#each [...shape.rails, ...shape.rungs] as s, k (k)}
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
        {/each}
      </g>
    {/each}
    {#each layout.snakes as snake (snake.from)}
      {@const shape = snakeShape(snake)}
      <g class="snake">
        <path d={shape.body} />
        <circle cx={shape.head.cx} cy={shape.head.cy} r="0.2" />
      </g>
    {/each}
  </svg>
</div>

<style>
  /* The shared sizing rule: one number across every game. */
  .board-wrap {
    --board-size: min(90vw, 55vh, 420px);
    position: relative;
    width: var(--board-size);
    aspect-ratio: 1;
    flex: none;
    /* Its own stacking context, so the drawing can sit between the squares'
       fills and their numbers. */
    isolation: isolate;
    border: 2px solid var(--game-grid);
    box-sizing: content-box;
  }

  .board {
    list-style: none;
    margin: 0;
    padding: 0;
    position: absolute;
    inset: 0;
    display: grid;
    /* Both axes, so a square's row never sizes itself to what is in it. */
    grid-template-columns: repeat(10, 1fr);
    grid-template-rows: repeat(10, 1fr);
    background: var(--game-bg);
  }

  .square {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--game-bg);
    font-size: calc(var(--board-size) / 38);
    line-height: 1;
  }

  .square.alt {
    background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
  }

  .square.won {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  /* Numbers and labels sit above the drawing, on a fill of their own, so a
     snake or ladder never hides one. */
  .num,
  .link {
    position: absolute;
    z-index: 2;
    padding: 1px 2px;
    background: color-mix(in srgb, var(--game-bg) 85%, transparent);
  }

  .num {
    top: 1px;
    left: 1px;
  }

  .link {
    right: 1px;
    bottom: 1px;
    font-weight: 700;
    color: var(--game-x);
  }

  .link.up {
    color: var(--game-o);
  }

  .drawing {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    pointer-events: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ladder {
    stroke: color-mix(in srgb, var(--game-o) 75%, transparent);
    stroke-width: 0.07;
  }

  .snake {
    stroke: color-mix(in srgb, var(--game-x) 70%, transparent);
    stroke-width: 0.14;
  }

  .snake circle {
    fill: color-mix(in srgb, var(--game-x) 80%, transparent);
    stroke: none;
  }

  /* Up to four tokens share a square as a two-by-two block, each in its own
     corner by seat, so all four stay visible and none hides another. */
  .tokens {
    position: absolute;
    inset: 12% 4% 4%;
    z-index: 3;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(2, 1fr);
    place-items: center;
    pointer-events: none;
  }

  .tokens .token {
    width: 88%;
    height: 88%;
    min-width: 0;
    min-height: 0;
    font-size: calc(var(--board-size) / 34);
  }

  .slot1 {
    grid-area: 1 / 1;
  }

  .slot2 {
    grid-area: 1 / 2;
  }

  .slot3 {
    grid-area: 2 / 1;
  }

  .slot4 {
    grid-area: 2 / 2;
  }

  /* Tokens carry their seat number, so colour is never the only signal. The
     four colours are the playing surface's existing ones. */
  .token {
    display: inline-grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 50%;
    border: 2px solid var(--game-bg);
    font-weight: 700;
    line-height: 1;
    color: var(--game-bg);
    flex: none;
  }

  .p1 {
    background: var(--game-x);
  }

  .p2 {
    background: var(--game-o);
  }

  .p3 {
    background: var(--game-win-highlight);
  }

  .p4 {
    background: var(--game-grid);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
