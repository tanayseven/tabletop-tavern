<script lang="ts">
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import BoardGrid from './BoardGrid.svelte'
  import {
    digitForKey,
    enter,
    erase,
    isSolved,
    newGame,
    cellsLeft,
    statusParts,
    type Game,
  } from './game'
  import type { Digit } from './grid'
  import { changeText } from './history'
  import NumberPad from './NumberPad.svelte'
  import {
    DIFFICULTIES,
    generate,
    type PuzzleDifficulty,
    type Rng,
  } from './puzzle'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  /** True while a puzzle is being built; the status line says so. */
  let building = $state(false)
  /** No cell is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  let boardEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const parts = $derived(
    building
      ? { count: '', note: 'Building a puzzle…' }
      : game
        ? statusParts(game)
        : { count: '', note: '' },
  )
  // The tile is there while a puzzle is built, so the board never moves.
  const stats = $derived<Stat[]>([
    { label: 'Cells left', value: game ? cellsLeft(game) : '–' },
  ])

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
      history.start()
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

  /** Takes a change at `cell`; `next` is the same game when it was refused. */
  function commit(before: Game, next: Game, cell: number) {
    if (next === before) return
    history.add('move', changeText(before, next, cell))
    game = next
    if (isSolved(next)) history.add('result', 'Solved!')
  }

  function place(digit: Digit) {
    if (!game || selected === null) return
    commit(game, enter(game, selected, digit), selected)
  }

  function clear() {
    if (!game || selected === null) return
    commit(game, erase(game, selected), selected)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return

    // The arrow keys are the board's own; see BoardGrid.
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
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class="sr-only">{parts.count}</span><span class="note"
            >{parts.note}</span
          >
        </p>
      {/snippet}
      {#snippet surface()}
        <!-- The board is always there, empty while a puzzle is built, so its
         space never moves. -->
        <BoardGrid {game} {building} bind:selected bind:boardEl />
      {/snippet}
      {#snippet below()}
        <!-- The pad and the end-of-puzzle buttons share one space, reserved from
         the start, so the board never moves when one gives way to the other.
         Each is hidden with visibility and `inert` rather than removed. -->
        <div class="controls">
          <NumberPad
            onplace={place}
            onerase={clear}
            hidden={solved}
            {building}
          />

          <div class="endgame" class:hidden={!solved} inert={!solved}>
            <button bind:this={newPuzzleButton} onclick={newPuzzle}
              >New Puzzle</button
            >
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* Same shape as the Sudoku screens. The board takes the --game-* set; the
     buttons around it stay on the shell roles. */
  .game {
    --hud-gap: var(--gap-grid);
    /* The one sizing rule every square board in the app shares: cells come
       out at about 44px in the default window and 35px at the minimum. */
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* Room for the tile above the board at the 400x600 minimum. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 12px;
    }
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

  /* Written to follow the count, which only screen readers hear here. */
  .note {
    display: inline-block;
  }

  .note::first-letter {
    text-transform: uppercase;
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

  .controls {
    display: grid;
    width: var(--board-size);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .controls > :global(.pad),
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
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
    .endgame button:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
