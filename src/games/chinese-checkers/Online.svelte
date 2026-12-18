<!--
  Chinese Checkers' online screen. The only state it holds is which peg you
  have picked up; everything else comes from the host's view, and every move
  is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import { COLOUR_NAME, SHAPE, type Colour } from './colours'
  import {
    holeName,
    movesFrom,
    pegsHome,
    PEGS_PER_SIDE,
    type Side,
  } from './game'
  import { colourOn, isOver, playerOn, SIDES, type OnlineState } from './net'
  import Star from './Star.svelte'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const room = $derived(view)
  const game = $derived(room.game)
  const result = $derived(game.status)
  const over = $derived(isOver(room))
  const mover = $derived(room.colours ? playerOn(game.turn) : room.tossWinner)
  const myTurn = $derived(you !== null && you === mover && !over)
  const mySide = $derived<Side | null>(you === null ? null : SIDES[you])

  let selected = $state<number | null>(null)
  let focused = $state<number | null>(null)

  // A peg picked up before the position changed may no longer be yours to move.
  $effect(() => {
    void game
    selected = null
  })

  const destinations = $derived(
    selected === null || !myTurn ? [] : movesFrom(game.pegs, selected),
  )
  const offered = $derived(new Set(destinations.map((m) => m.to)))

  const colourOf = (side: Side): Colour => colourOn(room, side)

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  function colourText(side: Side): string {
    const colour = colourOf(side)
    return `${COLOUR_NAME[colour]} (${SHAPE[colour]} pegs)`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return 'Neither side can move — the game is a draw.'
    }
    if (result.kind === 'won') {
      const winner = playerOn(result.winner)
      const name = `${winner === you ? 'You win' : `${nameOf(winner)} wins`} (${COLOUR_NAME[colourOf(result.winner)]})`
      if (result.winner !== result.mover) {
        return `${name} — the other side's move filled the last hole of the target.`
      }
      const own = pegsHome(game.pegs, result.winner)
      return own === PEGS_PER_SIDE
        ? `${name} — all ten target holes are filled.`
        : `${name} — the target is full, ${PEGS_PER_SIDE - own} of them the other side's.`
    }
    let text = myTurn
      ? `Your turn — ${colourText(game.turn)}.`
      : `${nameOf(mover)}'s turn — ${colourText(game.turn)}.`
    if (selected !== null && myTurn) {
      const n = destinations.length
      text += ` Peg on ${holeName(selected)} selected: ${n} ${n === 1 ? 'move' : 'moves'}.`
    }
    return text
  })

  const noteText = $derived.by(() => {
    const move = game.lastMove
    if (!move) {
      return mySide ? `You start at the ${mySide} point.` : 'No moves yet.'
    }
    const by = playerOn(game.pegs[move.to]!)
    const how =
      move.jumps === 0
        ? 'a step'
        : `${move.jumps} ${move.jumps === 1 ? 'jump' : 'jumps'}`
    let text = `${nameOf(by)} moved ${holeName(move.from)} to ${holeName(move.to)} (${how}).`
    if (game.passed) {
      const passer = playerOn(game.passed)
      text +=
        passer === you
          ? ' You have no legal move and pass.'
          : ` ${nameOf(passer)} has no legal move and passes.`
    }
    return text
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[mover] && !players[mover].connected
      ? players[mover]
      : null,
  )

  function pick(index: number) {
    if (!myTurn) return
    if (game.pegs[index] === game.turn) {
      selected = selected === index ? null : index
      return
    }
    if (selected === null || !offered.has(index)) return
    act({ type: 'move', from: selected, to: index })
    selected = null
  }
</script>

<div class="game">
  {#if !room.colours}
    {#if you === room.tossWinner}
      <h2>You won the toss. Pick your colour</h2>
      <p class="hint">
        You start at the {SIDES[room.tossWinner]} point and move first.
      </p>
      <div class="choices">
        {#each ['X', 'O'] as const as colour (colour)}
          <button
            class="colour"
            aria-label={COLOUR_NAME[colour]}
            onclick={() => act({ type: 'colour', colour })}
          >
            <span
              class="swatch"
              class:ruby={colour === 'X'}
              class:jade={colour === 'O'}
              aria-hidden="true"
            ></span>
            <span>{COLOUR_NAME[colour]}</span>
            <span class="blurb">{SHAPE[colour]} pegs</span>
          </button>
        {/each}
      </div>
    {:else}
      <h2>{nameOf(room.tossWinner)} won the toss</h2>
      <p class="hint" aria-live="polite">Waiting for them to pick a colour…</p>
    {/if}
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <Star {game} {colourOf} {selected} {offered} onpick={pick} bind:focused />

    <p class="note" aria-live="polite">{noteText}</p>

    <p class="tally">
      {nameOf(0)}: {room.wins[0]} · {nameOf(1)}: {room.wins[1]}
      {#if room.draws > 0}· Draws: {room.draws}{/if}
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
    /* Tight, as at one device: the star is height-bound. */
    gap: 8px;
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
  .tally {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .tally {
    font-size: 0.875rem;
  }

  /* Two lines reserved, so a selection sentence never pushes the star down. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    max-width: 420px;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    text-align: center;
  }

  .note {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
    padding: 8px 12px;
    font-size: 1rem;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .colour {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .swatch {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    box-sizing: border-box;
  }

  .swatch.ruby {
    background: var(--game-x);
  }

  .swatch.jade {
    background: var(--game-bg);
    border: 7px solid var(--game-o);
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
