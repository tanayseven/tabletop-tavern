<!--
  The Reversi board on its own, with its coordinates: shared by the
  hot-seat/computer game and the online one, which differ only in who decides
  which squares can be played. The board is one tab stop; the arrow keys move
  the cursor, which the caller may bind to reset it.
-->
<script lang="ts">
  import { tick } from 'svelte'
  import {
    columnOf,
    rowOf,
    SIZE,
    squareName,
    type Cell,
    type Side,
  } from './game'

  let {
    board,
    lastMove,
    targets,
    cursor = $bindable(0),
    onactivate,
  }: {
    board: readonly Cell[]
    lastMove: number | null
    /** The squares to mark as legal moves: empty when you can't move. */
    targets: readonly number[]
    cursor?: number
    onactivate: (square: number) => void
  } = $props()

  const SIDE_LABEL: Record<Side, string> = { dark: 'Dark', light: 'Light' }
  const FILES = [...'abcdefgh']
  const RANKS = [1, 2, 3, 4, 5, 6, 7, 8]
  const SQUARE_INDEXES = Array.from({ length: SIZE * SIZE }, (_, i) => i)

  let boardEl = $state<HTMLElement | null>(null)

  function squareLabel(square: number): string {
    const cell = board[square]
    let label = `${squareName(square)}, ${cell ? `${SIDE_LABEL[cell]} disc` : 'empty'}`
    if (targets.includes(square)) label += ', legal move'
    if (square === lastMove) label += ', last move'
    return label
  }

  function activate(square: number) {
    cursor = square
    onactivate(square)
  }

  async function focusCursor() {
    await tick()
    boardEl?.querySelector<HTMLElement>(`[data-square="${cursor}"]`)?.focus()
  }

  function onBoardKey(event: KeyboardEvent) {
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const delta = moves[event.key]
    if (!delta) return
    event.preventDefault()
    const row = Math.min(SIZE - 1, Math.max(0, rowOf(cursor) + delta[0]))
    const column = Math.min(SIZE - 1, Math.max(0, columnOf(cursor) + delta[1]))
    cursor = row * SIZE + column
    focusCursor()
  }
</script>

<div class="board-wrap">
  <span class="corner" aria-hidden="true"></span>
  <div class="files" aria-hidden="true">
    {#each FILES as file (file)}<span>{file}</span>{/each}
  </div>
  <div class="ranks" aria-hidden="true">
    {#each RANKS as rank (rank)}<span>{rank}</span>{/each}
  </div>

  <!-- One tab stop for the whole board: only the cursor's square is
         tabbable, and the arrow keys move it. `group` rather than `grid`
         because the squares are buttons, not ARIA grid cells. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="board"
    role="group"
    aria-label="Reversi board"
    bind:this={boardEl}
    onkeydown={onBoardKey}
  >
    {#each SQUARE_INDEXES as square (square)}
      {@const cell = board[square]}
      <button
        class="square"
        class:target={targets.includes(square)}
        data-square={square}
        tabindex={square === cursor ? 0 : -1}
        aria-label={squareLabel(square)}
        onclick={() => activate(square)}
      >
        {#if cell}
          <span
            class="disc"
            class:dark={cell === 'dark'}
            class:light={cell === 'light'}
            aria-hidden="true"
          ></span>
        {:else if targets.includes(square)}
          <span class="dot" aria-hidden="true"></span>
        {/if}
        {#if square === lastMove}
          <span class="last" aria-hidden="true"></span>
        {/if}
      </button>
    {/each}
  </div>
</div>

<style>
  /* The shared sizing rule. The coordinates sit inside this same box, in a
     thin first row and column, so they never add to it. */
  .board-wrap {
    /* Discs keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning with the theme. --game-bg and --game-text trade
       places between the palettes, so these trade them back. The overrides
       below repeat app.css's own two dark selectors -- the system preference
       and the manual switch -- because CSS cannot share one block between a
       media query and an attribute selector. */
    --disc-light: var(--game-bg);
    --disc-dark: var(--game-text);

    /* The traditional green baize, as a blend of the teal O mark with the
       light disc colour: a mid tone, so the dark disc and the light ring both
       stand off it in either palette. */
    --felt: color-mix(in srgb, var(--game-o) 70%, var(--disc-light));
    --mark: var(--game-win-highlight);

    --board-size: min(90vw, 55vh, 420px);
    --label: calc(var(--board-size) / 24);
    display: grid;
    /* Both axes explicit, at this level and inside the board below. */
    grid-template-columns: var(--label) 1fr;
    grid-template-rows: var(--label) 1fr;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .files,
  .ranks {
    display: grid;
    min-width: 0;
    min-height: 0;
    font-size: calc(var(--label) * 0.8);
    font-weight: 700;
    line-height: 1;
    color: var(--text-muted);
  }

  .files {
    grid-column: 2;
    grid-row: 1;
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: 1fr;
    place-items: center;
  }

  .ranks {
    grid-column: 1;
    grid-row: 2;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(8, 1fr);
    place-items: center;
  }

  .corner {
    grid-column: 1;
    grid-row: 1;
  }

  .board {
    grid-column: 2;
    grid-row: 2;
    display: grid;
    /* Both axes explicit. Implicit rows are content-sized, so a row would grow
       the moment a disc arrived in it. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    min-width: 0;
    min-height: 0;
    /* The grid lines are the board showing through the gaps, as in Tic Tac
       Toe; the padding carries the same colour round the outside. */
    gap: 1px;
    padding: 3px;
    background: var(--game-grid);
  }

  .square {
    position: relative;
    /* A grid item won't shrink below its content by default; opt out so
       nothing can ever widen a track. Everything inside is absolutely placed
       anyway, so it never takes part in sizing. */
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: var(--felt);
    cursor: default;
  }

  .square.target {
    cursor: pointer;
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  /* Dark is a solid disc and Light a thick ring: they differ by shape, not
     only by shade. Each carries a thin edge in the other's colour so it stays
     readable on the felt in either palette. */
  .disc {
    position: absolute;
    inset: 12%;
    border-radius: 50%;
    pointer-events: none;
  }

  .disc.dark {
    background: var(--disc-dark);
    box-shadow: 0 0 0 1px var(--disc-light);
  }

  .disc.light {
    border: calc(var(--board-size) / 56) solid var(--disc-light);
    box-shadow:
      0 0 0 1px var(--disc-dark),
      inset 0 0 0 1px var(--disc-dark);
  }

  /* A legal square: a small dot, always drawn, never hover-only. */
  .dot {
    position: absolute;
    inset: 40%;
    border-radius: 50%;
    background: var(--mark);
    box-shadow: 0 0 0 1px var(--disc-dark);
    pointer-events: none;
  }

  /* The last disc placed: a dashed square frame, a shape neither disc nor dot
     has. */
  .last {
    position: absolute;
    inset: 4%;
    border: 2px dashed var(--mark);
    pointer-events: none;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .board-wrap {
      --disc-light: var(--game-text);
      --disc-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .board-wrap {
    --disc-light: var(--game-text);
    --disc-dark: var(--game-bg);
  }

  /* A hover tint is a nicety on top of the always-visible dots, never the
     only signal, so it is gated to devices that really hover. */
  @media (hover: hover) and (pointer: fine) {
    .square.target:hover {
      background: color-mix(in srgb, var(--mark) 25%, var(--felt));
    }
  }
</style>
