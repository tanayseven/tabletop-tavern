<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    clueSquares,
    describeClue,
    describeSquare,
    digitForKey,
    directionForKey,
    enter,
    erase,
    highlight,
    isSolved,
    move,
    newGame,
    repeats,
    runStates,
    statusText,
    type Game,
    type RunState,
  } from './game'
  import {
    DIFFICULTIES,
    DIGITS,
    generate,
    type Digit,
    type PuzzleDifficulty,
    type Rng,
  } from './puzzle'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  /** No square is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  const squareEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const repeating = $derived(game ? repeats(game) : new Set<number>())
  const states = $derived<RunState[]>(game ? runStates(game) : [])
  const status = $derived(game ? statusText(game) : '')

  const size = $derived(game?.board.size ?? 0)
  const squares = $derived(Array.from({ length: size * size }, (_, i) => i))

  /** For each clue square, the indices of the runs whose totals it shows. */
  const clues = $derived(game ? clueSquares(game) : null)

  /** The board's single tab stop: the selected square, or the first white one. */
  const tabStop = $derived(
    selected ?? game?.board.white.findIndex((w) => w) ?? -1,
  )

  function start(level: PuzzleDifficulty) {
    difficulty = level
    game = newGame(generate(level, rng))
    selected = null
  }

  function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Park it on the board instead -- without selecting a square,
    // since none is selected when a puzzle starts.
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

  function select(square: number) {
    if (!game?.board.white[square]) return
    selected = square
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
      selected = move(game, selected, direction)
      squareEls[selected]?.focus()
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

  /** The text of one total: the number, then a tick or an exclamation mark. */
  function totalText(index: number): string {
    const total = game?.board.runs[index].total ?? 0
    const state = states[index]
    return `${total}${state === 'done' ? '✓' : state === 'wrong' ? '!' : ''}`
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
          aria-describedby={`kakuro-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`kakuro-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <!-- `group` rather than `grid`: the dark squares are not cells a player
         can move to, which ARIA's grid model would promise. Each white square
         names its own row and column instead. tabindex -1 lets New Puzzle
         park focus here without selecting a square. -->
    <div
      class="board"
      role="group"
      aria-label="Kakuro board"
      tabindex="-1"
      style:--n={size}
      bind:this={boardEl}
    >
      {#each squares as square (square)}
        {@const lit = highlight(game, selected, square)}
        {#if game.board.white[square]}
          {@const value = game.entries[square]}
          <button
            bind:this={squareEls[square]}
            class="square cell"
            class:selected={lit === 'selected'}
            class:run={lit === 'run'}
            class:repeat={repeating.has(square)}
            tabindex={square === tabStop ? 0 : -1}
            aria-label={describeSquare(game, square, repeating)}
            aria-current={square === selected ? 'true' : undefined}
            onfocus={() => select(square)}
            onclick={() => select(square)}
          >
            {value ?? ''}
          </button>
        {:else if clues?.has(square)}
          {@const own = clues.get(square)!}
          <div
            class="square clue"
            class:active={lit === 'clue'}
            class:wrong={(own.across !== undefined &&
              states[own.across] === 'wrong') ||
              (own.down !== undefined && states[own.down] === 'wrong')}
            role="img"
            aria-label={describeClue(game, square, states)}
          >
            {#if own.across !== undefined}
              <span
                class="total across"
                class:bad={states[own.across] === 'wrong'}
                >{totalText(own.across)}</span
              >
            {/if}
            {#if own.down !== undefined}
              <span class="total down" class:bad={states[own.down] === 'wrong'}
                >{totalText(own.down)}</span
              >
            {/if}
          </div>
        {:else}
          <div class="square blank" aria-hidden="true"></div>
        {/if}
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
             minimum window; the name lives in the label and the tooltip, as
             on Sudoku's pad. -->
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
  /* Same shape as the Sudoku screen. The board takes the --game-* set; the
     buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares, never grown
       for a bigger puzzle: squares come out at about 70, 52 and 42px in the
       default window for Easy, Medium and Hard, and 55, 41 and 33px at the
       400x600 minimum. */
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
    line-height: 1.3;
    /* Two lines reserved: once a problem is mentioned the line wraps to two
       at most window sizes, and the board below must not move when it does. */
    min-height: 2.6em;
    text-align: center;
  }

  .board {
    /* One square's side, so digits and totals size with the square rather
       than the window. */
    --square: calc(var(--board-size) / var(--n));
    display: grid;
    /* Both axes: implicit rows are content-sized, so an empty square's row
       would be short and grow when a digit lands in it. */
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* Focus is only parked here by New Puzzle; the squares draw their own ring. */
  .board:focus {
    outline: none;
  }

  /* A grid item won't shrink below its content by default, and a two-digit
     total with its mark would otherwise un-square the board at small sizes. */
  .square {
    min-width: 0;
    min-height: 0;
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--square) * 0.55);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. */
  .cell.run {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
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

  /* A repeat is a warning colour plus a heavy underline, so it does not rest
     on colour alone; the square's label announces it too. */
  .cell.repeat {
    color: var(--game-x);
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 0.12em;
  }

  .cell.repeat:not(.selected) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  /* The dark squares are a step lighter than the lines between squares, so
     the grid still reads across a block of them. Their text takes the board
     colour, which contrasts in both palettes because the two swap places. */
  .clue,
  .blank {
    background: color-mix(in srgb, var(--game-grid) 88%, var(--game-bg));
  }

  .clue {
    position: relative;
    color: var(--game-bg);
    /* The diagonal that splits a clue square into its two halves. */
    background-image: linear-gradient(
      to top right,
      transparent calc(50% - 0.75px),
      color-mix(in srgb, var(--game-bg) 55%, var(--game-grid))
        calc(50% - 0.75px),
      color-mix(in srgb, var(--game-bg) 55%, var(--game-grid))
        calc(50% + 0.75px),
      transparent calc(50% + 0.75px)
    );
  }

  /* Absolutely positioned, so a total never takes part in sizing the tracks.
     A third of the square: about 11px tall at Hard's 33px minimum. */
  .total {
    position: absolute;
    font-size: calc(var(--square) * 0.32);
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
  }

  .total.across {
    top: 8%;
    right: 6%;
  }

  .total.down {
    bottom: 8%;
    left: 6%;
  }

  /* A total that cannot work: underlined, with an exclamation mark in the
     text, and a warning ring round the square. */
  .total.bad {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.1em;
  }

  .clue.wrong {
    box-shadow: inset 0 0 0 3px
      color-mix(in srgb, var(--game-x) 65%, var(--game-bg));
  }

  /* The two clues of the selected square's runs. An outline, so it sits
     alongside the warning ring rather than replacing it. */
  .clue.active {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -3px;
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

  /* One row of ten keys the board's width: about 33px each at the minimum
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
