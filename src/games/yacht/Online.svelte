<!--
  Yacht's online screen. It holds no state of its own: everything comes from
  the host's view, and every tap is a request the host may refuse. The dice
  and the score sheet are the local screen's own components.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import DiceRow from './DiceRow.svelte'
  import ScoreSheet from './ScoreSheet.svelte'
  import { canHold, canRoll, canScore, isOver, MAX_ROLLS } from './game'
  import type { OnlineState } from './net'
  import { promptText, scoredText } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const game = $derived(view.game)
  const over = $derived(isOver(game))
  const myTurn = $derived(you !== null && you === game.turn && !over)
  const computerTurn = $derived(
    !over && players[game.turn]?.kind === 'computer',
  )

  const nameOf = (seat: number) =>
    (players[seat]?.name ?? `Player ${seat + 1}`) +
    (seat === you ? ' (you)' : '')

  /** The column header: initials would collide, so the seat number. */
  const shortName = (seat: number) => (seat === you ? 'You' : `P${seat + 1}`)

  const prompt = $derived.by(() => {
    if (!over && myTurn) {
      if (game.rolls === 0) return 'Your turn — roll the dice.'
      if (game.rolls < MAX_ROLLS) {
        return `Your turn — roll ${game.rolls} of ${MAX_ROLLS}: hold dice and roll again, or choose a box.`
      }
      return 'Your turn — no rolls left: choose a box.'
    }
    return promptText(game, over, computerTurn, nameOf)
  })
  const event = $derived(game.last ? scoredText(game.last, nameOf) : '')

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[game.turn] && !players[game.turn].connected
      ? players[game.turn]
      : null,
  )
</script>

<div class="game">
  <div class="play" style="--players: {game.sheets.length}">
    <div class="status" aria-live="polite">
      <p class="event">{event}</p>
      <p class="prompt">{prompt}</p>
    </div>

    <DiceRow
      dice={game.dice}
      held={game.held}
      disabled={!myTurn || !canHold(game)}
      onhold={(die) => act({ type: 'toggle', die })}
    />

    <button
      class="roll"
      disabled={!myTurn || !canRoll(game)}
      onclick={() => act({ type: 'roll' })}
    >
      Roll ({MAX_ROLLS - game.rolls} left)
    </button>

    <ScoreSheet
      {game}
      {over}
      {nameOf}
      {shortName}
      canTake={myTurn && canScore(game)}
      ontake={(box) => act({ type: 'score', box })}
    />

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a game doesn't shift
         the column (see CLAUDE.md's layout traps). -->
    <div
      class="choices endgame"
      class:hidden={!over || you === null}
      inert={!over || you === null}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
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

  /* The same sizing rule as the local screen. */
  .play {
    --board-size: min(90vw, 55vh, 420px);
    --die-gap: 8px;
    --die: calc((var(--board-size) - 4 * var(--die-gap)) / 5);
    --row: clamp(24px, 3.6vh, 32px);

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: var(--board-size);
  }

  .status {
    width: 100%;
    text-align: center;
  }

  .status p {
    margin: 0;
  }

  .event {
    min-height: 1.3em;
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .prompt {
    min-height: 2.6em;
    font-size: 1rem;
    font-weight: 600;
  }

  .hint {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .hidden {
    visibility: hidden;
  }

  .choices {
    display: flex;
    justify-content: center;
    width: 100%;
  }

  .roll,
  .choices button {
    padding: 8px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.125rem;
    min-width: 160px;
    cursor: pointer;
    transition: background-color 120ms ease;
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

  @media (prefers-reduced-motion: reduce) {
    .roll,
    .choices button {
      transition: none;
    }
  }
</style>
