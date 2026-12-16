<script lang="ts">
  import { tick } from 'svelte'
  import {
    arrow,
    canSlide,
    columnOf,
    isSolved,
    LEVELS,
    levelLabel,
    newGame,
    rowOf,
    tap,
    type Direction,
    type Game,
    type Level,
  } from './game'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'

  /**
   * Injectable so tests can know the deal in advance. The host never passes
   * it.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  // Played alone, so none of the shared setup flow (mode, toss, mark)
  // applies: the only pre-game screen is the difficulty.
  /** `null` until a difficulty is chosen -- the pre-game screen. */
  let game = $state<Game | null>(null)
  let boardEl = $state<HTMLElement | null>(null)

  const solved = $derived(game !== null && isSolved(game.tiles))

  const statusText = $derived.by(() => {
    if (game === null) return ''
    if (solved) {
      return `Solved in ${game.moves} ${game.moves === 1 ? 'move' : 'moves'}!`
    }
    return `${levelLabel(game.level)} · Moves: ${game.moves}`
  })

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
    void focusBoard()
  }

  /** "New Puzzle": a fresh shuffle at the same difficulty, counter at zero. */
  function deal() {
    if (game) game = newGame(game.level, rng)
    void focusBoard()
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
    game = next
    if (isSolved(next.tiles)) return focusEndgame()
    if (document.activeElement !== tileButton(index)) return
    await tick()
    tileButton(next.tiles.indexOf(tile))?.focus()
  }

  function tileButton(index: number): HTMLButtonElement | undefined {
    return boardEl?.querySelectorAll<HTMLButtonElement>('.tile')[index]
  }

  const ARROWS: Record<string, Direction> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
  }

  function keyDown(event: KeyboardEvent) {
    const direction = ARROWS[event.key]
    if (!direction) return
    // Never scroll the page, even when the arrow has nothing to move.
    event.preventDefault()
    if (game === null) return
    const next = arrow(game, direction)
    if (next === game) return
    game = next
    if (isSolved(next.tiles)) void focusEndgame()
  }

  function label(current: Game, index: number): string {
    const tile = current.tiles[index]
    const where = `row ${rowOf(index) + 1}, column ${columnOf(index) + 1}`
    if (tile === null) return `Empty space, ${where}`
    const slidable = !solved && canSlide(current.tiles, index)
    return `Tile ${tile}, ${where}${slidable ? ', can slide' : ''}`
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
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`, as in Advanced Tic Tac Toe: the tiles are
         plain buttons in one flat list, which ARIA's grid model doesn't
         describe. Every tile is its own Tab stop. The board itself takes focus
         only by a click on its frame (tabindex -1), so the arrow keys work from
         there as well as from any tile; the listener catches what bubbles up.
         Cells are keyed by position, not by tile, so a focused cell is never
         torn down when its tile slides away. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      class:solved
      role="group"
      aria-label="Fifteen Puzzle board. Arrow keys slide a tile into the space."
      tabindex="-1"
      bind:this={boardEl}
      onkeydown={keyDown}
    >
      {#each game.tiles as tile, index (index)}
        <!-- The space is a button too, never swapped for another element, so
             focus on a tile survives it sliding away. It is out of the Tab
             order and announced as unavailable, and tapping it does nothing. -->
        <button
          class="tile"
          class:space={tile === null}
          tabindex={tile === null ? -1 : 0}
          aria-disabled={tile === null ? 'true' : undefined}
          aria-label={label(game, index)}
          onclick={() => slide(index)}
        >
          {tile ?? ''}
        </button>
      {/each}
    </div>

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
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens; see TicTacToe.svelte for why the
     pre-game screen stays on the shell tokens while the board takes the
     --game-* set. */
  .game {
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

  /* The shared sizing rule. Sixteen tiles in it make the roomiest board in
     the app: about 100px a tile at the 420px cap, 78px at 400x600. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes, so no row or column ever resizes as the space moves. */
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: 6px;
    padding: 6px;
    background: var(--game-grid);
    border-radius: 8px;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .board:focus-visible {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: 3px;
  }

  /* The face is the board colour warmed a little towards the highlight, so a
     tile reads as a raised piece rather than a hole in the frame. */
  .tile {
    /* Grid items refuse to shrink below their content by default; a two-digit
       number would then blow out a track and un-square the board. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 0;
    border: 2px solid var(--game-grid);
    border-radius: 6px;
    background: color-mix(
      in srgb,
      var(--game-bg) 78%,
      var(--game-win-highlight)
    );
    color: var(--game-text);
    /* Sized with the tile, not the window, so "15" fits at any size. */
    font-size: calc(var(--board-size) / 4 * 0.42);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tile:focus-visible {
    outline: 3px solid var(--game-text);
    outline-offset: -6px;
  }

  /* Sunken, blank and dashed: the space differs from a tile by shape and
     content as well as colour. */
  .tile.space {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    border: 2px dashed var(--game-bg);
    box-shadow: inset 0 3px 6px
      color-mix(in srgb, var(--game-grid) 60%, transparent);
    cursor: default;
  }

  /* The "home" colour, backed up by the status line saying so in words. */
  .board.solved .tile:not(.space) {
    background: color-mix(
      in srgb,
      var(--game-bg) 55%,
      var(--game-win-highlight)
    );
    cursor: default;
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
    .tile,
    .choices button {
      transition: none;
    }
  }
</style>
