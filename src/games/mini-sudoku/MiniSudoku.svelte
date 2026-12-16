<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import {
    conflicts,
    enter,
    erase,
    highlightOf,
    isGiven,
    isSolved,
    newGame,
    statusText,
    type Game,
  } from './game'
  import { coords, SHAPE, step, type Direction } from './grid'
  import { DIFFICULTIES, generatePuzzle, type PuzzleDifficulty } from './puzzle'

  /**
   * Injectable for the same reason the other games' difficulty randomness is:
   * a test can ask for a known puzzle. The host passes nothing.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /**
   * The only setup this game has. A solo puzzle has one side, so the shared
   * mode / toss / mark flow would be three screens settling nothing; this is
   * "choose a difficulty, then play".
   */
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game>(newGame(Array(SHAPE.cellCount).fill(null)))
  /** No cell is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  const clashes = $derived(conflicts(game))
  const solved = $derived(isSolved(game))
  const status = $derived(statusText(game))

  /** Visual cell order: the board holds six boxes, each box six cells. */
  const BOXES = Array.from({ length: SHAPE.size }, (_, box) =>
    [...Array(SHAPE.cellCount).keys()].filter((i) => SHAPE.boxOf[i] === box),
  )
  const DIGITS = Array.from({ length: SHAPE.size }, (_, d) => d + 1)

  const ARROWS: Record<string, Direction> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  }

  const cellEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()
  let newPuzzleEl = $state<HTMLButtonElement>()

  function start(level: PuzzleDifficulty) {
    difficulty = level
    game = newGame(generatePuzzle(level, rng).givens)
    selected = null
  }

  function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // The button that was just pressed is about to go inert, which would drop
    // focus on the floor. The board is where the next puzzle is played.
    boardEl?.focus()
  }

  function cellLabel(index: number): string {
    const { row, column } = coords(index)
    const value = game.cells[index]
    const what =
      value === null ? 'empty' : isGiven(game, index) ? `given ${value}` : value
    return (
      `row ${row}, column ${column}, ${what}` +
      (clashes.has(index) ? ', conflicts' : '')
    )
  }

  /**
   * One tab stop for the whole board: the selected cell, or the top-left one
   * when nothing is selected yet. Arrow keys move within it.
   */
  function tabIndexOf(index: number): number {
    return index === (selected ?? 0) ? 0 : -1
  }

  async function apply(next: Game) {
    if (next === game) return // a given, a solved board, or no change
    game = next
    if (isSolved(next)) {
      // The pad goes inert under whatever had focus; hand it to New Puzzle,
      // which has just taken the pad's place.
      await tick()
      newPuzzleEl?.focus()
    }
  }

  function place(digit: number) {
    if (selected === null) return
    void apply(enter(game, selected, digit))
  }

  function clear() {
    if (selected === null) return
    void apply(erase(game, selected))
  }

  function onCellKey(event: KeyboardEvent) {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    const next = selected === null ? 0 : step(selected, direction)
    cellEls[next]?.focus()
    selected = next
  }

  /**
   * Digits and erase keys are heard anywhere on the play screen, not only on
   * the board, so a player who has just pressed a pad key can carry on typing.
   * Keys other than 1-6, Backspace and Delete do nothing.
   */
  function onKey(event: KeyboardEvent) {
    if (difficulty === null) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (/^[1-9]$/.test(event.key)) {
      place(Number(event.key))
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      clear()
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="game">
  {#if difficulty === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- The blurb is supplementary text, so the name is given explicitly
             and the blurb attached as a description. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="blurb-{level.id}"
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <!-- `group` rather than `grid`: the DOM is box-major (each box is its own
         2x3 grid, so the heavier box lines come from the gaps between them),
         which isn't the row-major order ARIA's grid promises. Every cell names
         its own row and column instead. tabindex -1 lets New Puzzle hand focus
         here without selecting a cell. -->
    <div
      class="board"
      role="group"
      aria-label="Mini Sudoku board"
      tabindex="-1"
      bind:this={boardEl}
    >
      {#each BOXES as box, b (b)}
        <div class="box">
          {#each box as index (index)}
            {@const highlight = highlightOf(game, selected, index)}
            <button
              class="cell"
              class:given={isGiven(game, index)}
              class:entry={game.cells[index] !== null && !isGiven(game, index)}
              class:selected={highlight === 'selected'}
              class:same={highlight === 'same'}
              class:peer={highlight === 'peer'}
              class:conflict={clashes.has(index)}
              tabindex={tabIndexOf(index)}
              aria-label={cellLabel(index)}
              bind:this={cellEls[index]}
              onfocus={() => (selected = index)}
              onclick={() => (selected = index)}
              onkeydown={onCellKey}
            >
              {game.cells[index] ?? ''}
            </button>
          {/each}
        </div>
      {/each}
    </div>

    <!-- The pad and the end-of-puzzle buttons share one grid cell, so the
         space is the same before and after the solve and the board never
         moves. Both are always rendered; whichever is hidden is also inert, so
         it is out of the focus order and the accessibility tree. -->
    <div class="controls">
      <div
        class="pad"
        class:hidden={solved}
        inert={solved}
        role="group"
        aria-label="Number pad"
      >
        {#each DIGITS as digit (digit)}
          <button class="key" onclick={() => place(digit)}>{digit}</button>
        {/each}
        <button class="key erase" onclick={clear}>Erase</button>
      </div>

      <div class="endgame" class:hidden={!solved} inert={!solved}>
        <button bind:this={newPuzzleEl} onclick={newPuzzle}>New Puzzle</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens: the difficulty screen stays on the
     shell tokens, the board takes the --game-* set. */
  .game {
    /* The shared rule across every square board -- see CLAUDE.md. Thirty-six
       cells in it come out around 68px each in the default window and 54px at
       the 400x600 minimum. Set here rather than on the board so the pad below
       can match its width. */
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices button,
  .endgame button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .board {
    display: grid;
    /* Three bands of two boxes. Both axes are set, at both nesting levels:
       implicit rows are content-sized, so an empty cell's row would be short
       and grow the moment a digit lands in it. */
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 3px;
    padding: 3px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* Focus is only parked here by New Puzzle; the cells draw their own ring. */
  .board:focus {
    outline: none;
  }

  /* A grid item defaults to min-width/min-height: auto and refuses to shrink
     below its content, so a digit could blow out a track. Every item in both
     grids opts out. */
  .box,
  .cell {
    min-width: 0;
    min-height: 0;
  }

  /* No aspect-ratio here: the outer tracks already fix each box, and adding
     it would fight the track distribution. The thin lines between cells are
     lighter than the box lines, so the 2x3 shape reads at a glance. */
  .box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 1px;
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    padding: 0;
    background: var(--game-bg);
    color: var(--game-text);
    /* Derived from the board rather than the viewport, so the digit tracks
       the cell it sits in at every size. */
    font-size: calc(var(--board-size) / 11);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Givens and entries differ by weight as well as colour, so the difference
     never rests on colour alone. */
  .cell.given {
    font-weight: 700;
    color: var(--game-text);
  }

  .cell.entry {
    font-weight: 400;
    color: var(--game-o);
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark boards. Strongest last. */
  .cell.peer {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 14%,
      var(--game-bg)
    );
  }

  .cell.same {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 38%,
      var(--game-bg)
    );
  }

  /* The ring carries the selection for anyone who can't separate the tints. */
  .cell.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-grid);
  }

  /* A clash: warning colour plus a wavy underline, so it reads without
     colour, and ", conflicts" in the cell's label for screen readers. */
  .cell.conflict {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  .cell.conflict:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 16%, var(--game-bg));
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* Hover is a nicety only, so it is gated to devices that have it. */
  @media (hover: hover) and (pointer: fine) {
    .cell:not(.selected, .same, .peer, .conflict):hover {
      background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    }

    .choices button:hover,
    .endgame button:hover,
    .key:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  .choices button:active,
  .endgame button:active,
  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* One cell, two occupants: the pad and the endgame row overlap, so the
     space is reserved from the start whichever is showing. */
  .controls {
    display: grid;
    width: var(--board-size);
  }

  .pad,
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .hidden {
    visibility: hidden;
  }

  /* A single row keeps the pad's height fixed, which matters because the
     screen is height-bound at the minimum size. */
  .pad {
    display: grid;
    grid-template-columns: repeat(6, 1fr) 1.8fr;
    grid-template-rows: 48px;
    gap: 6px;
  }

  .key {
    min-width: 0;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.25rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key.erase {
    font-size: 1rem;
  }

  .endgame {
    display: flex;
    gap: 12px;
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
  }

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .key,
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
