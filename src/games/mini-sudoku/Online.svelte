<!--
  Mini Sudoku's online screen, for race and co-op alike: the board the host
  sent (your own in a race, the shared one in co-op), the number pad and the
  standings. Which cell is selected is this screen's own business; every
  digit is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import BoardGrid from './BoardGrid.svelte'
  import { isSolved, statusText } from './game'
  import { gameOfView, type MiniView } from './net'
  import NumberPad from './NumberPad.svelte'

  let { view, you, players, act }: OnlineProps<SoloView<MiniView>> = $props()

  const game = $derived(gameOfView(view.board))
  let selected = $state<number | null>(null)

  const solved = $derived(isSolved(game))
  /** Watching, or this board is done: nothing more to enter. */
  const locked = $derived(you === null || solved)

  function place(digit: number) {
    if (locked || selected === null) return
    act({ type: 'enter', cell: selected, digit })
  }

  function clear() {
    if (locked || selected === null) return
    act({ type: 'erase', cell: selected })
  }

  /** Digits 1-6 and the erase keys are heard anywhere on the screen. */
  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (/^[1-6]$/.test(event.key)) {
      place(Number(event.key))
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      clear()
    }
  }
</script>

<svelte:window {onkeydown} />

<div class="game">
  <p class="status" aria-live="polite">{statusText(game)}</p>

  <BoardGrid {game} bind:selected />

  <div class="controls">
    <NumberPad onplace={place} onerase={clear} hidden={locked} />
  </div>

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    /* The local screen's rule, a little shorter: the standings and the
       room's own rows sit under the board here. */
    --board-size: min(90vw, 50vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .controls {
    display: grid;
    width: var(--board-size);
  }
</style>
