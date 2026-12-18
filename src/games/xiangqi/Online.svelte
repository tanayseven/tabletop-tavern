<script module lang="ts">
  import type { Labels } from './XiangqiBoard.svelte'

  /** Remembered for the session, as on the one-device screen. */
  let rememberedLabels: Labels = 'characters'
</script>

<!--
  Xiangqi's online screen. It holds no game state of its own: everything comes
  from the host's view, and every move is a request the host may refuse. The
  Letters switch is this device's own preference and is never sent.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import XiangqiBoard from './XiangqiBoard.svelte'
  import { other, type Move, type Side } from './game'
  import { isOver, playerWith, type OnlineState } from './net'
  import { DRAW_TEXT } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_LABEL: Record<Side, string> = { red: 'Red', black: 'Black' }

  const room = $derived(view)
  const game = $derived(room.game)
  const result = $derived(game.status)
  const over = $derived(isOver(room))
  const turn = $derived(game.turn)
  const mover = $derived(room.sides ? playerWith(room, turn) : room.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)

  /** Your own side at the bottom; a watcher sees it from Red's. */
  const bottom = $derived<Side>(
    you !== null && room.sides ? room.sides[you] : 'red',
  )

  let labels = $state<Labels>(rememberedLabels)
  /** Why your last click did nothing. */
  let notice = $state<string | null>(null)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    room.sides ? SIDE_LABEL[room.sides[player]] : ''

  /** "You (Red)" or "Hana (Black)", for the player holding `side`. */
  const holder = (side: Side) => {
    const player = playerWith(room, side)
    return `${nameOf(player)} (${SIDE_LABEL[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(room, result.winner)
      const wins = winner === you ? 'you win!' : `${nameOf(winner)} wins!`
      switch (result.reason) {
        case 'checkmate':
          return `Checkmate — ${wins}`
        case 'no-moves':
          return `${holder(turn)} has no legal move — ${wins}`
        case 'perpetual':
          // Whoever gave the checks lost.
          return `Perpetual check by ${holder(other(result.winner))} — ${wins}`
      }
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]
    if (notice && myTurn) return notice
    const who = myTurn
      ? `Your move (${SIDE_LABEL[turn]})`
      : `${nameOf(mover)} to move (${SIDE_LABEL[turn]})`
    return result.check ? `${who} — in check!` : who
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function move(m: Move) {
    notice = null
    act({ type: 'move', from: m.from, to: m.to })
  }

  function toggleLabels() {
    labels = labels === 'letters' ? 'characters' : 'letters'
    rememberedLabels = labels
  }
</script>

<div class="game">
  {#if !room.sides}
    {#if you === room.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="hint">
        Red always moves first. Pick Red to open the game, or Black to answer.
      </p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'red' })}>Red</button>
        <button onclick={() => act({ type: 'side', side: 'black' })}
          >Black</button
        >
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <div class="status-row">
      <p class="status" aria-live="polite">{statusText}</p>
      <button
        class="labels-switch"
        role="switch"
        aria-checked={labels === 'letters'}
        onclick={toggleLabels}>Letters</button
      >
    </div>

    <XiangqiBoard
      {game}
      {bottom}
      {labels}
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

  .status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(90vw, 420px);
  }

  /* Two lines reserved, as at one device: the longer endings wrap at the
     narrowest window, and a growing status line would push the board. */
  .status {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .labels-switch {
    flex: none;
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--btn);
    color: var(--text);
    font-size: 0.875rem;
    cursor: pointer;
  }

  .labels-switch[aria-checked='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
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
