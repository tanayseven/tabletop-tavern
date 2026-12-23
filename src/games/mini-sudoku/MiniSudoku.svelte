<script lang="ts">
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import BoardGrid from './BoardGrid.svelte'
  import {
    enter,
    erase,
    isSolved,
    newGame,
    cellsLeft,
    statusParts,
    type Game,
  } from './game'
  import { SHAPE } from './grid'
  import { changeText } from './history'
  import NumberPad from './NumberPad.svelte'
  import { DIFFICULTIES, generatePuzzle, type PuzzleDifficulty } from './puzzle'

  /**
   * Injectable for the same reason the other games' difficulty randomness is:
   * a test can ask for a known puzzle. The host passes nothing.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  /**
   * The only setup this game has. A solo puzzle has one side, so the shared
   * mode / toss / mark flow would be three screens settling nothing; this is
   * "choose a difficulty, then play".
   */
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game>(newGame(Array(SHAPE.cellCount).fill(null)))
  /** No cell is selected when a puzzle starts. */
  let selected = $state<number | null>(null)

  const solved = $derived(isSolved(game))
  const parts = $derived(game ? statusParts(game) : { count: '', note: '' })
  const stats = $derived<Stat[]>(
    game ? [{ label: 'Cells left', value: cellsLeft(game) }] : [],
  )

  let boardEl = $state<HTMLElement>()
  let newPuzzleEl = $state<HTMLButtonElement>()

  function start(level: PuzzleDifficulty) {
    difficulty = level
    game = newGame(generatePuzzle(level, rng).givens)
    history.start()
    selected = null
  }

  function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // The button that was just pressed is about to go inert, which would drop
    // focus on the floor. The board is where the next puzzle is played.
    boardEl?.focus()
  }

  async function apply(next: Game, cell: number) {
    if (next === game) return // a given, a solved board, or no change
    history.add('move', changeText(game, next, cell))
    game = next
    if (isSolved(next)) {
      history.add('result', 'Solved!')
      // The pad goes inert under whatever had focus; hand it to New Puzzle,
      // which has just taken the pad's place.
      await tick()
      newPuzzleEl?.focus()
    }
  }

  function place(digit: number) {
    if (selected === null) return
    void apply(enter(game, selected, digit), selected)
  }

  function clear() {
    if (selected === null) return
    void apply(erase(game, selected), selected)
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
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class="sr-only">{parts.count}</span><span class="note"
            >{parts.note}</span
          >
        </p>
      {/snippet}
      {#snippet surface()}
        <BoardGrid {game} bind:selected bind:boardEl />
      {/snippet}
      {#snippet below()}
        <!-- The pad and the end-of-puzzle buttons share one grid cell, so the
         space is the same before and after the solve and the board never
         moves. Both are always rendered; whichever is hidden is also inert, so
         it is out of the focus order and the accessibility tree. -->
        <div class="controls">
          <NumberPad onplace={place} onerase={clear} hidden={solved} />

          <div class="endgame" class:hidden={!solved} inert={!solved}>
            <button bind:this={newPuzzleEl} onclick={newPuzzle}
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
  /* Same shape as the Tic Tac Toe screens: the difficulty screen stays on the
     shell tokens, the board takes the --game-* set. */
  .game {
    --hud-gap: var(--gap-grid);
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
    min-height: 1.3em;
    text-align: center;
  }

  /* Hover is a nicety only, so it is gated to devices that have it. */
  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  .choices button:active,
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* One cell, two occupants: the pad and the endgame row overlap, so the
     space is reserved from the start whichever is showing. */
  .controls {
    display: grid;
    width: var(--board-size);
  }

  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    gap: 12px;
  }

  .hidden {
    visibility: hidden;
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
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
