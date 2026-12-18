<!--
  Farkle's online screen. It holds no state of its own: everything comes from
  the host's view, and every tap is a request the host may refuse. The panels
  and the dice are the local screen's own components.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import DiceTray from './DiceTray.svelte'
  import Panels from './Panels.svelte'
  import { canContinue, diceToRoll, type Die } from './game'
  import { isOver, playerAt, type OnlineState } from './net'
  import { statusLine, turnLine, type Names } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const state = $derived(view)
  const game = $derived(state.game)
  const over = $derived(isOver(state))
  const mover = $derived(
    state.first === null ? state.tossWinner : playerAt(state, game.turn),
  )
  const myTurn = $derived(
    you !== null && state.first !== null && you === mover && !over,
  )

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')
  const plainName = (player: number) => players[player]?.name ?? 'Player'

  /** The rules speak in seats; the screen names the people in them. */
  const names = $derived<Names>([
    plainName(playerAt(state, 0)),
    plainName(playerAt(state, 1)),
  ])

  const statusText = $derived(statusLine(game, names))
  const turnText = $derived(turnLine(game))

  const turnBanner = $derived.by(() => {
    if (over) return ''
    return myTurn ? 'Your turn' : `${nameOf(mover)}'s turn`
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function canTap(die: Die): boolean {
    return myTurn && game.phase === 'choose' && die.state !== 'aside'
  }
</script>

<div class="game">
  {#if state.first === null}
    {#if you === state.tossWinner}
      <h2>You won the toss. Roll first or second?</h2>
      <div class="choices row">
        <button onclick={() => act({ type: 'order', first: true })}
          >Roll first</button
        >
        <button onclick={() => act({ type: 'order', first: false })}
          >Roll second</button
        >
      </div>
    {:else}
      <h2>{nameOf(state.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">
        Waiting for them to choose who rolls first…
      </p>
    {/if}
  {:else}
    <div class="play">
      <Panels {game} {names} />

      <p class="banner" aria-live="polite">{turnBanner}</p>
      <p class="status" aria-live="polite">{statusText}</p>
      <p class="turn-line">{turnText}</p>

      <DiceTray
        dice={game.dice}
        {canTap}
        ontap={(index) => act({ type: 'toggle', index })}
      />

      <div class="actions">
        <button
          disabled={!myTurn || diceToRoll(game) === 0}
          onclick={() => act({ type: 'roll' })}>Roll</button
        >
        <button
          disabled={!myTurn || !canContinue(game)}
          onclick={() => act({ type: 'bank' })}>Bank</button
        >
      </div>
    </div>

    <p class="score">
      Games won: {nameOf(0)}
      {state.wins[0]} · {nameOf(1)}
      {state.wins[1]} · Draws: {state.draws}
    </p>

    <p class="hint" class:hidden={!waitingOn} aria-live="polite">
      Waiting for {waitingOn?.name ?? 'them'} to reconnect…
    </p>

    <!-- Always rendered and only hidden, so finishing a game doesn't shift the
         dice (see CLAUDE.md's layout traps). -->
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

  .hint,
  .score {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .hidden {
    visibility: hidden;
  }

  /* The same sizing rule as the local screen. */
  .play {
    --play: min(90vw, 55vh, 420px);
    --die-gap: 8px;
    --die: calc((var(--play) - 5 * var(--die-gap)) / 6);
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: var(--play);
  }

  .banner {
    margin: 0;
    min-height: 1.3em;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: calc(3 * 1.3em);
    text-align: center;
  }

  .turn-line {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: calc(2 * 1.3em);
    color: var(--text-muted);
    text-align: center;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto;
    gap: 12px;
  }

  .choices {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  .choices button,
  .actions button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    min-width: 160px;
  }

  .choices button:hover,
  .actions button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .actions button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .actions button:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .actions button {
      transition: none;
    }
  }
</style>
