<!--
  Dots and Boxes' online screen. It holds no state of its own: everything comes
  from the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Board from './Board.svelte'
  import { geometryOf, other, scores, status, type Player } from './game'
  import { isOver, playerWith, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const room = $derived(view)
  const game = $derived(room.game)
  const result = $derived(status(game))
  const over = $derived(isOver(room))
  const score = $derived(scores(game))
  const mover = $derived(
    room.marks ? playerWith(room, game.turn) : room.tossWinner,
  )
  const myTurn = $derived(you !== null && you === mover && !over)

  let focusLine = $state(0)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const markOf = (player: number) => room.marks?.[player] ?? ''

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') return `It's a draw, ${score.X} boxes each.`
    if (result.kind === 'won') {
      const winner = playerWith(room, result.winner)
      const hi = score[result.winner]
      const lo = score[other(result.winner)]
      return winner === you
        ? `You win, ${hi} boxes to ${lo}!`
        : `${nameOf(winner)} wins (${result.winner}), ${hi} boxes to ${lo}.`
    }
    const mark = game.turn
    if (game.lastClaimed > 0) {
      const what = game.lastClaimed === 2 ? '2 boxes!' : 'Box!'
      return myTurn
        ? `${what} You draw again (${mark})`
        : `${what} ${nameOf(mover)} draws again (${mark})`
    }
    return myTurn ? `Your turn (${mark})` : `${nameOf(mover)}'s turn (${mark})`
  })

  const scoreText = $derived.by(() => {
    const boxes = `X ${score.X} · O ${score.O}`
    return game.last === null
      ? boxes
      : `${boxes} · last line ${geometryOf(game.size).lines[game.last].name}`
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function mark(m: Player) {
    act({ type: 'mark', mark: m })
  }
</script>

<div class="game">
  {#if !room.marks}
    {#if you === room.tossWinner}
      <h2>You won the toss. Pick your mark</h2>
      <p class="hint">The mark you pick draws the first line.</p>
      <div class="choices">
        <button class="mark" onclick={() => mark('X')}>X</button>
        <button class="mark" onclick={() => mark('O')}>O</button>
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to pick a mark…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>
    <p class="score">{scoreText}</p>

    <Board
      {game}
      canDraw={(index) => myTurn && !game.drawn[index]}
      ontake={(index) => {
        if (myTurn && !game.drawn[index]) act({ type: 'draw', line: index })
      }}
      bind:focusLine
    />

    <p class="tally">
      {nameOf(0)} ({markOf(0)}): {room.wins[0]} · {nameOf(1)} ({markOf(1)}):
      {room.wins[1]} · Draws: {room.draws}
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

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .score,
  .tally {
    margin: 0;
    font-size: 16px;
    color: var(--text-muted);
    text-align: center;
  }

  .score {
    white-space: nowrap;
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
