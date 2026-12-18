<!--
  Backgammon's online screen. Everything comes from the host's view, and every
  click is a request the host may refuse. The one thing held here is which
  checker you have picked up, which nobody else needs to see.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Board from './Board.svelte'
  import Dice from './Dice.svelte'
  import {
    BAR,
    currentSteps,
    OFF,
    pips,
    type GameEvent,
    type PlayedStep,
    type Side,
  } from './game'
  import { moverOf, playerOf, type OnlineState } from './net'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const SIDE_NAME: Record<Side, string> = { light: 'Light', dark: 'Dark' }
  const RESULT_NAME = ['', 'a single game', 'a gammon', 'a backgammon']

  const table = $derived(view)
  const game = $derived(table.game)
  const over = $derived(game.phase === 'over')
  const mover = $derived(moverOf(table))
  const yourSide = $derived(
    you !== null && table.sides ? table.sides[you] : null,
  )
  /** You see the board from your side; a watcher from the first player's. */
  const bottom = $derived<Side>(yourSide ?? table.sides?.[0] ?? 'light')

  const myMove = $derived(
    game.phase === 'move' && you !== null && mover === you,
  )
  const canRoll = $derived(
    you !== null &&
      !!table.sides &&
      (game.phase === 'opening' || (game.phase === 'roll' && mover === you)),
  )
  const canUndo = $derived(myMove && game.history.length > 0)
  const steps = $derived(myMove ? currentSteps(game) : [])

  /**
   * The checker you picked up, kept only while the board it was picked from
   * is still the one on screen: any move, roll or undo drops it.
   */
  const boardKey = $derived(
    JSON.stringify([game.position, game.dice, game.phase]),
  )
  let picked = $state<{ key: string; index: number } | null>(null)
  const selected = $derived(picked?.key === boardKey ? picked.index : null)

  const targets = $derived.by(() => {
    const found: Partial<Record<number, number>> = {}
    if (selected === null) return found
    for (const s of steps) {
      if (s.from !== selected) continue
      const known = found[s.to]
      if (known === undefined || s.die < known) found[s.to] = s.die
    }
    return found
  })

  function press(index: number) {
    if (!myMove) return
    if (selected !== null && targets[index] !== undefined) {
      act({ type: 'move', from: selected, to: index })
      picked = null
      return
    }
    if (index !== OFF && steps.some((s) => s.from === index)) {
      picked = selected === index ? null : { key: boardKey, index }
    }
  }

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  function named(side: Side): string {
    if (!table.sides) return SIDE_NAME[side]
    return `${SIDE_NAME[side]} (${nameOf(playerOf(table, side))})`
  }

  function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`
  }

  /** Point names use your numbering, as on your board. */
  function pointName(side: Side, index: number): string {
    if (index === BAR) return 'bar'
    if (index === OFF) return 'off'
    return String(side === bottom ? index : 25 - index)
  }

  function stepsText(side: Side, played: readonly PlayedStep[]): string {
    return played
      .map(
        (s) =>
          `${pointName(side, s.from)}/${pointName(side, s.to)}${s.hit ? '*' : ''}`,
      )
      .join(' ')
  }

  function describe(event: GameEvent | null): string {
    if (event === null) return ''
    switch (event.kind) {
      case 'opening-tie':
        return `Opening roll: both sides rolled ${event.die} — roll again.`
      case 'opening': {
        const high = Math.max(event.light, event.dark)
        const low = Math.min(event.light, event.dark)
        return (
          `Opening roll: Light ${event.light}, Dark ${event.dark}. ` +
          `${named(event.first)} starts, playing ${high}-${low}.`
        )
      }
      case 'no-move':
        return `${named(event.side)} rolled ${event.roll.join('-')} and has no legal move.`
      case 'played': {
        const lost = event.unused.length
          ? ` (no move for the ${event.unused.join(' and ')})`
          : ''
        return `${named(event.side)} rolled ${event.roll.join('-')} and played ${stepsText(event.side, event.steps)}${lost}.`
      }
    }
  }

  function prompt(): string {
    const side = game.turn
    if (game.phase === 'opening') {
      return you === null
        ? 'Waiting for the opening roll.'
        : 'Press "Opening roll": each side rolls one die and the higher number starts.'
    }
    if (side === null || over) return ''
    const yours = mover === you
    if (game.phase === 'roll') {
      return yours ? 'Your turn: roll.' : `${named(side)} to roll.`
    }
    const fromBar = game.position[side][BAR]
      ? ' — enter from the bar first'
      : ''
    return yours ? `Your turn: move${fromBar}.` : `${named(side)} to move.`
  }

  const statusText = $derived.by(() => {
    if (game.result) {
      const { winner, points } = game.result
      const who = yourSide === winner ? 'You win' : `${named(winner)} wins`
      return `${who} ${RESULT_NAME[points]} — ${plural(points, 'point')}.`
    }
    return [describe(game.last), prompt()].filter(Boolean).join(' ')
  })

  const infoText = $derived(
    `Pips: Light ${pips(game.position, 'light')}, ` +
      `Dark ${pips(game.position, 'dark')} · ` +
      `Points: Light ${table.points.light}, Dark ${table.points.dark}`,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && mover !== null && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )
</script>

<div class="game">
  {#if !table.sides}
    {#if you === table.tossWinner}
      <h2>You won the toss. Choose a side</h2>
      <p class="note">Who moves first is decided by the opening roll.</p>
      <div class="choices row">
        <button onclick={() => act({ type: 'side', side: 'light' })}
          >Light</button
        >
        <button onclick={() => act({ type: 'side', side: 'dark' })}>Dark</button
        >
      </div>
    {:else}
      <h2>{nameOf(table.tossWinner)} won the toss</h2>
      <p class="note" aria-live="polite">Waiting for them to choose a side…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <Board
      position={game.position}
      {bottom}
      mover={myMove ? game.turn : null}
      {selected}
      {targets}
      onpress={press}
      oncancel={() => (picked = null)}
    />

    <div class="dice-row">
      <Dice {game} />
      <button
        class="action"
        disabled={!canRoll}
        onclick={() => act({ type: 'roll' })}
        >{game.phase === 'opening' ? 'Opening roll' : 'Roll'}</button
      >
      <button
        class="action"
        disabled={!canUndo}
        onclick={() => act({ type: 'undo' })}>Undo</button
      >
    </div>

    <p class="info">{infoText}</p>

    <p class="note" class:hidden={!waitingOn} aria-live="polite">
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
    /* The room's header and the "Back to lobby" link sit around this screen,
       so the board gives up a little more height than at one device. */
    --backgammon-board-size: min(90vw, 55vh, 420px, calc(100vh - 368px));

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .note {
    margin: 0;
    max-width: 420px;
    text-align: center;
    font-size: var(--fs-note);
    color: var(--text-muted);
  }

  /* Three lines reserved, so a long move list never pushes the board down. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: clamp(0.8125rem, 2.3vh, 1rem);
    line-height: 1.3;
    min-height: 3.9em;
    text-align: center;
  }

  .choices {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  .choices button,
  .action {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 160px;
    padding: 4px 8px;
    font-size: clamp(0.875rem, 2.6vh, 1.125rem);
  }

  .choices button:hover,
  .action:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .action:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* A fixed height, so the row stays put whether it shows no dice or four:
     a 3D die with its number beneath. */
  .dice-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 42px;
  }

  .action {
    padding: 4px 14px;
    font-size: clamp(0.875rem, 2.6vh, 1rem);
  }

  .action:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .info {
    margin: 0;
    font-size: clamp(0.75rem, 2.1vh, 0.9375rem);
    line-height: 1.25;
    color: var(--text-muted);
    text-align: center;
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .action {
      transition: none;
    }
  }
</style>
