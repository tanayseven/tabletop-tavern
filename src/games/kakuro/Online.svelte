<!--
  Kakuro's online screen, for race and co-op alike: the board the host sent
  (your own in a race, the shared one in co-op), the number pad and the
  standings. Which square is selected is this screen's own business; every
  digit is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import BoardGrid from './BoardGrid.svelte'
  import { digitForKey, isSolved, statusText, type Game } from './game'
  import NumberPad from './NumberPad.svelte'
  import type { Digit } from './puzzle'

  let { view, you, players, act }: OnlineProps<SoloView<Game>> = $props()

  const game = $derived(view.board)
  let selected = $state<number | null>(null)

  const solved = $derived(isSolved(game))
  /** Watching, or this board is done: nothing more to enter. */
  const locked = $derived(you === null || solved)

  function place(digit: Digit) {
    if (locked || selected === null) return
    act({ type: 'enter', square: selected, digit })
  }

  function clear() {
    if (locked || selected === null) return
    act({ type: 'erase', square: selected })
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    // The arrow keys are the board's own (see BoardGrid.svelte).
    const digit = digitForKey(event.key)
    if (digit) {
      place(digit)
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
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
    line-height: 1.3;
    /* Two lines reserved, as on the local screen: a problem wraps the line,
       and the board below must not move when it does. */
    min-height: 2.6em;
    text-align: center;
  }

  .controls {
    display: grid;
    width: var(--board-size);
  }
</style>
