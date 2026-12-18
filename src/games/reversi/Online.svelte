<!--
  Reversi's online screen. It holds no state of its own: everything comes from
  the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Board from './Board.svelte'
  import { counts, legalMoves, status, type Side } from './game'
  import { isOver, playerWith, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_LABEL: Record<Side, string> = { dark: 'Dark', light: 'Light' }

  const state = $derived(view)
  const result = $derived(status(state.game))
  const over = $derived(isOver(state))
  const turn = $derived(state.game.turn)
  const tally = $derived(counts(state.game.board))
  const mover = $derived(
    state.sides ? playerWith(state, turn) : state.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)
  /** Legal squares are only marked for the player to move. */
  const targets = $derived(myTurn ? legalMoves(state.game) : [])

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    state.sides ? SIDE_LABEL[state.sides[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'over') {
      const score = `${tally.dark} to ${tally.light}`
      if (result.winner === null) return `It's a draw, ${score}.`
      const winner = playerWith(state, result.winner)
      const tag = `(${SIDE_LABEL[result.winner]})`
      const loser = result.winner === 'dark' ? 'light' : 'dark'
      const margin = `${tally[result.winner]} to ${tally[loser]}`
      return winner === you
        ? `You win ${tag}, ${margin}!`
        : `${nameOf(winner)} wins ${tag}, ${margin}!`
    }
    const tag = `(${SIDE_LABEL[turn]})`
    const now = myTurn ? `Your turn ${tag}` : `${nameOf(mover)}'s turn ${tag}`
    // The pass stays announced until the next disc is placed.
    if (state.game.passed) {
      const skipped = playerWith(state, state.game.passed)
      const who = skipped === you ? 'You have' : `${nameOf(skipped)} has`
      return `${who} no legal move and must pass. ${now} again.`
    }
    return now
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )
</script>

<div class="game">
  {#if !state.sides}
    {#if you === state.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="hint">
        Dark always moves first. Pick Dark to open the game, or Light to answer.
      </p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'dark' })}>Dark</button
        >
        <button onclick={() => act({ type: 'side', side: 'light' })}
          >Light</button
        >
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <Board
      board={state.game.board}
      lastMove={state.game.lastMove}
      {targets}
      onactivate={(square) => {
        if (targets.includes(square)) act({ type: 'place', square })
      }}
    />

    <p class="score">
      Dark {tally.dark} · Light {tally.light} · Empty {tally.empty}
    </p>
    <p class="score">
      {nameOf(0)} ({sideOf(0)}): {state.wins[0]} · {nameOf(1)} ({sideOf(1)}):
      {state.wins[1]} · Draws: {state.draws}
    </p>

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a round doesn't shift the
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

  /* Two lines reserved, for the longest message: a pass followed by whose
     turn it is. A status line that grew mid-game would push the board down. */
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
    font-size: var(--fs-note);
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
