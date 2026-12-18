<!--
  Four in a Row's online screen. It holds no state of its own: everything comes
  from the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Board from './Board.svelte'
  import { ROWS, status, type Side } from './game'
  import { isOver, playerWith, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_NAME: Record<Side, string> = { solid: 'Solid', ring: 'Ring' }
  const SIDES: readonly Side[] = ['solid', 'ring']

  const state = $derived(view)
  const result = $derived(status(state.game))
  const over = $derived(isOver(state))
  const turn = $derived(state.game.turn)
  const mover = $derived(
    state.sides ? playerWith(state, turn) : state.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    state.sides ? SIDE_NAME[state.sides[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      const tag = `(${SIDE_NAME[result.winner]})`
      return winner === you
        ? `You win ${tag} — four in a row!`
        : `${nameOf(winner)} wins ${tag} — four in a row!`
    }
    if (result.kind === 'draw') {
      return "It's a draw — the board is full with no four in a row."
    }
    const tag = `(${SIDE_NAME[turn]})`
    return myTurn ? `Your turn ${tag}` : `${nameOf(mover)}'s turn ${tag}`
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
      <h2>You won the toss. Pick your side</h2>
      <p class="hint">The side you pick drops first.</p>
      <div class="choices row">
        {#each SIDES as side (side)}
          <button class="side" onclick={() => act({ type: 'side', side })}>
            <span class="swatch {side}" aria-hidden="true"></span>
            {SIDE_NAME[side]}
          </button>
        {/each}
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to pick a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <Board
      game={state.game}
      canDrop={(column) => myTurn && state.game.heights[column] < ROWS}
      ontake={(column) => {
        if (myTurn && state.game.heights[column] < ROWS) {
          act({ type: 'drop', column })
        }
      }}
    />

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

  .side {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-weight: 600;
  }

  .swatch {
    width: 1.5em;
    height: 1.5em;
    border-radius: 50%;
  }

  .swatch.solid {
    background: var(--game-x);
  }

  .swatch.ring {
    border: 0.3em solid var(--game-o);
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
