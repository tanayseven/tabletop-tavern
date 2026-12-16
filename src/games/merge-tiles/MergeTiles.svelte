<script lang="ts">
  import {
    blockedReport,
    isDeep,
    keepGoing,
    keyDirection,
    move,
    newGame,
    report,
    shadeOf,
    SIZE,
    swipeDirection,
    TARGET,
    where,
    type Cell,
    type Direction,
    type Game,
  } from './game'
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'

  /**
   * Both injectable so tests can know where the new tiles land and start from
   * a rigged position. The host passes neither.
   */
  let { rng = Math.random, initial }: { rng?: Rng; initial?: Game } = $props()

  /** A swipe shorter than this fraction of a cell is a tap. */
  const SWIPE_FRACTION = 1 / 5

  // There is no opponent and nothing to set up, so this game skips the shared
  // setup flow entirely: opening it goes straight to a board.
  // svelte-ignore state_referenced_locally
  let game = $state<Game>(initial ?? newGame(rng))
  /** Set by a move that changed nothing; cleared by the next real one. */
  let blocked = $state<Direction | null>(null)
  /** Set by Keep Going; cleared by the next move, real or not. */
  let resumed = $state(false)
  let boardEl = $state<HTMLElement | null>(null)
  let directionsEl = $state<HTMLElement | null>(null)
  let endgameEl = $state<HTMLElement | null>(null)

  const ended = $derived(game.phase !== 'playing')
  const statusText = $derived(
    blocked !== null
      ? blockedReport(blocked)
      : resumed
        ? `Keep going. Score ${game.score}.`
        : report(game),
  )

  const BUTTONS: { direction: Direction; arrow: string; label: string }[] = [
    { direction: 'up', arrow: '↑', label: 'Up' },
    { direction: 'left', arrow: '←', label: 'Left' },
    { direction: 'down', arrow: '↓', label: 'Down' },
    { direction: 'right', arrow: '→', label: 'Right' },
  ]

  /** Every input -- key, swipe or button -- ends up here. */
  function slide(direction: Direction) {
    if (game.phase !== 'playing') return
    resumed = false
    const next = move(game, direction, rng)
    if (next === game) {
      blocked = direction
      return
    }
    blocked = null
    game = next
    if (next.phase !== 'playing') void handOff(directionsEl, endgameEl)
  }

  /**
   * Moves focus from a row that is about to be disabled or hidden to the one
   * taking over, but only if it was there: a button that goes disabled or
   * inert under the focus drops it on the page, and a keyboard or switch
   * player would have to find their way back from the top.
   */
  async function handOff(from: HTMLElement | null, to: HTMLElement | null) {
    if (from === null || !from.contains(document.activeElement)) return
    await tick()
    to?.querySelector('button')?.focus()
  }

  /** Restart and Play Again both: a fresh board, without asking. */
  function deal() {
    blocked = null
    resumed = false
    const from = ended ? endgameEl : null
    game = newGame(rng)
    void handOff(from, directionsEl)
  }

  function resume() {
    game = keepGoing(game)
    resumed = true
    void handOff(endgameEl, directionsEl)
  }

  // --- Keyboard -------------------------------------------------------------
  // On the window, so the keys work wherever focus is on this screen; nothing
  // else here uses the arrows. Handled keys never scroll the page.
  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const direction = keyDirection(event.key)
    if (direction === null) return
    event.preventDefault()
    slide(direction)
  }

  // --- Swipe ----------------------------------------------------------------
  // Plain variables rather than state: none of this is ever drawn.
  let swipeStart: { id: number; x: number; y: number } | null = null

  function pointerDown(event: PointerEvent) {
    swipeStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function pointerUp(event: PointerEvent) {
    if (swipeStart === null || swipeStart.id !== event.pointerId) return
    const dx = event.clientX - swipeStart.x
    const dy = event.clientY - swipeStart.y
    swipeStart = null
    const cell = (boardEl?.clientWidth ?? 0) / SIZE
    const direction = swipeDirection(dx, dy, cell * SWIPE_FRACTION)
    if (direction !== null) slide(direction)
  }

  function pointerCancel() {
    swipeStart = null
  }

  // --- Drawing --------------------------------------------------------------
  function cellLabel(index: number, cell: Cell): string {
    const place = where(index).replace(/^r/, 'R')
    if (cell === null) return `${place}: empty`
    let label = `${place}: ${cell}`
    if (game.spawned === index) label += ', new'
    if (game.merged.includes(index)) label += ', just merged'
    return label
  }

  /**
   * The number's size as a fraction of the cell, stepping down with its digit
   * count so that even a six-digit tile fits on one line in the smallest cell.
   */
  function textScale(cell: number): number {
    const SCALE = [0.5, 0.5, 0.44, 0.36, 0.28, 0.23, 0.19]
    return SCALE[Math.min(String(cell).length, SCALE.length - 1)]
  }
</script>

<svelte:window {onkeydown} />

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <div class="toolbar">
    <span class="readout">Score {game.score} · Moves {game.moves}</span>
    <button class="tool" onclick={deal}>Restart</button>
  </div>

  <!-- `group` rather than `grid`, as in the other games: sixteen cells in one
       flat list, which ARIA's grid/row/gridcell model doesn't describe. The
       cells aren't controls -- the tiles move together, never one at a time --
       so each is an image whose label says what it holds. -->
  <div
    class="board"
    role="group"
    aria-label="Merge Tiles board"
    bind:this={boardEl}
    onpointerdown={pointerDown}
    onpointerup={pointerUp}
    onpointercancel={pointerCancel}
  >
    {#each game.cells as cell, index (index)}
      <div
        class="cell"
        class:tile={cell !== null}
        class:deep={cell !== null && isDeep(cell)}
        class:target={cell !== null && cell >= TARGET}
        class:new={game.spawned === index}
        class:merged={game.merged.includes(index)}
        style:--shade={cell === null ? undefined : `${shadeOf(cell)}%`}
        style:--scale={cell === null ? undefined : textScale(cell)}
        role="img"
        aria-label={cellLabel(index, cell)}
      >
        {cell ?? ''}
      </div>
    {/each}
  </div>

  <div class="directions" bind:this={directionsEl}>
    {#each BUTTONS as button (button.direction)}
      <button
        class="tool"
        aria-label={button.label}
        disabled={ended}
        onclick={() => slide(button.direction)}
      >
        <span aria-hidden="true">{button.arrow}</span>
        {button.label}
      </button>
    {/each}
  </div>

  <!-- Always rendered, only hidden, so the row keeps its space in the column
       and the board doesn't move when the game is won or lost. `inert` keeps
       the hidden buttons out of the focus order and the accessibility tree. -->
  <div
    class="endgame"
    class:hidden={!ended}
    inert={!ended}
    bind:this={endgameEl}
  >
    {#if game.phase === 'won'}
      <button onclick={resume}>Keep Going</button>
    {/if}
    <button onclick={deal}>Play Again</button>
    <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
  </div>
</div>

<style>
  /* Same shape as the other game screens; see TicTacToe.svelte for why the
     buttons stay on the shell tokens while the board takes the --game-* set. */
  .game {
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    /* A step tighter than the Tic Tac Toe screens: this column has a toolbar
       and a row of direction buttons theirs doesn't, and the whole stack has
       to fit the 400x600 minimum. */
    gap: var(--pad-btn);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 1.125rem;
    /* Two lines reserved: the longest reports wrap at the smallest window, and
       a status that grew a line mid-game would push the board down. */
    min-height: 2.6em;
    max-width: var(--board-size);
    text-align: center;
  }

  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: var(--board-size);
    white-space: nowrap;
  }

  .readout {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tool,
  .endgame button {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tool {
    padding: 6px 12px;
    font-size: 1rem;
  }

  .tool:hover:not(:disabled),
  .endgame button:hover {
    background: var(--btn-hover);
  }

  .tool:active:not(:disabled),
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .tool:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  /* The shared sizing rule. Sixteen cells in it are the largest in the app:
     about 95px at the 420px cap and 72px at the 400x600 minimum. */
  .board {
    display: grid;
    /* Both axes, so an empty row can't be shorter than one holding a tile. */
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: 8px;
    padding: 8px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
    /* The board reads its own swipes; the browser must not scroll or zoom on
       them, and a drag must not select the numbers. */
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }

  .cell {
    /* Grid items refuse to shrink below their content by default; a long
       number would then blow out a track and un-square the board. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    white-space: nowrap;
    background: var(--game-bg);
    color: var(--game-text);
    /* The cell's own width: the board less its padding and three gaps. */
    font-size: calc((var(--board-size) - 40px) / 4 * var(--scale, 0.5));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  /* Tiles deepen towards the grid colour as they grow, which darkens them in
     the light palette and lightens them in the dark one -- either way away from
     the empty cells. Mixed rather than faded, so the step reads the same in
     both. The number is what carries the meaning; the shade only helps. */
  .cell.tile {
    background: color-mix(
      in srgb,
      var(--game-grid) var(--shade),
      var(--game-bg)
    );
    /* A frame, so even the palest tile reads as a tile and not a gap. */
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  /* Past the middle of the range the board colour is the ink that contrasts. */
  .cell.deep {
    color: var(--game-bg);
  }

  .cell.target {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  /* The two marks are shapes, not tints, in the tile's own ink, so each
     contrasts with whatever shade it sits on in either palette. */
  .cell.new {
    outline: 3px dashed currentColor;
    outline-offset: -8px;
  }

  .cell.merged {
    outline: 3px solid currentColor;
    outline-offset: -8px;
  }

  /* Four buttons sharing the board's width, on one line at any size. */
  .directions {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    width: var(--board-size);
  }

  .directions .tool {
    min-width: 0;
    padding: 8px 4px;
    white-space: nowrap;
    overflow: hidden;
  }

  .endgame {
    display: flex;
    flex-wrap: nowrap;
    justify-content: center;
    gap: 8px;
    width: var(--board-size);
  }

  .endgame button {
    flex: 1 1 0;
    min-width: 0;
    padding: 10px 4px;
    font-size: 1rem;
    white-space: nowrap;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .tool,
    .endgame button {
      transition: none;
    }
  }
</style>
