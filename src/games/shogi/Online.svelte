<!--
  Shogi's online screen. It holds no game state of its own: everything comes
  from the host's view, and every move or drop is a request the host may
  refuse. The play screen is tight at the smallest window, so the players'
  names ride in the status lines rather than a score row of their own.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import { type Move, type Side } from './game'
  import {
    isOver,
    moveAction,
    playerWith,
    revive,
    type OnlineView,
  } from './net'
  import ShogiTable from './ShogiTable.svelte'
  import { endDetail, resultText, SIDE_LABEL } from './text'

  let { view, you, players, act }: OnlineProps<OnlineView> = $props()

  const room = $derived(view)
  const game = $derived(revive(room.game))
  const result = $derived(game.status)
  const over = $derived(isOver(room))
  const turn = $derived(game.position.turn)
  const mover = $derived(room.sides ? playerWith(room, turn) : room.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)

  /** Your own side at the bottom; a watcher sees it from Sente's. */
  const bottom = $derived<Side>(
    you !== null && room.sides ? room.sides[you] : 'sente',
  )

  /** Why your last click did nothing. */
  let notice = $state<string | null>(null)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  /** "You (Sente)" or "Hana (Gote)", for the player holding `side`. */
  const holder = (side: Side) =>
    `${nameOf(playerWith(room, side))} (${SIDE_LABEL[side]})`

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  const headline = $derived.by(() => {
    const ended = resultText(result, holder)
    if (ended) return ended
    const who = myTurn
      ? `Your move (${SIDE_LABEL[turn]})`
      : `${nameOf(mover)} to move (${SIDE_LABEL[turn]})`
    return result.kind === 'in-progress' && result.check
      ? `${who} — in check!`
      : who
  })

  /** The second line: a refusal, a dropped connection, the ending, or the last move. */
  const detail = $derived.by(() => {
    if (notice && myTurn) return notice
    if (waitingOn) return `Waiting for ${waitingOn.name} to reconnect…`
    const why = endDetail(result)
    if (!why) return room.last
    return result.kind === 'won' && result.reason === 'no-moves'
      ? `${why} ${room.last}`
      : why
  })

  function move(m: Move) {
    notice = null
    act(moveAction(m))
  }
</script>

<div class="game" class:playing={room.sides !== null}>
  {#if !room.sides}
    {#if you === room.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="hint">
        Sente always moves first. Pick Sente to open the game, or Gote to
        answer.
      </p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'sente' })}
          >Sente</button
        >
        <button onclick={() => act({ type: 'side', side: 'gote' })}>Gote</button
        >
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">
      <span class="headline">{headline}</span>
      <span class="detail">{detail}</span>
    </p>

    <ShogiTable
      {game}
      {bottom}
      locked={!myTurn}
      onmove={move}
      onnotice={(text) => (notice = text)}
    />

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

  /* The play screen is tight on height at the smallest window, as at one
     device: status, two hands, the board and the end-of-game row. */
  .game.playing {
    gap: 8px;
  }

  /* Two fixed-height lines that never wrap, so nothing below them moves. */
  .status {
    margin: 0;
    width: min(90vw, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    line-height: 1.25;
  }

  .headline,
  .detail {
    max-width: 100%;
    min-height: 1.25em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .headline {
    font-size: 1.0625rem;
    font-weight: 600;
  }

  .detail {
    font-size: 0.8125rem;
    color: var(--text-muted);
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
