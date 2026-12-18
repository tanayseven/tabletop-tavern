<!--
  Go's online screen. It holds no game state of its own: everything comes from
  the host's view, and every stone, pass, mark and acceptance is a request the
  host may refuse. While marking, both players may mark stones; the score
  stands once both have accepted the same marking.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import { KOMI, STONE_NAME, coordinate, type Stone } from './board'
  import GoBoard from './GoBoard.svelte'
  import { currentCount, tryPlace } from './game'
  import { playerWith, revive, type OnlineView } from './net'

  let { view, you, players, act }: OnlineProps<OnlineView> = $props()

  const room = $derived(view)
  const game = $derived(revive(room.game))
  const over = $derived(game.phase === 'over')
  const marking = $derived(game.phase === 'marking')
  const counted = $derived(marking ? currentCount(game) : null)
  const mover = $derived(
    room.sides ? playerWith(room, game.turn) : room.tossWinner,
  )
  const myTurn = $derived(
    you !== null && you === mover && game.phase === 'play',
  )
  const youAccepted = $derived(you !== null && room.accepted[you])

  /** A refused stone, said in the status line until the next move. */
  let notice = $state('')
  /** Resigning takes a second press; any move cancels the first. */
  let resignArmed = $state(false)

  /** Changes only when someone moves, not on every fresh copy of the view. */
  const moveKey = $derived(`${room.game.moves}:${room.game.phase}`)

  // Anyone's move clears a refusal and an armed resign.
  $effect(() => {
    void moveKey
    notice = ''
    resignArmed = false
  })

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  /** "You (Black)" or "Hana (White)", for the player holding `stone`. */
  const holder = (stone: Stone) =>
    `${nameOf(playerWith(room, stone))} (${STONE_NAME[stone]})`

  const statusText = $derived.by(() => {
    const result = game.result
    if (result) {
      const winner = playerWith(room, result.winner)
      const wins = winner === you ? 'You win' : `${holder(result.winner)} wins`
      return result.kind === 'resign'
        ? `${wins} by resignation.`
        : `${wins} by ${result.margin} points ` +
            `(Black ${result.black}, White ${result.white}).`
    }
    if (counted) {
      const tally = `Count: Black ${counted.black}, White ${counted.white}.`
      const other = you === null ? null : 1 - you
      if (you === null) {
        return `Both players passed and are marking the dead stones. ${tally}`
      }
      if (youAccepted) {
        return `Waiting for ${nameOf(other!)} to accept. ${tally}`
      }
      if (room.accepted[other!]) {
        return `${nameOf(other!)} accepted this marking. ${tally}`
      }
      return `Both players passed. Mark the dead stones, then Accept score. ${tally}`
    }

    const toMove = myTurn
      ? `Your move (${STONE_NAME[game.turn]}).`
      : `${holder(game.turn)} to move.`
    const last = game.last
    const before =
      notice && myTurn
        ? `${notice} `
        : last?.kind === 'pass'
          ? `${STONE_NAME[last.stone]} passed — `
          : last?.kind === 'place'
            ? `${STONE_NAME[last.stone]} played ${coordinate(game.size, last.point)} — `
            : ''
    return before + toMove
  })

  const capturesText = $derived(
    `Stones captured — by Black: ${game.captures.black}, ` +
      `by White: ${game.captures.white}`,
  )

  const legendText = $derived(
    marking || over
      ? `Small stone: dead · Square: territory · Komi ${KOMI}`
      : 'Solid stone: Black · Outlined: White · Dot: last move',
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived.by(() => {
    if (over) return null
    const due = marking
      ? room.accepted.findIndex((accepted) => !accepted)
      : mover
    const player = players[due]
    return player && !player.connected ? player : null
  })

  function pointClicked(index: number) {
    if (you === null) return
    if (marking) {
      if (game.points[index] !== null) act({ type: 'mark', point: index })
      return
    }
    if (!myTurn) return
    // Said here rather than left to the host's refusal, as at one device.
    if (room.game.repeats.includes(index)) {
      notice = 'Not allowed: that would repeat an earlier position (ko).'
      return
    }
    const placed = tryPlace(game, index)
    if (placed === 'occupied') return
    if (placed === 'suicide') {
      notice = 'Not allowed: that stone would have no liberties.'
      return
    }
    notice = ''
    resignArmed = false
    act({ type: 'place', point: index })
  }

  function passOrAccept() {
    if (marking) {
      act({ type: 'accept' })
      return
    }
    resignArmed = false
    act({ type: 'pass' })
  }

  function resumeOrResign() {
    if (marking) {
      act({ type: 'resume' })
      return
    }
    if (!resignArmed) {
      resignArmed = true
      return
    }
    resignArmed = false
    act({ type: 'resign' })
  }

  const leftDisabled = $derived(marking ? you === null || youAccepted : !myTurn)
  const rightDisabled = $derived(marking ? you === null : !myTurn)
</script>

<div class="game">
  {#if !room.sides}
    {#if you === room.tossWinner}
      <h2>You won the toss. Choose a colour</h2>
      <p class="hint">
        Black always moves first; White gets {KOMI} points of komi. Pick Black to
        open the game, or White to answer.
      </p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'black' })}
          >Black</button
        >
        <button onclick={() => act({ type: 'side', side: 'white' })}
          >White</button
        >
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">
        Waiting for them to choose a colour…
      </p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <GoBoard {game} idle={!myTurn} onpoint={pointClicked} />

    <p class="line">{capturesText}</p>

    <!-- The same two buttons throughout; only their words change, so the row
         never reflows between play and marking. A watcher sees them but can't
         press them. -->
    <div class="choices row actions">
      <button
        disabled={leftDisabled}
        aria-label={marking
          ? 'Accept score'
          : `Pass (${STONE_NAME[game.turn]})`}
        onclick={passOrAccept}
      >
        {marking ? 'Accept score' : 'Pass'}
      </button>
      <button
        disabled={rightDisabled}
        aria-label={marking
          ? 'Resume play'
          : `${resignArmed ? 'Confirm resign' : 'Resign'} (${STONE_NAME[game.turn]})`}
        onclick={resumeOrResign}
      >
        {marking ? 'Resume play' : resignArmed ? 'Confirm resign' : 'Resign'}
      </button>
    </div>

    <p class="line legend">
      {waitingOn ? `Waiting for ${waitingOn.name} to reconnect…` : legendText}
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
  /* The same compact column as at one device: at the smallest window the
     board shares the height with five rows. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0 0 var(--gap-grid);
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .hint {
    margin: 0 0 var(--gap-grid);
    max-width: 420px;
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: flex;
    justify-content: center;
    gap: 8px;
    width: 100%;
    max-width: 420px;
  }

  .choices button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Compact, and a fixed size whatever their words say, so "Pass" becoming
     "Accept score" never moves anything. */
  .choices.row button {
    width: 160px;
    padding: 4px 8px;
    font-size: clamp(0.875rem, 2.6vh, 1.125rem);
  }

  .choices button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .choices button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .hidden {
    visibility: hidden;
  }

  /* Two lines reserved, so a longer message (a refusal, the count) does not
     push the board down mid-game. */
  .status {
    margin: 0;
    max-width: min(90vw, 420px);
    font-size: clamp(0.875rem, 2.4vh, 1.25rem);
    line-height: 1.25;
    min-height: 2.5em;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .line {
    margin: 0;
    font-size: clamp(0.75rem, 2.1vh, 1rem);
    line-height: 1.25;
    color: var(--text-muted);
    text-align: center;
  }

  .legend {
    font-size: clamp(0.6875rem, 1.9vh, 0.875rem);
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
