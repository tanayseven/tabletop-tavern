<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    isSolved,
    mark,
    newGame,
    statusText,
    type Action,
    type Game,
    type Tool,
  } from './game'
  import {
    DIFFICULTIES,
    generate,
    type PuzzleDifficulty,
    type Rng,
  } from './puzzle'
  import PuzzleGrid from './PuzzleGrid.svelte'
  import ToolSwitch from './ToolSwitch.svelte'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  let tool = $state<Tool>('shade')
  /** The selected cell: the grid's single tab stop, and the tinted cross. */
  let selected = $state(0)

  let grid = $state<PuzzleGrid>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const status = $derived(game ? statusText(game) : '')

  function start(level: PuzzleDifficulty) {
    difficulty = level
    // Pass the last puzzle along so New Puzzle never deals the same one.
    game = newGame(generate(level, rng, game?.puzzle))
    tool = 'shade'
    selected = 0
  }

  async function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Land on the grid's tab stop instead.
    await tick()
    grid?.focusSelected()
  }

  function apply(cell: number, action: Action) {
    if (!game) return
    game = mark(game, cell, action)
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the tool switch
  // has just become inert, and the grid no longer takes marks.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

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
          aria-describedby={`nonograms-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`nonograms-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <PuzzleGrid
      bind:this={grid}
      {game}
      {tool}
      bind:selected
      locked={solved}
      onmark={apply}
    />

    <!-- The tool switch and the end-of-puzzle buttons share one space,
         reserved from the start, so the grid never moves when one gives way
         to the other. Each is hidden with visibility and `inert`. -->
    <div class="controls">
      <ToolSwitch bind:tool hidden={solved} />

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
  /* Same shape as the Sudoku screens. The puzzle takes the --game-* set; the
     buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares -- here it
       holds the clues as well as the cells. */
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
    font-size: 1rem;
    line-height: 1.3;
    /* Three lines reserved: the over-full warning lengthens the text to that
       at the minimum window, and the grid below must not move when it
       appears. */
    min-height: 3.9em;
    max-width: var(--board-size);
    text-align: center;
  }

  /* --- Under the grid ---------------------------------------------------- */

  .controls {
    display: grid;
    width: var(--board-size);
  }

  /* The tool switch sits in the same cell, so the space is the larger of
     the two from the start. */
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    gap: 12px;
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 8px;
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
