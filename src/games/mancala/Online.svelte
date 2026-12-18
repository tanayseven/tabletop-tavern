<!--
  Mancala's online screen. It holds no state of its own: everything comes
  from the host's view, and every click is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import MancalaBoard from './MancalaBoard.svelte'
  import {
    other,
    pitNumber,
    sideOf,
    status,
    store,
    storeOf,
    type Side,
  } from './game'
  import { playerOf, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const state = $derived(view)
  const game = $derived(state.game)
  const result = $derived(status(game))
  const over = $derived(game.over)
  const last = $derived(game.lastMove)
  const mover = $derived(state.ordered ? playerOf(game.turn) : state.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const possessive = (side: Side) =>
    playerOf(side) === you ? 'Your' : `${nameOf(playerOf(side))}'s`

  const seeds = (n: number) => `${n} seed${n === 1 ? '' : 's'}`

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return `A draw, ${result.stores.bottom} seeds each.`
    }
    if (result.kind === 'won') {
      const winner = playerOf(result.winner)
      const high = result.stores[result.winner]
      const low = result.stores[other(result.winner)]
      return winner === you
        ? `You win, ${high} to ${low}!`
        : `${nameOf(winner)} wins, ${high} to ${low}!`
    }
    const again = last?.extraTurn ? ' again' : ''
    if (myTurn) return `Your turn${again}`
    return `${nameOf(mover)}'s turn${again}`
  })

  /** What the last sowing did, in a sentence. */
  const lastText = $derived.by(() => {
    if (!last) return ''
    let text = `${nameOf(playerOf(last.side))} sowed ${seeds(last.sown)} from pit ${pitNumber(last.hole)}`
    if (last.capture) text += `, capturing ${seeds(last.capture.count)}`
    else if (last.extraTurn) text += ', ending in the store'
    return `${text}.`
  })

  function canPlay(hole: number): boolean {
    return myTurn && sideOf(hole) === game.turn && game.holes[hole] > 0
  }

  function pitLabel(hole: number): string {
    const owner = sideOf(hole) as Side
    let text = `${possessive(owner)} pit ${pitNumber(hole)}, ${seeds(game.holes[hole])}`
    if (last?.last === hole) text += ', last seed landed here'
    if (canPlay(hole)) text += ', can be played'
    return text
  }

  function storeLabel(side: Side): string {
    let text = `${possessive(side)} store, ${seeds(store(game, side))}`
    if (last?.last === storeOf(side)) text += ', last seed landed here'
    return text
  }

  function storeName(side: Side): string {
    return playerOf(side) === you ? 'You' : side === 'bottom' ? 'P1' : 'P2'
  }

  function rowLabel(side: Side): string {
    const who = nameOf(playerOf(side))
    return side === 'top'
      ? `${who} — top row, sowing right to left`
      : `${who} — bottom row, sowing left to right`
  }

  function sow(hole: number) {
    if (canPlay(hole)) act({ type: 'sow', hole })
  }

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )
</script>

<div class="game">
  {#if !state.ordered}
    {#if you === state.tossWinner}
      <h2>You won the toss. Sow first or second?</h2>
      <div class="choices row">
        <button onclick={() => act({ type: 'order', first: true })}
          >Go first</button
        >
        <button onclick={() => act({ type: 'order', first: false })}
          >Go second</button
        >
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">
        Waiting for them to choose who sows first…
      </p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>
    <p class="hint last-move">{lastText}</p>

    <MancalaBoard
      {game}
      {canPlay}
      {pitLabel}
      {storeLabel}
      {storeName}
      {rowLabel}
      onsow={sow}
    />

    <p class="score">
      {nameOf(0)}: {state.wins[0]} · {nameOf(1)}: {state.wins[1]} · Draws:
      {state.draws}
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

  /* Two lines reserved, so the board doesn't move when the sentence wraps. */
  .last-move {
    max-width: 420px;
    line-height: 1.35;
    min-height: calc(2 * 1.35em);
    font-size: 0.9375rem;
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
