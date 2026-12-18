<!--
  Nine Men's Morris's online screen. Everything comes from the host's view;
  the only state kept here is which piece you have picked up, and every click
  that changes the board is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import MorrisBoard from './MorrisBoard.svelte'
  import {
    destinations,
    INACTIVITY_LIMIT,
    NAMES,
    onBoard,
    other,
    removable,
    task,
    type Action,
    type Side,
  } from './game'
  import { isOver, playerWith, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_LABEL: Record<Side, string> = { light: 'Light', dark: 'Dark' }

  const DRAW_TEXT = {
    repetition: "It's a draw: the same position came up three times.",
    inactivity: "It's a draw: one hundred moves without a removal.",
  } as const

  const room = $derived(view)
  const game = $derived(room.game)
  const result = $derived(game.result)
  const over = $derived(isOver(room))
  const turn = $derived(game.turn)
  const doing = $derived(task(game))
  const mover = $derived(room.sides ? playerWith(room, turn) : room.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)

  /** The piece you picked up, waiting for a destination. */
  let selected = $state<number | null>(null)

  // A new view from the host drops a selection the board no longer allows.
  $effect(() => {
    if (selected !== null && (!myTurn || game.board[selected] !== turn)) {
      selected = null
    }
  })

  const targets = $derived(
    selected === null || !myTurn ? [] : destinations(game, selected),
  )
  const removals = $derived(myTurn ? removable(game) : [])

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    room.sides ? SIDE_LABEL[room.sides[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(room, result.winner)
      const loser = SIDE_LABEL[other(result.winner)]
      const why =
        result.reason === 'reduced'
          ? `${loser} has only two pieces left`
          : `${loser} has no legal move`
      return winner === you
        ? `You win: ${why}.`
        : `${nameOf(winner)} wins: ${why}.`
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]

    const who = myTurn ? 'Your turn' : `${nameOf(mover)}'s turn`
    const side = SIDE_LABEL[turn]
    switch (doing) {
      case 'remove':
        return `${who} (${side}): remove a ${SIDE_LABEL[other(turn)]} piece`
      case 'place':
        return `${who} (${side}): place a piece`
      case 'fly':
        return `${who} (${side}): fly a piece anywhere`
      case 'move':
        return `${who} (${side}): move a piece`
    }
  })

  function pointLabel(point: number): string {
    const cell = game.board[point]
    let label = `${NAMES[point]}, ${cell ? `${SIDE_LABEL[cell]} piece` : 'empty'}`
    if (point === selected) label += ', selected'
    if (targets.includes(point)) label += ', can move here'
    if (removals.includes(point)) label += ', can be removed'
    if (game.lastMove?.to === point) label += ', last move'
    return label
  }

  function step(action: Action) {
    act({ type: 'step', step: action })
  }

  function clickPoint(point: number) {
    if (!myTurn) return
    if (doing === 'remove') {
      if (removals.includes(point)) step({ kind: 'remove', at: point })
      return
    }
    if (doing === 'place') {
      if (game.board[point] === null) step({ kind: 'place', to: point })
      return
    }
    if (selected !== null && targets.includes(point)) {
      step({ kind: 'move', from: selected, to: point })
      selected = null
      return
    }
    if (game.board[point] !== turn) return
    if (point === selected) {
      selected = null
      return
    }
    if (destinations(game, point).length > 0) selected = point
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && selected !== null) selected = null
  }

  function countsOf(side: Side): string {
    return (
      `${SIDE_LABEL[side]}: ${game.hand[side]} in hand, ` +
      `${onBoard(game, side)} on board`
    )
  }

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )
</script>

<svelte:window onkeydown={onKeydown} />

<div class="game">
  {#if !room.sides}
    {#if you === room.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="hint">Light always places first.</p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'light' })}
          >Light</button
        >
        <button onclick={() => act({ type: 'side', side: 'dark' })}>Dark</button
        >
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <MorrisBoard
      board={game.board}
      {selected}
      {targets}
      {removals}
      last={game.lastMove?.to ?? null}
      label={pointLabel}
      onpoint={clickPoint}
    />

    <p class="counts">
      {countsOf('light')} · {countsOf('dark')} · Moves without a removal:
      {game.quietMoves} of {INACTIVITY_LIMIT}
    </p>

    <p class="score">
      {nameOf(0)} ({sideOf(0)}): {room.wins[0]} · {nameOf(1)} ({sideOf(1)}):
      {room.wins[1]} · Draws: {room.draws}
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

  /* Two lines reserved, so the board never moves when the status wraps. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: var(--fs-button);
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .counts,
  .score {
    margin: 0;
    max-width: 420px;
    font-size: 16px;
    line-height: 1.4;
    color: var(--text-muted);
    text-align: center;
  }

  .counts {
    min-height: 2.8em;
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
