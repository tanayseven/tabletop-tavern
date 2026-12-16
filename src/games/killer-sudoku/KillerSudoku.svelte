<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    badCages,
    cageOfCell,
    clashes,
    describeCell,
    digitForKey,
    directionForKey,
    enter,
    erase,
    highlight,
    isCageHead,
    isSolved,
    move,
    newGame,
    outline,
    statusText,
    valueAt,
    type Game,
  } from './game'
  import { BOX, DIGITS, SIZE, type Digit } from './grid'
  import {
    DIFFICULTIES,
    generate,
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

  /** True when `cell`'s side faces the next box, across the heavier line. */
  function onBoxEdge(cell: number, side: 'top' | 'bottom' | 'left' | 'right') {
    const r = Math.floor(cell / SIZE) % BOX
    const c = (cell % SIZE) % BOX
    if (side === 'top') return r === 0
    if (side === 'bottom') return r === BOX - 1
    if (side === 'left') return c === 0
    return c === BOX - 1
  }

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  /** True while a puzzle is being built; the status line says so. */
  let building = $state(false)
  /** No cell is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  const cellEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const clashing = $derived(game ? clashes(game) : new Set<number>())
  const failing = $derived(game ? badCages(game) : new Set<number>())
  const status = $derived(
    building ? 'Building a puzzle…' : game ? statusText(game) : '',
  )

  /** The board's single tab stop: the selected cell, or the first one. */
  const tabStop = $derived(selected ?? 0)

  /** Bumped by every build and on leaving, so a stale build is dropped. */
  let build = 0

  /**
   * Builds a puzzle after the status line has painted, so a slow device
   * shows "Building a puzzle…" rather than a frozen screen.
   */
  function start(level: PuzzleDifficulty) {
    difficulty = level
    game = null
    selected = null
    building = true
    const ticket = ++build
    const run = () => {
      if (ticket !== build) return
      game = newGame(generate(level, rng))
      building = false
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(run, 0))
    } else {
      setTimeout(run, 0)
    }
  }

  $effect(() => () => {
    build++
  })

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
  {#if difficulty === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`killer-sudoku-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`killer-sudoku-blurb-${level.id}`}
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
         without selecting a cell. The board is always there, empty while a
         puzzle is built, so its space never moves. -->
    <div
      class="board"
      role="group"
      aria-label="Killer Sudoku board"
      aria-busy={building}
      tabindex="-1"
      bind:this={boardEl}
    >
      {#if game}
        {#each BOXES as cells, box (box)}
          <div class="box">
            {#each cells as cell (cell)}
              {@const value = valueAt(game, cell)}
              {@const lit = highlight(game, selected, cell)}
              {@const sides = outline(game, cell)}
              {@const bad = failing.has(game.cageOf[cell])}
              <button
                bind:this={cellEls[cell]}
                class="cell"
                class:selected={lit === 'selected'}
                class:same={lit === 'same'}
                class:in-cage={lit === 'cage'}
                class:peer={lit === 'peer'}
                class:clash={clashing.has(cell)}
                tabindex={cell === tabStop ? 0 : -1}
                aria-label={describeCell(game, cell, clashing, failing)}
                onfocus={() => select(cell)}
                onclick={() => select(cell)}
              >
                <!-- The outline: drawn just inside the cell on the sides that
                     meet another cage, and reaching across the line to its
                     neighbour where the cage carries on. -->
                <span
                  class="edge"
                  class:t={sides.top}
                  class:b={sides.bottom}
                  class:l={sides.left}
                  class:r={sides.right}
                  class:join-t={!sides.top}
                  class:join-b={!sides.bottom}
                  class:join-l={!sides.left}
                  class:join-r={!sides.right}
                  class:wide-t={!sides.top && onBoxEdge(cell, 'top')}
                  class:wide-b={!sides.bottom && onBoxEdge(cell, 'bottom')}
                  class:wide-l={!sides.left && onBoxEdge(cell, 'left')}
                  class:wide-r={!sides.right && onBoxEdge(cell, 'right')}
                  class:bad
                  aria-hidden="true"
                ></span>
                {#if isCageHead(game, cell)}
                  <span class="total" class:bad aria-hidden="true"
                    >{cageOfCell(game, cell).total}</span
                  >
                {/if}
                <span class="digit" aria-hidden="true">{value ?? ''}</span>
              </button>
            {/each}
          </div>
        {/each}
      {/if}
    </div>

    <!-- The pad and the end-of-puzzle buttons share one space, reserved from
         the start, so the board never moves when one gives way to the other.
         Each is hidden with visibility and `inert` rather than removed. -->
    <div class="controls">
      <div
        class="pad"
        class:hidden={solved}
        inert={solved || building}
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
  /* Same shape as the Sudoku screens. The board takes the --game-* set; the
     buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares: cells come
       out at about 44px in the default window and 35px at the minimum. */
    --board-size: min(90vw, 55vh, 420px);
    /* The dashed cage outline, and the warning colour a cage turns when it
       does not add up. Mixed from the palette, never new colours. */
    --cage-line: color-mix(in srgb, var(--game-text) 75%, var(--game-bg));
    --cage-inset: 3px;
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
    line-height: 1.3;
    /* Two lines reserved: once a problem is mentioned the line wraps to two
       at most window sizes, and the board below must not move when it does. */
    min-height: 2.6em;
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
    /* The outline and total are laid over the cell, absolutely, so neither
       ever takes part in sizing it. */
    position: relative;
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-o);
    /* Sized with the board, not the window, so the digit tracks its cell. */
    font-size: calc(var(--board-size) / 17);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Centred, and a little low, to stay clear of the total in the corner. */
  .digit {
    position: relative;
    top: 0.1em;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. The cage tint sits
     between the row/column/box tint and the same-digit highlight. */
  .cell.peer {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .cell.in-cage {
    background: color-mix(in srgb, var(--game-grid) 20%, var(--game-bg));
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
  }

  .cell.clash .digit {
    text-decoration: underline wavy;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.12em;
  }

  /* Same-digit outranks the clash tint, so selecting one of a clashing pair
     still lights its partner; the partner keeps its colour and underline. */
  .cell.clash:not(.selected, .same) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  /* The cage outline: dashed, set just inside the cell so it never hides the
     solid cell and box lines, drawn only on sides facing another cage. Where
     the cage carries on, the box reaches across the line to meet its
     neighbour's, so the dashes run unbroken along the cage. */
  .edge {
    position: absolute;
    inset: var(--cage-inset);
    pointer-events: none;
    border: 0 dashed var(--cage-line);
  }

  .edge.t {
    border-top-width: 1.5px;
  }

  .edge.b {
    border-bottom-width: 1.5px;
  }

  .edge.l {
    border-left-width: 1.5px;
  }

  .edge.r {
    border-right-width: 1.5px;
  }

  .edge.join-t {
    top: -1px;
  }

  .edge.join-b {
    bottom: -1px;
  }

  .edge.join-l {
    left: -1px;
  }

  .edge.join-r {
    right: -1px;
  }

  /* Across the heavier box line the gap is wider. */
  .edge.wide-t {
    top: -2px;
  }

  .edge.wide-b {
    bottom: -2px;
  }

  .edge.wide-l {
    left: -2px;
  }

  .edge.wide-r {
    right: -2px;
  }

  /* A cage that does not add up: the dashes turn solid and heavier, in the
     warning colour, so the change reads by shape and not colour alone. */
  .edge.bad {
    border-style: solid;
    border-color: var(--game-x);
  }

  .edge.bad.t {
    border-top-width: 2.5px;
  }

  .edge.bad.b {
    border-bottom-width: 2.5px;
  }

  .edge.bad.l {
    border-left-width: 2.5px;
  }

  .edge.bad.r {
    border-right-width: 2.5px;
  }

  /* The total sits in the top-left corner on the cell's own background, so
     the outline breaks around it rather than running through it. Sized with
     the board, but never below about 9px. */
  .total {
    position: absolute;
    top: 1px;
    left: 1px;
    padding: 0 1px;
    background: inherit;
    color: var(--game-text);
    font-size: max(9px, calc(var(--board-size) / 40));
    font-weight: 700;
    line-height: 1.1;
    pointer-events: none;
  }

  .total.bad {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-underline-offset: 0.15em;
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
