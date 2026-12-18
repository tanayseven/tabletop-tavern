<!--
  The nine small boards on their own: shared by the hot-seat/computer game and
  the online one, which differ only in who decides that a cell can be taken.
-->
<script lang="ts" module>
  /** Read aloud and printed in the status line, so it names a place. */
  export const POSITIONS = [
    'top-left',
    'top-centre',
    'top-right',
    'middle-left',
    'centre',
    'middle-right',
    'bottom-left',
    'bottom-centre',
    'bottom-right',
  ]
</script>

<script lang="ts">
  import { coords } from '../shared/grid3'
  import StrikeThrough from '../shared/StrikeThrough.svelte'
  import {
    isPlayable,
    matchStatus,
    matchWinningLine,
    smallWinningLine,
    type Game,
    type Move,
  } from './game'

  let {
    game,
    canPlay,
    ontake,
  }: {
    game: Game
    canPlay: (board: number, cell: number) => boolean
    ontake: (move: Move) => void
  } = $props()

  const over = $derived(matchStatus(game).kind !== 'in-progress')
  const metaLine = $derived(matchWinningLine(game))

  function describeBoard(index: number): string {
    const owner = game.owners[index]
    if (owner) return `${POSITIONS[index]} board, won by ${owner}`
    if (game.decided[index]) return `${POSITIONS[index]} board, drawn`
    if (!over && isPlayable(game, index)) {
      return `${POSITIONS[index]} board, play here`
    }
    const free = game.boards[index].filter((cell) => cell === null).length
    return `${POSITIONS[index]} board, ${free} cells free`
  }

  function cellLabel(board: number, cell: number): string {
    const { row, column } = coords(cell)
    const mark = game.boards[board][cell]
    // Both positions, because neither alone identifies a cell among 81 -- and
    // the glyph on its own would announce merely as "X".
    return (
      `${POSITIONS[board]} board, row ${row}, column ${column}` +
      `${mark ? `: ${mark}` : ': empty'}`
    )
  }
</script>

<!-- `group` rather than `grid`: three levels of nesting don't map onto
     ARIA's grid/row/gridcell model, and the DOM order here is board-major
     rather than visual-row-major -- better for this game, but not what
     `grid` promises a screen reader. -->
<div class="board" role="group" aria-label="Advanced Tic Tac Toe board">
  {#each game.boards as cells, board (board)}
    <div
      class="board-cell small"
      class:target={!over && game.target === board}
      class:owner-x={game.owners[board] === 'X'}
      class:owner-o={game.owners[board] === 'O'}
      class:drawn={game.decided[board] && game.owners[board] === null}
      class:winning={metaLine?.includes(board)}
      role="group"
      aria-label={describeBoard(board)}
    >
      {#each cells as cell, index (index)}
        <button
          class="board-cell cell"
          class:x={cell === 'X'}
          class:o={cell === 'O'}
          class:last={game.lastMove?.board === board &&
            game.lastMove?.cell === index}
          disabled={!canPlay(board, index)}
          aria-label={cellLabel(board, index)}
          onclick={() => ontake({ board, cell: index })}
        >
          {cell ?? ''}
        </button>
      {/each}

      {#if game.owners[board]}
        {@const won = smallWinningLine(game, board)}
        {#if won}
          <StrikeThrough line={won} weight={0.1} />
        {/if}
        <!-- Absolutely positioned, so a glyph this large never takes part
             in sizing the tracks underneath it. -->
        <span
          class="owner"
          class:x={game.owners[board] === 'X'}
          class:o={game.owners[board] === 'O'}
          aria-hidden="true">{game.owners[board]}</span
        >
      {/if}
    </div>
  {/each}
  {#if metaLine}
    <!-- Last, so it paints over the boards it crosses. -->
    <StrikeThrough line={metaLine} weight={0.06} />
  {/if}
</div>

<style>
  /* Deliberately the same sizing rule as Tic Tac Toe's board, so there is one
     rule to reason about across both games. Nine times the cells in the same
     square makes each one small -- about 39px in the 600x900 desktop window
     and 29px at the 400x600 minimum -- which is accepted rather than solved by
     growing this board past the other one. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    /* Anchors the strike-through drawn over the match-winning line. */
    position: relative;
    display: grid;
    /* Both axes, at *both* nesting levels. Implicit rows are content-sized, so
       a textless cell's row is short and grows the moment a mark lands in it. */
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 8px;
    padding: 8px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* A grid item defaults to min-width/min-height: auto and refuses to shrink
     below its content. At this cell size the owner glyph would blow out a
     track and un-square the board, so every item in either grid opts out. */
  .board-cell {
    min-width: 0;
    min-height: 0;
  }

  .small {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 3px;
    padding: 3px;
    /* Lighter than the outer lines, so the eye reads nine boards rather than
       one grid of eighty-one. No aspect-ratio: the outer rows are already 1fr
       inside a square, and adding it would fight the track distribution. */
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    /* Derived from the board rather than the viewport, so the glyph tracks the
       square it sits in at every size. */
    font-size: calc(var(--board-size) / 16);
    font-weight: 600;
    line-height: 1;
    padding: 0;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .cell.x {
    color: var(--game-x);
  }

  .cell.o {
    color: var(--game-o);
  }

  .cell:hover:not(:disabled) {
    background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
  }

  .cell:disabled {
    cursor: default;
  }

  /* The opponent's last move is easy to lose among 81 cells, and it is the
     thing that explains which board you have been sent to. */
  .cell.last {
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
  }

  /* The board you must play in. On a free move no ring is drawn at all --
     ringing six boards is noise -- and the status line says so instead. */
  .small.target {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  /* Deliberately no opacity fade on the boards you cannot play in. Two reasons:
     with a target set eight of the nine boards are unplayable, so fading is the
     normal state and carries no signal; and opacity blends a board into
     whatever sits behind it, which is --game-grid -- dark in the light palette
     but light in the dark one, so the same rule darkened the cells in one theme
     and washed them out in the other. The ring below carries "play here"
     instead, identically in both. */

  /* A won board keeps its marks: they are the history of how it was won. The
     tint carries the owner, and the glyph carries it again for anyone who
     cannot separate the two hues. */
  .small.owner-x .cell {
    background: color-mix(in srgb, var(--game-x) 18%, var(--game-bg));
  }

  .small.owner-o .cell {
    background: color-mix(in srgb, var(--game-o) 18%, var(--game-bg));
  }

  .small.drawn .cell {
    background: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
  }

  .owner {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--board-size) / 6);
    font-weight: 700;
    line-height: 1;
    opacity: 0.5;
    pointer-events: none;
  }

  .owner.x {
    color: var(--game-x);
  }

  .owner.o {
    color: var(--game-o);
  }

  /* The three boards that won the match, mirroring the winning-cell ring one
     level up. No clash with .target: the match is over, so nothing is a target. */
  .small.winning {
    box-shadow: inset 0 0 0 4px var(--game-win-highlight);
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
