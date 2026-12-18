<!--
  Advanced Tic Tac Toe's online screen. It holds no state of its own:
  everything comes from the host's view, and every click is a request the host
  may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { Player } from '../shared/grid3'
  import { boardsWon, isPlayable, matchStatus } from './game'
  import { isOver, playerWith, type OnlineState } from './net'
  import UltimateBoard, { POSITIONS } from './UltimateBoard.svelte'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const state = $derived(view)
  const game = $derived(state.game)
  const result = $derived(matchStatus(game))
  const over = $derived(isOver(state))
  const turn = $derived(game.turn)
  const mover = $derived(
    state.marks ? playerWith(state, turn) : state.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)
  const won = $derived(boardsWon(game))

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const markOf = (player: number) => state.marks?.[player] ?? ''

  const where = $derived(
    game.target === null || game.decided[game.target]
      ? 'any board'
      : `the ${POSITIONS[game.target]} board`,
  )

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      return winner === you ? 'You win the match!' : `${nameOf(winner)} wins!`
    }
    if (result.kind === 'draw') return "It's a draw!"
    if (myTurn) return `Your turn (${turn}) — play in ${where}`
    return `${nameOf(mover)}'s turn (${turn}) — play in ${where}`
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function canPlay(board: number, cell: number): boolean {
    return (
      myTurn && game.boards[board][cell] === null && isPlayable(game, board)
    )
  }

  function mark(m: Player) {
    act({ type: 'mark', mark: m })
  }
</script>

<div class="game">
  {#if !state.marks}
    {#if you === state.tossWinner}
      <h2>You won the toss. Pick your mark</h2>
      <p class="hint">The mark you pick moves first.</p>
      <div class="choices">
        <button class="mark" onclick={() => mark('X')}>X</button>
        <button class="mark" onclick={() => mark('O')}>O</button>
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to pick a mark…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <UltimateBoard
      {game}
      {canPlay}
      ontake={(move) =>
        act({ type: 'place', board: move.board, cell: move.cell })}
    />

    <p class="score">
      {nameOf(0)} ({markOf(0)}): {state.wins[0]} · {nameOf(1)} ({markOf(1)}):
      {state.wins[1]} · Draws: {state.draws}
    </p>
    <p class="score boards">Boards won — X: {won.X}, O: {won.O}</p>

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a match doesn't shift the
         board (see CLAUDE.md's layout traps). -->
    <div
      class="choices endgame"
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
    color: var(--text-muted);
    text-align: center;
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .score {
    margin: 0;
    font-size: 18px;
    color: var(--text-muted);
    text-align: center;
  }

  .score.boards {
    font-size: 16px;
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

  .mark {
    font-size: 2rem !important;
    font-weight: 600;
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
