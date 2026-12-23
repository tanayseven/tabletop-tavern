<script lang="ts">
  import {
    blockedReport,
    keepGoing,
    keyDirection,
    move,
    newGame,
    report,
    type Direction,
    type Game,
  } from './game'
  import Board from './Board.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { outcomeText, slideText } from './history'
  import Directions from './Directions.svelte'
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'

  /**
   * Both injectable so tests can know where the new tiles land and start from
   * a rigged position. The host passes neither.
   */
  let { rng = Math.random, initial }: { rng?: Rng; initial?: Game } = $props()

  // There is no opponent and nothing to set up, so this game skips the shared
  // setup flow entirely: opening it goes straight to a board.
  // svelte-ignore state_referenced_locally
  let game = $state<Game>(initial ?? newGame(rng))
  const history = createHistory()
  history.start()
  /** Set by a move that changed nothing; cleared by the next real one. */
  let blocked = $state<Direction | null>(null)
  /** Set by Keep Going; cleared by the next move, real or not. */
  let resumed = $state(false)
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

  const stats = $derived([
    { label: 'Score', value: game.score, pulse: true },
    { label: 'Moves', value: game.moves },
  ])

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
    history.add('move', slideText(next))
    const outcome = outcomeText(next)
    if (outcome !== null) history.add('result', outcome)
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
    history.start()
    void handOff(from, directionsEl)
  }

  function resume() {
    game = keepGoing(game)
    history.add('note', 'Kept going')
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
</script>

<svelte:window {onkeydown} />

<div class="game">
  <HudLayout {stats} {history}>
    {#snippet above()}
      <p class="status" aria-live="polite">{statusText}</p>
    {/snippet}
    {#snippet actions()}
      <button class="tool" onclick={deal}>Restart</button>
    {/snippet}
    {#snippet surface()}
      <Board
        cells={game.cells}
        spawned={game.spawned}
        merged={game.merged}
        onswipe={slide}
      />
    {/snippet}
    {#snippet below()}
      <Directions disabled={ended} onslide={slide} bind:el={directionsEl} />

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
    {/snippet}
  </HudLayout>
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
