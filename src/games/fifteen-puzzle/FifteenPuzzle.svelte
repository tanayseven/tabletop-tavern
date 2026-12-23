<script lang="ts">
  import { tick } from 'svelte'
  import {
    arrow,
    isSolved,
    LEVELS,
    levelLabel,
    newGame,
    tap,
    type Direction,
    type Game,
    type Level,
  } from './game'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { slideText } from './history'
  import Board from './Board.svelte'

  /**
   * Injectable so tests can know the deal in advance. The host never passes
   * it.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  // Played alone, so none of the shared setup flow (mode, toss, mark)
  // applies: the only pre-game screen is the difficulty.
  /** `null` until a difficulty is chosen -- the pre-game screen. */
  let game = $state<Game | null>(null)
  let boardEl = $state<HTMLElement | null>(null)

  const solved = $derived(game !== null && isSolved(game.tiles))

  const solvedText = $derived(
    game === null
      ? ''
      : `Solved in ${game.moves} ${game.moves === 1 ? 'move' : 'moves'}!`,
  )

  let endgameEl = $state<HTMLElement | null>(null)

  /**
   * The pressed difficulty button (or New Puzzle, which goes inert) would
   * otherwise drop focus on the page. The board takes it instead, so the arrow
   * keys work straight away.
   */
  async function focusBoard() {
    await tick()
    boardEl?.focus()
  }

  /**
   * At the moment of solving, a focused tile stops doing anything; the player
   * is handed on to the end-of-puzzle row that just appeared.
   */
  async function focusEndgame() {
    if (!boardEl?.contains(document.activeElement)) return
    await tick()
    endgameEl?.querySelector('button')?.focus()
  }

  function start(level: Level) {
    game = newGame(level, rng)
    history.start()
    void focusBoard()
  }

  /** "New Puzzle": a fresh shuffle at the same difficulty, counter at zero. */
  function deal() {
    if (game) game = newGame(game.level, rng)
    history.start()
    void focusBoard()
  }

  function commit(before: Game, next: Game) {
    history.add('move', slideText(before, next))
    game = next
    if (isSolved(next.tiles)) history.add('result', solvedText)
  }

  /**
   * Taps the tile at `index`. Focus follows the tapped tile to where it lands,
   * so a keyboard player pressing Enter can keep pushing the same tile.
   */
  async function slide(index: number) {
    if (game === null) return
    const tile = game.tiles[index]
    const next = tap(game, index)
    if (next === game) return
    commit(game, next)
    if (isSolved(next.tiles)) return focusEndgame()
    if (document.activeElement !== tileButton(index)) return
    await tick()
    tileButton(next.tiles.indexOf(tile))?.focus()
  }

  function tileButton(index: number): HTMLButtonElement | undefined {
    return boardEl?.querySelectorAll<HTMLButtonElement>('.tile')[index]
  }

  function arrowKey(direction: Direction) {
    if (game === null) return
    const next = arrow(game, direction)
    if (next === game) return
    commit(game, next)
    if (isSolved(next.tiles)) void focusEndgame()
  }
</script>

<div class="game">
  {#if game === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each LEVELS as option (option.id)}
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`fifteen-puzzle-${option.id}-blurb`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`fifteen-puzzle-${option.id}-blurb`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = game}
    <HudLayout stats={[{ label: 'Moves', value: game.moves }]} {history}>
      {#snippet above()}
        <!-- The tile shows the moves; here they are only read out. -->
        <p class="status" aria-live="polite">
          {#if solved}{solvedText}{:else}{levelLabel(current.level)}<span
              class="sr-only">{` · Moves: ${current.moves}`}</span
            >{/if}
        </p>
      {/snippet}
      {#snippet surface()}
        <Board
          tiles={current.tiles}
          {solved}
          bind:boardEl
          ontap={slide}
          onarrow={arrowKey}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the board doesn't move at the moment of solving. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
        <div
          class="choices row endgame"
          class:hidden={!solved}
          inert={!solved}
          bind:this={endgameEl}
        >
          <button onclick={deal}>New Puzzle</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens; see TicTacToe.svelte for why the
     pre-game screen stays on the shell tokens while the board takes the
     --game-* set. */
  .game {
    --hud-gap: var(--gap-grid);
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

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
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

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    font-variant-numeric: tabular-nums;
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

  .back:hover {
    color: var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
