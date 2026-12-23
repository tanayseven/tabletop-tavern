<!--
  The 15x15 board and its legend on their own: shared by the hot-seat/computer
  game and the online one, which differ only in who decides that a stone can be
  placed. The board keeps its own keyboard cursor.
-->
<script lang="ts">
  import { tick } from 'svelte'
  import {
    CENTRE,
    columnOf,
    GUIDE_POINTS,
    pointName,
    rowOf,
    SIZE,
    type Game,
    type Stone,
  } from './game'

  const COLOUR_NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

  let {
    game,
    locked,
    onplace,
    cursor = $bindable(CENTRE),
  }: {
    game: Game
    /** True when no stone may be placed right now, whatever the point. */
    locked: boolean
    onplace: (index: number) => void
    /** The board's one tab stop; the arrow keys move it. */
    cursor?: number
  } = $props()

  let boardEl = $state<HTMLElement | null>(null)

  const winning = $derived(
    new Set(game.status.kind === 'won' ? game.status.line : ([] as number[])),
  )
  const guides = new Set(GUIDE_POINTS)

  function pointLabel(index: number): string {
    const stone = game.cells[index]
    let label = `${pointName(index)}, ${stone ? `${COLOUR_NAME[stone]} stone` : 'empty'}`
    if (index === game.lastMove) label += ', last move'
    if (winning.has(index)) label += ', part of the winning line'
    return label
  }

  function take(index: number) {
    cursor = index
    onplace(index)
  }

  async function moveCursor(event: KeyboardEvent) {
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()
    // Stops at the edges rather than wrapping.
    const row = Math.min(SIZE - 1, Math.max(0, rowOf(cursor) + delta[0]))
    const column = Math.min(SIZE - 1, Math.max(0, columnOf(cursor) + delta[1]))
    cursor = row * SIZE + column
    await tick()
    boardEl?.querySelector<HTMLElement>(`[data-point="${cursor}"]`)?.focus()
  }
</script>

<!-- `group` rather than `grid`, as in the other board games: one flat run
     of buttons without the row elements ARIA's grid needs. It is still a
     single tab stop -- only the cursor point has tabindex 0, and the arrow
     keys move it. Buttons are never `disabled`, which would take them out
     of the arrow-key path; a click on a taken point simply does nothing. -->
<div class="board" role="group" aria-label="Gomoku board" bind:this={boardEl}>
  {#each game.cells as stone, index (index)}
    <button
      class="point"
      class:guide={guides.has(index)}
      class:black={stone === 'black'}
      class:white={stone === 'white'}
      class:last={index === game.lastMove}
      class:win={winning.has(index)}
      data-point={index}
      tabindex={index === cursor ? 0 : -1}
      aria-disabled={stone !== null || locked}
      aria-label={pointLabel(index)}
      onclick={() => take(index)}
      onfocus={() => (cursor = index)}
      onkeydown={moveCursor}
    >
      {#if stone}
        <!-- Laid over the square, never sized into it, so a stone landing
             can't nudge a track. -->
        <span class="stone" aria-hidden="true"></span>
      {/if}
      {#if index === game.lastMove}
        <span class="dot" aria-hidden="true"></span>
      {/if}
    </button>
  {/each}
</div>

<p class="legend">
  Solid stone: Black. Outlined stone: White. Square dot: last move. Framed
  squares: the winning line.
</p>

<style>
  /* Stones keep their own lightness in both palettes, so "Black" and "White"
     never swap meaning with the theme. In the light palette --game-text is
     the dark end and --game-bg the light end; the dark palette flips them,
     so the blocks below flip them back. */
  .board {
    --stone-black: var(--game-text);
    --stone-white: var(--game-bg);
    /* A mid-tone wood for the board, so the dark stone shows on it in the
       dark palette (where --game-bg is nearly as dark as the stone) and the
       light stone shows on it in the light one. */
    --board-surface: color-mix(
      in srgb,
      var(--game-win-highlight) 35%,
      var(--game-bg)
    );
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .board {
      --stone-black: var(--game-bg);
      --stone-white: var(--game-text);
    }
  }

  :global(:root[data-theme='dark']) .board {
    --stone-black: var(--game-bg);
    --stone-white: var(--game-text);
  }

  /* The shared sizing rule, so one number governs every board. Fifteen squares
     across it is about 27px each in the default window and 21px at the 400x600
     minimum -- the smallest target in the app, accepted rather than solved by
     breaking the rule. */
  .board {
    /* The one-device screen gives up a little for its stats. */
    --board-size: var(--gomoku-board-size, min(90vw, 55vh, 420px));
    display: grid;
    /* Both axes: implicit rows are content-sized, so a square's row would grow
       the moment a stone landed in it. */
    grid-template-columns: repeat(15, 1fr);
    grid-template-rows: repeat(15, 1fr);
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .point {
    position: relative;
    /* Allowed to shrink below its contents, so nothing in a square can blow
       out its track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: var(--board-surface);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .point[aria-disabled='true'] {
    cursor: default;
  }

  /* The centre and star points: a slightly darker square, guidance only. */
  .point.guide {
    background: color-mix(in srgb, var(--game-grid) 22%, var(--board-surface));
  }

  .stone {
    position: absolute;
    inset: 10%;
    border-radius: 50%;
    pointer-events: none;
  }

  .black .stone {
    background: var(--stone-black);
  }

  /* Outlined as well as lighter, so the two differ in shape, not just tone. */
  .white .stone {
    background: var(--stone-white);
    border: 2px solid var(--stone-black);
  }

  /* The last stone played: a small square dot in the opposite colour. */
  .dot {
    position: absolute;
    inset: 38%;
    border-radius: 1px;
    pointer-events: none;
  }

  .black .dot {
    background: var(--stone-white);
  }

  .white .dot {
    background: var(--stone-black);
  }

  /* The winning line: a tinted square and a heavy frame, not colour alone. */
  .point.win {
    background: var(--game-win-highlight);
    box-shadow: inset 0 0 0 3px var(--game-text);
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -1px;
    z-index: 1;
  }

  @media (hover: hover) and (pointer: fine) {
    .point:hover:not([aria-disabled='true']) {
      background: color-mix(
        in srgb,
        var(--game-grid) 15%,
        var(--board-surface)
      );
    }
  }

  .legend {
    margin: 0;
    font-size: 14px;
    color: var(--text-muted);
    text-align: center;
    max-width: 420px;
  }

  @media (prefers-reduced-motion: reduce) {
    .point {
      transition: none;
    }
  }
</style>
