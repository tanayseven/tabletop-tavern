<!--
  Checkers' online screen. It holds no game state of its own: everything comes
  from the host's view, and every move is a request the host may refuse. A
  multi-jump is picked out one landing at a time on this screen, and only the
  finished chain is sent.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import CheckersBoard from './CheckersBoard.svelte'
  import { legalMoves, status, type Move, type Side } from './game'
  import { isOver, playerWith, type OnlineState } from './net'
  import { DRAW_TEXT, winText } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_LABEL: Record<Side, string> = { dark: 'Dark', light: 'Light' }

  const room = $derived(view)
  const game = $derived(room.game)
  const result = $derived(status(game))
  const over = $derived(isOver(room))
  const turn = $derived(game.turn)
  const mover = $derived(room.sides ? playerWith(room, turn) : room.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)
  const capturing = $derived.by(() => {
    const moves = legalMoves(game)
    return moves.length > 0 && moves[0].captures.length > 0
  })

  /**
   * Your own pieces at the bottom; a watcher sees the board from Light's
   * side, which starts on ranks 1-3.
   */
  const bottom = $derived<Side>(
    you !== null && room.sides ? room.sides[you] : 'light',
  )

  /** Why your last click did nothing. */
  let notice = $state<string | null>(null)
  /** True while a multi-jump is part-played on your board. */
  let midChain = $state(false)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const sideOf = (player: number) =>
    room.sides ? SIDE_LABEL[room.sides[player]] : ''

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = playerWith(room, result.winner)
      const who = winner === you ? 'You win' : `${nameOf(winner)} wins`
      return `${who} — ${winText(result)}`
    }
    if (result.kind === 'draw') return DRAW_TEXT
    if (myTurn && midChain)
      return 'Keep jumping — the capture must be completed'
    if (myTurn && notice) return notice
    const who = myTurn
      ? `Your move (${SIDE_LABEL[turn]})`
      : `${nameOf(mover)} to move (${SIDE_LABEL[turn]})`
    return capturing ? `${who} — a capture is compulsory` : who
  })

  const scoreText = $derived(
    `${nameOf(0)} (${sideOf(0)}): ${room.wins[0]} · ` +
      `${nameOf(1)} (${sideOf(1)}): ${room.wins[1]} · Draws: ${room.draws}`,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function move(m: Move) {
    notice = null
    act({ type: 'move', from: m.from, path: [...m.path] })
  }
</script>

<div class="game">
  {#if !room.sides}
    {#if you === room.tossWinner}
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
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <CheckersBoard
      {game}
      {bottom}
      locked={!myTurn}
      onmove={move}
      onnotice={(text) => (notice = text)}
      onchaining={(chaining) => (midChain = chaining)}
    />

    <p class="score">{scoreText}</p>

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

  /* Two lines reserved, as at one device: the longer draw messages wrap at
     the narrowest window, and a growing status line would push the board. */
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
