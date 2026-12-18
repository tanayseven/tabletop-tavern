<!--
  Merge Tiles' online screen: your board in a race (or the leader's, when
  watching), the shared board in co-op, and the standings. Every slide is a
  request the host may refuse; one that changes nothing is simply ignored.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import Board from './Board.svelte'
  import Directions from './Directions.svelte'
  import {
    keyDirection,
    report,
    TARGET,
    type Direction,
    type Game,
  } from './game'

  let { view, you, players, act }: OnlineProps<SoloView<Game>> = $props()

  const game = $derived(view.board)
  const mine = $derived(
    you !== null && (view.mode === 'coop' || view.boardOf === you),
  )
  const ended = $derived(game.won || game.phase === 'over')
  const locked = $derived(!mine || ended)

  const statusText = $derived(
    game.won ? `You made ${TARGET}! Final score ${game.score}.` : report(game),
  )

  function slide(direction: Direction) {
    if (!locked) act({ type: 'slide', direction })
  }

  // On the window, as at one device, so the keys work wherever focus is.
  function onkeydown(event: KeyboardEvent) {
    if (locked || event.ctrlKey || event.metaKey || event.altKey) return
    const direction = keyDirection(event.key)
    if (direction === null) return
    event.preventDefault()
    slide(direction)
  }
</script>

<svelte:window {onkeydown} />

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <p class="readout">Score {game.score} · Moves {game.moves}</p>

  <Board
    cells={game.cells}
    spawned={game.spawned}
    merged={game.merged}
    onswipe={slide}
  />

  <Directions disabled={locked} onslide={slide} />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    --board-size: min(90vw, 50vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--pad-btn);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 1.125rem;
    /* Two lines reserved, so a longer report never pushes the board down. */
    min-height: 2.6em;
    max-width: var(--board-size);
    text-align: center;
  }

  .readout {
    margin: 0;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
</style>
