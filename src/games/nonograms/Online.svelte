<!--
  Nonograms' online screen, for race and co-op alike: the grid the host sent
  (your own in a race, the shared one in co-op), the tool switch and the
  standings. The selected cell and the chosen tool are this screen's own
  business; every mark is a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import { isSolved, statusText, type Action, type Tool } from './game'
  import { gameOf, type BoardView } from './net'
  import PuzzleGrid from './PuzzleGrid.svelte'
  import ToolSwitch from './ToolSwitch.svelte'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  const game = $derived(gameOf(view.board))
  let tool = $state<Tool>('shade')
  let selected = $state(0)

  const solved = $derived(isSolved(game))
  /** Watching, or this board is done: nothing more to mark. */
  const locked = $derived(you === null || solved)

  function onmark(cell: number, action: Action) {
    if (locked) return
    act({ type: 'mark', cell, action })
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText(game)}</p>

  <PuzzleGrid {game} {tool} bind:selected {locked} {onmark} />

  <div class="controls">
    <ToolSwitch bind:tool hidden={locked} />
  </div>

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    /* The local screen's rule, a little shorter: the standings and the
       room's own rows sit under the grid here. */
    --board-size: min(90vw, 48vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    /* Three lines reserved, as on the local screen: the over-full warning
       lengthens the text to that at the minimum window, and the grid must
       not move when it appears. */
    min-height: 3.9em;
    max-width: var(--board-size);
    text-align: center;
  }

  .controls {
    display: grid;
    width: var(--board-size);
  }
</style>
