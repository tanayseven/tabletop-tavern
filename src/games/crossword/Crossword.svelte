<script module lang="ts">
  import type { Decks } from './library'

  /**
   * Which puzzles this session has dealt, per level. Module scope rather than
   * component state, because the component is unmounted whenever the player
   * leaves -- and a puzzle abandoned that way still counts as seen, so coming
   * straight back must offer a different one. A reload starts a new session.
   */
  let decks: Decks = {}

  /** For tests: forget what this session has seen. */
  export function resetSession() {
    decks = {}
  }
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import {
    actionForKey,
    answerName,
    apply,
    clickSquare,
    currentIndex,
    isAnswerFilled,
    isSolved,
    newGame,
    selectAnswer,
    squareLabel,
    statusText,
    type Action,
    type Game,
  } from './game'
  import { analyse, DIFFICULTIES, type Direction, type Level } from './grid'
  import { deal } from './library'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** Typewriter order, as on a phone: players already know where keys are. */
  const KEY_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

  const DIRECTIONS: readonly { id: Direction; label: string }[] = [
    { id: 'across', label: 'Across' },
    { id: 'down', label: 'Down' },
  ]

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let level = $state<Level | null>(null)
  let game = $state<Game | null>(null)

  const squareEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const status = $derived(game ? statusText(game) : '')
  /** The answer being typed into; none once solved, so nothing is lit. */
  const current = $derived(game && !solved ? currentIndex(game) : null)
  const currentCells = $derived(
    new Set(game && current !== null ? game.puzzle.answers[current].cells : []),
  )
  const clueText = $derived.by(() => {
    if (!game) return ''
    if (current === null) return 'All answers complete.'
    const answer = game.puzzle.answers[current]
    return `${answerName(answer)}: ${answer.clue}`
  })

  function start(chosen: Level) {
    level = chosen
    const dealt = deal(decks, chosen, rng)
    decks = dealt.decks
    game = newGame(analyse(dealt.spec))
  }

  async function newPuzzle() {
    if (!level) return
    start(level)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Put it on the square the new puzzle starts on instead.
    await tick()
    if (game) squareEls[game.selected]?.focus()
  }

  /** Applies an action, then keeps focus on the selected square if it was in the grid. */
  async function act(action: Action, focusGrid = false) {
    if (!game) return
    game = apply(game, action)
    if (!focusGrid) return
    await tick()
    if (game && !isSolved(game)) squareEls[game.selected]?.focus()
  }

  function click(cell: number) {
    if (!game) return
    game = clickSquare(game, cell)
    // Safari and WebKit webviews (Tauri on macOS) don't focus a button on
    // click, and the arrows, Space and Enter only act on a focused grid.
    squareEls[cell]?.focus()
  }

  function chooseClue(index: number) {
    if (!game) return
    game = selectAnswer(game, index)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return
    const action = actionForKey(event.key, event.shiftKey)
    if (!action) return // Tab among them: the grid never traps the keyboard.

    const target = event.target as Node | null
    const inGrid = !!target && !!boardEl?.contains(target)
    // Arrows, Space and Enter only drive the grid when it has focus, so they
    // never steal scrolling or a focused button's own Space and Enter.
    // Letters and erasing work from anywhere on the screen.
    const gridOnly =
      action.kind === 'arrow' ||
      action.kind === 'toggle' ||
      action.kind === 'clue'
    if (gridOnly && !inGrid) return

    event.preventDefault()
    void act(action, inGrid)
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the keys the
  // player was using have just become inert, which would otherwise drop focus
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
      {#each DIFFICULTIES as option (option.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`crossword-blurb-${option.id}`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`crossword-blurb-${option.id}`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    {@const puzzle = game.puzzle}
    <p class="status" aria-live="polite">{status}</p>

    <!-- A fixed two-line height, so a long clue never pushes the grid down. -->
    <div class="clue-bar">
      <button
        class="step"
        aria-label="Previous clue"
        disabled={solved}
        onclick={() => act({ kind: 'clue', step: -1 })}>‹</button
      >
      <button
        class="clue-text"
        aria-label={solved ? clueText : `${clueText}. Switch direction`}
        disabled={solved}
        onclick={() => act({ kind: 'toggle' })}>{clueText}</button
      >
      <button
        class="step"
        aria-label="Next clue"
        disabled={solved}
        onclick={() => act({ kind: 'clue', step: 1 })}>›</button
      >
    </div>

    <!-- `group` rather than `grid`: black squares are not cells a player can
         reach, and each white square names its own row and column. One tab
         stop, on the selected square; the arrows move between squares. -->
    <div
      class="board"
      role="group"
      aria-label="Crossword grid"
      style:--n={puzzle.size}
      bind:this={boardEl}
    >
      {#each puzzle.solution as letter, cell (cell)}
        {#if letter === null}
          <div class="square block" aria-hidden="true"></div>
        {:else}
          {@const isSelected = !solved && cell === game.selected}
          <button
            bind:this={squareEls[cell]}
            class="square"
            class:selected={isSelected}
            class:word={!isSelected && currentCells.has(cell)}
            aria-current={isSelected ? 'true' : undefined}
            aria-label={squareLabel(game, cell)}
            tabindex={cell === game.selected ? 0 : -1}
            onclick={() => click(cell)}
          >
            <span class="number" aria-hidden="true"
              >{puzzle.numbers[cell] ?? ''}</span
            >
            <span class="letter" aria-hidden="true">{game.entries[cell]}</span>
          </button>
        {/if}
      {/each}
    </div>

    <!-- The keys and the end-of-puzzle buttons share one space, reserved from
         the start, so the grid never moves when one gives way to the other.
         Each is hidden with visibility and `inert` rather than removed. -->
    <div class="controls">
      <div
        class="keyboard"
        class:hidden={solved}
        inert={solved}
        role="group"
        aria-label="Letter keys"
      >
        {#each KEY_ROWS as row, r (row)}
          <div class="key-row">
            {#each row as ch (ch)}
              <button
                class="key"
                aria-label={`Letter ${ch}`}
                onclick={() => act({ kind: 'letter', letter: ch })}>{ch}</button
              >
            {/each}
            {#if r === KEY_ROWS.length - 1}
              <!-- A symbol, because the word does not fit at the minimum
                   window; the name lives in the label and the tooltip. -->
              <button
                class="key erase"
                aria-label="Erase"
                title="Erase"
                onclick={() => act({ kind: 'erase' })}>⌫</button
              >
            {/if}
          </div>
        {/each}
      </div>

      <div class="endgame" class:hidden={!solved} inert={!solved}>
        <button bind:this={newPuzzleButton} onclick={newPuzzle}
          >New Puzzle</button
        >
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>

    <!-- Below the keys and reached by scrolling: the clue bar always shows the
         clue that matters, and the full lists are for browsing. -->
    <div class="lists">
      {#each DIRECTIONS as direction (direction.id)}
        <section aria-label={`${direction.label} clues`}>
          <h3>{direction.label}</h3>
          <ol>
            {#each puzzle.answers as answer, index (index)}
              {#if answer.direction === direction.id}
                {@const filled = isAnswerFilled(game, answer)}
                <li>
                  <button
                    class="clue"
                    class:current={index === current}
                    class:filled
                    aria-current={index === current ? 'true' : undefined}
                    aria-label={`${answerName(answer)}: ${answer.clue}` +
                      (filled ? ', filled' : '')}
                    onclick={() => chooseClue(index)}
                  >
                    <span class="clue-number">{answer.number}</span>
                    <span class="clue-words">{answer.clue}</span>
                  </button>
                </li>
              {/if}
            {/each}
          </ol>
        </section>
      {/each}
    </div>
  {/if}
</div>

<style>
  /* Same shape as the other puzzle screens. The grid takes the --game-* set;
     the buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares: 420px in the
       default window, about 330px at the 400x600 minimum. Squares come out at
       84, 60 and 46px there (66, 47 and 36px at the minimum). */
    --board-size: min(90vw, 55vh, 420px);
    /* A little wider than the grid, as the doc asks: keys about 33px wide at
       the minimum window and about 40px in the default one. */
    --keys-width: min(100%, calc(var(--board-size) + 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games: status, clue bar, grid and keys must all
       fit a 600px-tall window before anything scrolls. At 400x600 the stage
       has 496px for them; the grid alone takes 330. */
    gap: 4px;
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
    font-size: 0.9375rem;
    line-height: 1.25;
    min-height: 1.25em;
    text-align: center;
  }

  .clue-bar {
    display: grid;
    grid-template-columns: 36px 1fr 36px;
    gap: 4px;
    width: var(--keys-width);
  }

  .clue-bar button {
    min-width: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  .clue-bar button:disabled {
    cursor: default;
  }

  .step {
    padding: 0;
    font-size: 1.25rem;
  }

  /* Exactly two lines tall whatever the clue, so the grid below never moves.
     Clues are written to fit; one that doesn't is clipped rather than
     allowed to push the layout. */
  .clue-text {
    --line: 1.2em;
    height: calc(var(--line) * 2 + 8px);
    padding: 4px 8px;
    font-size: 0.875rem;
    line-height: var(--line);
    text-align: left;
    overflow: hidden;
  }

  .board {
    display: grid;
    /* Both axes: implicit rows are content-sized, so an empty square's row
       would be short and grow the moment a letter lands in it. */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    grid-template-rows: repeat(var(--n), minmax(0, 1fr));
    gap: 1px;
    padding: 2px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .square {
    /* A grid item won't shrink below its content by default; at 9x9 the
       letter would otherwise blow out a track. */
    min-width: 0;
    min-height: 0;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .square.block {
    background: var(--game-grid);
    cursor: default;
  }

  /* Sized with the square, not the window, so it tracks the grid at every
     level and size. */
  .letter {
    font-size: calc(var(--board-size) / var(--n) * 0.55);
    font-weight: 600;
    line-height: 1;
  }

  /* Absolutely positioned, so the number never takes part in sizing the
     square -- it is small text that does not need to be tapped. */
  .number {
    position: absolute;
    top: 2px;
    left: 3px;
    font-size: calc(var(--board-size) / var(--n) * 0.26);
    line-height: 1;
    pointer-events: none;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. Neither rests on
     colour alone: the selected square has a heavy outline, the rest of its
     answer an underline. */
  .square.word {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    box-shadow: inset 0 -3px 0 var(--game-win-highlight);
  }

  .square.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 50%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 3px var(--game-grid);
  }

  .square:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  .controls {
    display: grid;
    width: var(--keys-width);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .keyboard,
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .keyboard {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .key-row {
    display: flex;
    justify-content: center;
    gap: 3px;
  }

  /* Ten to a full row. 28px tall at the 400x600 minimum -- the doc's 36px
     does not leave room for the grid above it, measured: three rows at 36px
     overflowed that window by 28px -- and 44px in the default window. */
  .key {
    flex: 0 0 calc((100% - 27px) / 10);
    min-width: 0;
    height: clamp(28px, 6vh - 8px, 44px);
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.125rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key.erase {
    flex-basis: calc((100% - 27px) / 10 * 1.6);
  }

  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .endgame {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 12px 8px;
    font-size: 1.125rem;
  }

  .hidden {
    visibility: hidden;
  }

  /* Side by side where there is room, one above the other where there is not. */
  .lists {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    width: var(--keys-width);
    margin-top: 6px;
  }

  .lists section {
    flex: 1 1 180px;
    min-width: 0;
  }

  h3 {
    margin: 0 0 4px;
    font-size: 1rem;
    font-weight: 600;
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .clue {
    display: flex;
    gap: 6px;
    width: 100%;
    padding: 4px 6px;
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    color: var(--text);
    font-size: 0.9375rem;
    text-align: left;
    cursor: pointer;
  }

  .clue-number {
    flex: none;
    min-width: 1.5em;
    font-weight: 600;
  }

  /* The current clue: tinted and ruled at the side, not tint alone. */
  .clue.current {
    border-left-color: var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Every square filled -- not necessarily right. */
  .clue.filled .clue-words {
    text-decoration: line-through;
    color: var(--text-muted);
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover,
    .key:hover,
    .clue-bar button:hover:not(:disabled) {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }

    .clue:hover {
      text-decoration: underline;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .square,
    .key,
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
