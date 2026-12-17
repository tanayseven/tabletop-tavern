<!--
  Chess's online screen. It holds no game state of its own: everything comes
  from the host's view, and every move is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import ChessBoard from './ChessBoard.svelte'
  import { status, type Move, type Side } from './game'
  import { isOver, playerWith, revive, type OnlineState } from './net'
  import { DRAW_TEXT } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_LABEL: Record<Side, string> = { light: 'Light', dark: 'Dark' }

  const state = $derived(view)
  const game = $derived(revive(state.game))
  const result = $derived(status(game))
  const over = $derived(isOver(state))
  const turn = $derived(game.position.turn)
  const mover = $derived(
    state.sides ? playerWith(state, turn) : state.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)

  /** Your own side at the bottom; a watcher sees it from Light's. */
  const bottom = $derived<Side>(
    you !== null && state.sides ? state.sides[you] : 'light',
  )

  /** Why your last click did nothing. */
  let notice = $state<string | null>(null)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    state.sides ? SIDE_LABEL[state.sides[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'checkmate') {
      const winner = playerWith(state, result.winner)
      return winner === you
        ? 'Checkmate — you win!'
        : `Checkmate — ${nameOf(winner)} wins!`
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]
    if (notice && myTurn) return notice
    const who = myTurn
      ? `Your move (${SIDE_LABEL[turn]})`
      : `${nameOf(mover)} to move (${SIDE_LABEL[turn]})`
    return result.check ? `${who} — check!` : who
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function move(m: Move) {
    notice = null
    act({ type: 'move', ...m })
  }
</script>

<div class="game">
  {#if !state.sides}
    {#if you === state.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="hint">
        Light always moves first. Pick Light to open the game, or Dark to
        answer.
      </p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'light' })}
          >Light</button
        >
        <button onclick={() => act({ type: 'side', side: 'dark' })}>Dark</button
        >
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <ChessBoard
      {game}
      {bottom}
      locked={!myTurn}
      onmove={move}
      onnotice={(text) => (notice = text)}
    />

    <p class="score">
      {nameOf(0)} ({sideOf(0)}) · {nameOf(1)} ({sideOf(1)})
    </p>

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a game doesn't shift the
         board (see CLAUDE.md's layout traps). -->
    <div
      class="choices row endgame"
      class:hidden={!over || you === null}
      inert={!over || you === null}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  {/if}
</div>

<style>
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

  .hint {
    margin: 0;
    max-width: 420px;
    color: var(--text-muted);
    text-align: center;
  }

  /* Two lines reserved, as at one device: the longer draw messages wrap at
     the narrowest window, and a growing status line would push the board. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    max-width: min(90vw, 420px);
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .score {
    margin: 0;
    font-size: 18px;
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  .choices button {
    min-width: 160px;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
