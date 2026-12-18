<!--
  Gomoku's online screen. It holds no state of its own: everything comes from
  the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import { pointName, type Stone } from './game'
  import GomokuBoard from './GomokuBoard.svelte'
  import { isOver, playerWith, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const COLOUR_NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

  const state = $derived(view)
  const game = $derived(state.game)
  const result = $derived(game.status)
  const over = $derived(isOver(state))
  const mover = $derived(
    state.colours ? playerWith(state, game.turn) : state.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const colourOf = (player: number) =>
    state.colours ? COLOUR_NAME[state.colours[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      return winner === you
        ? 'You win with five in a row!'
        : `${nameOf(winner)} wins with five in a row.`
    }
    if (result.kind === 'draw') return "The board is full — it's a draw."
    const last =
      game.lastMove === null
        ? ''
        : `${COLOUR_NAME[game.cells[game.lastMove]!]} played ${pointName(game.lastMove)} — `
    const colour = COLOUR_NAME[game.turn]
    if (myTurn) return `${last}Your move (${colour}).`
    return `${last}${nameOf(mover)} to move (${colour}).`
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function colour(stone: Stone) {
    act({ type: 'colour', colour: stone })
  }
</script>

<div class="game">
  {#if !state.colours}
    {#if you === state.tossWinner}
      <h2>You won the toss. Choose your colour</h2>
      <p class="hint">Black moves first and has the advantage.</p>
      <div class="choices">
        <button onclick={() => colour('black')}>Black</button>
        <button onclick={() => colour('white')}>White</button>
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">
        Waiting for them to choose a colour…
      </p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <GomokuBoard
      {game}
      locked={!myTurn}
      onplace={(index) => {
        if (myTurn && game.cells[index] === null) act({ type: 'place', index })
      }}
    />

    <p class="score">
      {nameOf(0)} ({colourOf(0)}): {state.wins[0]} · {nameOf(1)} ({colourOf(
        1,
      )}): {state.wins[1]} · Draws: {state.draws}
    </p>

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a round doesn't shift the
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

  /* Two lines reserved, as at one device, so a status that wraps doesn't push
     the board down mid-game. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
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
