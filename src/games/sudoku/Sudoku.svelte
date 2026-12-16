<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    clashes,
    describeCell,
    digitForKey,
    directionForKey,
    enter,
    erase,
    highlight,
    isGiven,
    isSolved,
    move,
    newGame,
    statusText,
    valueAt,
    type Game,
  } from './game'
  import {
    BOX,
    DIFFICULTIES,
    DIGITS,
    generate,
    SIZE,
    type Digit,
    type PuzzleDifficulty,
    type Rng,
  } from './puzzle'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  /**
   * The cells of each box, in reading order. The board is two nested grids --
   * boxes, then cells -- so the heavy lines between boxes are simply the outer
   * grid's gap, and the DOM order is box-major.
   */
  const BOXES: readonly (readonly number[])[] = Array.from(
    { length: SIZE },
    (_, b) =>
      Array.from({ length: SIZE }, (_, k) => {
        const row = Math.floor(b / BOX) * BOX + Math.floor(k / BOX)
        const column = (b % BOX) * BOX + (k % BOX)
        return row * SIZE + column
      }),
  )

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  /** No cell is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  const cellEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const clashing = $derived(game ? clashes(game) : new Set<number>())
  const status = $derived(game ? statusText(game) : '')

  /** The board's single tab stop: the selected cell, or the first one. */
  const tabStop = $derived(selected ?? 0)

  function start(level: PuzzleDifficulty) {
    difficulty = level
    game = newGame(generate(level, rng))
    selected = null
  }

  function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Park it on the board instead -- without selecting a cell,
    // since no cell is selected when a puzzle starts.
    boardEl?.focus()
  }

  function place(digit: Digit) {
    if (!game || selected === null) return
    game = enter(game, selected, digit)
  }

  function clear() {
    if (!game || selected === null) return
    game = erase(game, selected)
  }

  function select(cell: number) {
    selected = cell
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return

    const direction = directionForKey(event.key)
    if (direction) {
      // Arrows only drive the board when it has focus, so they never steal
      // scrolling or another control's keys.
      const target = event.target as Node | null
      if (selected === null || !target || !boardEl?.contains(target)) return
      event.preventDefault()
      selected = move(selected, direction)
      cellEls[selected]?.focus()
      return
    }

    const digit = digitForKey(event.key)
    if (digit) {
      place(digit)
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      clear()
    }
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the pad the
  // player was using has just become inert, which would otherwise drop focus
  // to the page.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

<svelte:window {onkeydown} />

<div class="game">
  {#if game === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`sudoku-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`sudoku-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <!-- `group` rather than `grid`: the DOM order is box-major, not the
         row-major order ARIA's grid model promises. Each cell names its own
         row and column instead. tabindex -1 lets New Puzzle park focus here
         without selecting a cell. -->
    <div
      class="board"
      role="group"
      aria-label="Sudoku board"
      tabindex="-1"
      bind:this={boardEl}
    >
      {#each BOXES as cells, box (box)}
        <div class="box">
          {#each cells as cell (cell)}
            {@const value = valueAt(game, cell)}
            {@const lit = highlight(game, selected, cell)}
            <button
              bind:this={cellEls[cell]}
              class="cell"
              class:given={isGiven(game, cell)}
              class:entry={value !== null && !isGiven(game, cell)}
              class:selected={lit === 'selected'}
              class:same={lit === 'same'}
              class:peer={lit === 'peer'}
              class:clash={clashing.has(cell)}
              tabindex={cell === tabStop ? 0 : -1}
              aria-label={describeCell(game, cell, clashing)}
              onfocus={() => select(cell)}
              onclick={() => select(cell)}
            >
              {value ?? ''}
            </button>
          {/each}
        </div>
      {/each}
    </div>

    <!-- The pad and the end-of-puzzle buttons share one space, reserved from
         the start, so the board never moves when one gives way to the other.
         Each is hidden with visibility and `inert` rather than removed. -->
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
        <!-- A symbol, because the word does not fit a key this narrow at the
             minimum window; the name lives in the label and the tooltip. -->
        <button
          class="key erase"
          aria-label="Erase"
          title="Erase"
          onclick={clear}>⌫</button
        >
      </div>

      <div class="endgame" class:hidden={!solved} inert={!solved}>
        <button bind:this={newPuzzleButton} onclick={newPuzzle}
          >New Puzzle</button
        >
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens. The board takes the --game-* set;
     the buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares. 81 cells
       under it come out at about 44px in the default window and 35px at the
       400x600 minimum -- one level of boxes costs less than Advanced Tic Tac
       Toe's nine separated boards. */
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
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:active,
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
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

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .board {
    display: grid;
    /* Both axes, at both nesting levels: implicit rows are content-sized, so
       an empty cell's row would be short and grow when a digit lands in it. */
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    /* The heavy lines between boxes. */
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

  .box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    /* The thin lines between cells: lighter as well as narrower, so the
       board reads as nine boxes at a glance. */
    gap: 1px;
    background: color-mix(in srgb, var(--game-grid) 40%, var(--game-bg));
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
  }

  .cell {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    /* Sized with the board, not the window, so the digit tracks its cell. */
    font-size: calc(var(--board-size) / 17);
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
     they read the same over the light and dark --game-bg. */
  .cell.peer {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .cell.same {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--game-bg)
    );
  }

  .cell.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 50%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* A clash is a warning colour plus an underline, so it does not rest on
     colour alone; the cell's label announces it too. */
  .cell.clash {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  /* Same-digit outranks the clash tint, so selecting one of a clashing pair
     still lights its partner; the partner keeps its colour and underline. */
  .cell.clash:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  .controls {
    display: grid;
    width: var(--board-size);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .pad,
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
  }

  /* One row of ten keys the board's width: about 29px each at the minimum
     window, and a full 44px tall, which is what a finger needs. */
  .pad {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    grid-template-rows: 44px;
    gap: 4px;
  }

  .key {
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.25rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .endgame {
    display: flex;
    gap: 12px;
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 0 8px;
    font-size: 1.125rem;
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover,
    .key:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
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
