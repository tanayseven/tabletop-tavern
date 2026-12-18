<!--
  Snakes and Ladders' online screen. It holds no state of its own: everything
  comes from the host's view, and every click is a request the host may
  refuse. Tokens move straight to where they finish; the local screen's
  step-by-step animation and sound stay with the one-device game.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Die from '../shared/dice/Die.svelte'
  import Board from './Board.svelte'
  import { LAYOUT_OPTIONS } from './layouts'
  import type { OnlineState } from './net'
  import type { SeatKind } from './seats'
  import { describeMove, ordinal, seatLabel } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const game = $derived(view.game)
  const rules = $derived(view.rules)
  const seats = $derived(game.positions.map((_, seat) => seat))
  const myTurn = $derived(you !== null && you === game.turn && !game.over)
  const kinds = $derived<SeatKind[]>(
    players.map((p) => (p.kind === 'computer' ? 'computer' : 'person')),
  )

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? seatLabel(player))

  const prompt = $derived.by(() => {
    if (game.over) {
      const first = game.places[0]
      return first === you ? 'You win!' : `${nameOf(first)} wins!`
    }
    if (myTurn) {
      return game.pending
        ? `Your turn: choose a die to move by.`
        : `Your turn (${seatLabel(game.turn)}): roll.`
    }
    return game.pending
      ? `${nameOf(game.turn)} is choosing a die…`
      : `${nameOf(game.turn)} to roll.`
  })

  const eventLine = $derived.by(() => {
    const report = game.last
    if (!report) return 'Everyone starts off the board, before square 1.'
    let text = describeMove(report, kinds)
    if (report.place !== null && !game.over) {
      text += `. ${seatLabel(report.seat)} finishes ${ordinal(report.place)}`
    }
    if (report.rollAgain)
      text += `. A six — ${seatLabel(report.seat)} rolls again`
    return `${text}.`
  })

  const layoutLabel = $derived(
    LAYOUT_OPTIONS.find((o) => o.id === view.layout)?.label ?? view.layout,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !game.over && players[game.turn] && !players[game.turn].connected
      ? players[game.turn]
      : null,
  )
</script>

<div class="game">
  <div class="status" aria-live="polite">
    <p class="prompt">{prompt}</p>
    <p class="event">{eventLine}</p>
  </div>

  <div class="controls">
    <span class="die"
      ><span class="sr">First die: {game.lastRoll[0] ?? '–'}</span><Die
        value={game.lastRoll[0] ?? null}
      /></span
    >
    <!-- Always rendered, so the row is the same under either dice rule. -->
    <span
      class="die"
      class:hidden={!rules.chooseDie}
      aria-hidden={!rules.chooseDie}
      ><span class="sr">Second die: {game.lastRoll[1] ?? '–'}</span><Die
        value={game.lastRoll[1] ?? null}
      /></span
    >
    <button
      class="roll"
      disabled={!myTurn || game.pending !== null}
      aria-label={rules.chooseDie ? 'Roll both dice' : 'Roll the die'}
      onclick={() => act({ type: 'roll' })}>Roll</button
    >
    <span
      class="picks"
      class:hidden={!rules.chooseDie}
      inert={!rules.chooseDie}
      role="group"
      aria-label="Choose a die"
    >
      {#each [0, 1] as const as index (index)}
        {@const value = game.pending?.[index]}
        <button
          disabled={!myTurn || value === undefined}
          aria-label={value === undefined
            ? 'No die to choose'
            : `Move by ${value}, the ${index === 0 ? 'first' : 'second'} die`}
          onclick={() => act({ type: 'choose', die: index })}
          >Move {value ?? '–'}</button
        >
      {/each}
    </span>
  </div>

  <Board layout={rules.layout} positions={game.positions} won={game.over} />

  <p class="layout-line">
    Board: {layoutLabel}{view.layout === 'random' ? ` · seed ${view.seed}` : ''}
  </p>

  <ul class="players" aria-label="Players">
    {#each seats as seat (seat)}
      <li
        class:current={seat === game.turn && !game.over}
        aria-current={seat === game.turn && !game.over ? 'true' : undefined}
      >
        <span class="token p{seat + 1}" aria-hidden="true">{seat + 1}</span>
        <span class="player-name">{seatLabel(seat)}: {nameOf(seat)}</span>
        <span class="player-info"
          >{game.places.includes(seat)
            ? ordinal(game.places.indexOf(seat) + 1)
            : `square ${game.positions[seat]}`} · wins {view.wins[seat] ??
            0}</span
        >
      </li>
    {/each}
  </ul>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so finishing a game doesn't shift the
       board (see CLAUDE.md's layout traps). -->
  <div
    class="choices endgame"
    class:hidden={!game.over || you === null}
    inert={!game.over || you === null}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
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
    /* Room for the longest move, so a long one never nudges the board. */
    min-height: calc(5 * 1.3em);
  }

  .status p,
  .layout-line,
  .hint {
    margin: 0;
  }

  .prompt {
    font-size: 1.125rem;
    font-weight: 600;
  }

  .event {
    font-size: var(--fs-note);
    line-height: 1.3;
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .controls button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  .picks {
    display: flex;
    gap: 8px;
  }

  .picks button {
    min-width: 88px;
  }

  .roll {
    min-width: 96px;
  }

  /* The 3D die with its number beneath, about as tall as Roll beside it. */
  .die {
    --die-size: 40px;
    display: flex;
  }

  .hidden {
    visibility: hidden;
  }

  .token {
    display: inline-grid;
    place-items: center;
    width: 1.3rem;
    height: 1.3rem;
    border-radius: 50%;
    border: 2px solid var(--game-bg);
    font-size: 0.8125rem;
    font-weight: 700;
    line-height: 1;
    color: var(--game-bg);
    flex: none;
  }

  .p1 {
    background: var(--game-x);
  }

  .p2 {
    background: var(--game-o);
  }

  .p3 {
    background: var(--game-win-highlight);
  }

  .p4 {
    background: var(--game-grid);
  }

  .layout-line {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .players {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    max-width: 420px;
  }

  .players li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px;
    border-left: 4px solid transparent;
  }

  .players li.current {
    border-left-color: var(--game-win-highlight);
    font-weight: 600;
  }

  .player-info {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .hint {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .choices {
    display: flex;
    gap: 8px;
  }

  .choices button {
    min-width: 160px;
    padding: 8px 16px;
    font-size: 1rem;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
