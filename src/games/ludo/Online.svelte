<!--
  Ludo's online screen. It holds no state of its own: everything comes from
  the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Board from './Board.svelte'
  import { phaseOf, type Seat } from './game'
  import { playerAt, seatOf, type OnlineState } from './net'
  import { eventText, openingText, seatName } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const game = $derived(view.game)
  const phase = $derived(phaseOf(game))
  const over = $derived(phase === 'over')
  const mover = $derived(playerAt(view, game.turn))
  const myTurn = $derived(you !== null && you === mover && !over)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  /** "Hana (Ruby)", or "You (Ruby)". */
  function who(seat: Seat): string {
    return `${nameOf(playerAt(view, seat))} (${seatName(seat)})`
  }

  const dieValue = $derived.by(() => {
    if (game.roll !== null) return game.roll
    const last = game.last
    if (!last) return null
    return last.kind === 'forfeit' ? 6 : last.roll
  })

  const prompt = $derived.by(() => {
    if (game.winner !== null) {
      const winner = playerAt(view, game.winner)
      return winner === you ? 'You win!' : `${who(game.winner)} wins!`
    }
    if (myTurn) {
      return phase === 'roll'
        ? `Your turn (${seatName(game.turn)}): roll the die.`
        : `Your turn: choose a highlighted token to move ${game.roll}.`
    }
    return phase === 'roll'
      ? `${who(game.turn)} to roll.`
      : `${who(game.turn)} is choosing a token…`
  })

  const eventLine = $derived.by(() => {
    const last = game.last
    if (!last) return openingText(view.opening)
    let text = eventText(last)
    if (last.kind === 'moved' && last.roll === 6 && !over) {
      text += ` ${seatName(last.seat)} rolls again.`
    }
    return text
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )
</script>

<div class="game">
  <div class="status" aria-live="polite">
    <p class="prompt">{prompt}</p>
    <p class="event">{eventLine}</p>
  </div>

  <div class="turn-bar">
    <span
      class="die"
      role="img"
      aria-label={dieValue === null
        ? 'Die, not rolled yet'
        : `Die shows ${dieValue}`}>{dieValue ?? '–'}</span
    >
    <button
      class="roll"
      disabled={!myTurn || phase !== 'roll'}
      onclick={() => act({ type: 'roll' })}
    >
      Roll
    </button>
  </div>

  <Board
    {game}
    interactive={myTurn}
    {who}
    onchoose={(seat, token) => {
      if (seat === game.turn) act({ type: 'move', token })
    }}
  />

  <p class="score">
    {game.active
      .map((seat, player) => `${who(seat)}: ${view.wins[player] ?? 0}`)
      .join(' · ')}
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
  {#if you !== null}<span class="sr"
      >You are {seatName(seatOf(view, you))}.</span
    >{/if}
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
    color: var(--game-text);
  }

  .status {
    width: 100%;
    max-width: 420px;
    text-align: center;
  }

  .status p,
  .score,
  .hint {
    margin: 0;
  }

  .prompt {
    min-height: 1.3em;
    font-size: 1.125rem;
    font-weight: 600;
  }

  .event {
    min-height: 2.6em;
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .score,
  .hint {
    font-size: 0.9375rem;
    color: var(--text-muted);
    text-align: center;
  }

  .turn-bar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .die {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2px solid var(--game-grid);
    border-radius: 8px;
    background: var(--game-bg);
    font-size: 1.375rem;
    font-weight: 700;
  }

  .roll,
  .choices button {
    padding: 8px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .roll {
    min-width: 120px;
  }

  .choices button {
    min-width: 160px;
  }

  .roll:hover:not(:disabled),
  .choices button:hover {
    background: var(--btn-hover);
  }

  .roll:active:not(:disabled),
  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .roll:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .hidden {
    visibility: hidden;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .roll,
    .choices button {
      transition: none;
    }
  }
</style>
