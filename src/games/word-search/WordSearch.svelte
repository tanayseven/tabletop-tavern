<script lang="ts">
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    cancel,
    isSolved,
    newGame,
    select,
    statusParts,
    tap,
    type Game,
  } from './game'
  import { foundText } from './history'
  import LetterGrid from './LetterGrid.svelte'
  import {
    DIFFICULTIES,
    generate,
    type PuzzleDifficulty,
    type Rng,
    type ThemeChoice,
  } from './puzzle'
  import WordList from './WordList.svelte'
  import { THEME_NAMES } from './words'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty, then theme, then play.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let choice = $state<ThemeChoice | null>(null)
  let game = $state<Game | null>(null)

  let grid = $state<ReturnType<typeof LetterGrid>>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const parts = $derived(game ? statusParts(game) : { count: '', note: '' })
  const stats = $derived<Stat[]>(
    game
      ? [
          {
            label: 'Words found',
            value: game.found.length,
            unit: `of ${game.puzzle.placements.length}`,
            pulse: true,
          },
        ]
      : [],
  )

  function chooseDifficulty(level: PuzzleDifficulty) {
    difficulty = level
  }

  function chooseTheme(theme: ThemeChoice) {
    choice = theme
    start()
  }

  /** A fresh puzzle at the chosen difficulty and theme. */
  function start() {
    if (!difficulty || !choice) return
    // "Surprise me" picks again each time, since `generate` does the picking.
    game = newGame(generate(difficulty, choice, rng))
    history.start()
  }

  /** Takes a tap, a drag or a cancel, and records any word it found. */
  function commit(before: Game, next: Game) {
    const found = foundText(before, next)
    if (found) history.add('move', found)
    if (found && isSolved(next)) {
      history.add('result', `All ${next.found.length} words found`)
    }
    game = next
  }

  function goBack() {
    if (difficulty === null) router.navigate('/menu')
    else difficulty = null
  }

  async function newPuzzle() {
    start()
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Land on the grid's tab stop instead.
    await tick()
    grid?.focusCell()
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the grid no
  // longer takes taps.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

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
          aria-describedby={`word-search-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`word-search-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={goBack}>Back</button>
  {:else if game === null}
    <h2>Choose a theme</h2>
    <div class="choices themes">
      <button class="surprise" onclick={() => chooseTheme('surprise')}
        >Surprise me</button
      >
      {#each THEME_NAMES as theme (theme)}
        <button onclick={() => chooseTheme(theme)}>{theme}</button>
      {/each}
    </div>
    <button class="back" onclick={goBack}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = game}
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc(100vh - 246px - var(--hud-row)))"
    >
      {#snippet above()}
        <!-- Keyed on the game, which is a new object after every action that
         changes anything: the text is re-inserted even when it repeats (the
         same rejected selection twice), so it is announced again. -->
        <p class="status" aria-live="polite">
          {#key game}<span
              >{parts.note}<span class="sr-only">{parts.count}</span></span
            >{/key}
        </p>
      {/snippet}
      <!-- Beside the tile when it is above the grid, so the pair takes one
           row. Hidden here because the word list's heading reads it out. -->
      {#snippet actions()}
        <span class="theme" aria-hidden="true">{current.puzzle.theme}</span>
      {/snippet}
      {#snippet surface()}
        <div class="sized">
          <!-- Keyed on the puzzle, so a new one starts with focus on its first
         letter. -->
          {#key current.puzzle}
            <LetterGrid
              bind:this={grid}
              game={current}
              disabled={solved}
              ontap={(cell) => game && commit(game, tap(game, cell))}
              onselect={(from, to) =>
                game && commit(game, select(game, from, to))}
              oncancel={() => game && commit(game, cancel(game))}
            />
          {/key}
        </div>
      {/snippet}
      {#snippet below()}
        <WordList game={current} titled={false} />

        <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the grid never moves when the last word is found. `inert` keeps
         the hidden buttons out of the focus order and the accessibility tree. -->
        <div class="endgame" class:hidden={!solved} inert={!solved}>
          <button bind:this={newPuzzleButton} onclick={newPuzzle}
            >New Puzzle</button
          >
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* In a short window with the tile above the board, the board gives up the
     height the tile takes. */
  .sized {
    --board-size: var(--hud-board);
    display: contents;
  }

  /* Same shape as the other solo puzzles. The grid and word list take the
     --game-* set; the buttons around them stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares. */
    --hud-gap: 6px;
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games, and every row under the grid is kept
       short: at 400x600 on Hard the stage has about 500px, the grid takes 330
       of them, and the status, word list and end buttons share the rest. */
    gap: 6px;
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

  /* Twelve choices: two columns keep them on one screen at the minimum
     window. Surprise me spans both, at the top. */
  .choices.themes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .themes .surprise {
    grid-column: 1 / -1;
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

  .themes button {
    padding: 10px 8px;
    font-size: 1rem;
  }

  .choices button:active,
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover {
      background: var(--btn-hover);
    }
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
    font-size: 0.85rem;
    line-height: 1.25;
    /* Two lines reserved: the longest message wraps to that at the minimum
       window, and the grid below must not move when it does. Wider than the
       grid, so the longest never needs a third. */
    min-height: 2.5em;
    max-width: 440px;
    text-align: center;
  }

  .theme {
    font-size: 0.9rem;
    line-height: 1.2;
    font-weight: 600;
  }

  /* --- Under the list ---------------------------------------------------- */

  .endgame {
    display: flex;
    justify-content: center;
    gap: 12px;
    width: var(--board-size);
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    font-size: 1rem;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
