<!--
  Minesweeper's online screen, for race and co-op alike: the board the host
  sent (your own in a race, the shared one in co-op), the mines counter, the
  Reveal/Flag mode and the standings. The mode and the focused cell are this
  screen's own business; every reveal, flag and chord is a request the host
  may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import BoardGrid from './BoardGrid.svelte'
  import type { TapMode } from './game'
  import type { BoardView } from './net'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  const board = $derived(view.board)
  let mode = $state<TapMode>('reveal')
  let focusIndex = $state(0)

  const over = $derived(board.status === 'won' || board.status === 'lost')
  /** Watching, or this board is done: nothing more to do on it. */
  const locked = $derived(you === null || over)

  const remaining = $derived(
    board.mines -
      board.cells.filter((c) => c.kind === 'flag' || c.kind === 'wrong-flag')
        .length,
  )

  const statusText = $derived.by(() => {
    if (board.status === 'won') return 'Cleared — every safe cell is open!'
    if (board.status === 'lost') return 'A mine went off. This board is lost.'
    if (you === null) return 'Watching.'
    if (board.status === 'ready') {
      return 'Reveal any cell to start — the first one is always safe.'
    }
    return mode === 'flag'
      ? 'Flag mode: tapping a hidden cell flags it.'
      : 'Reveal mode: tapping a hidden cell reveals it.'
  })

  /** A plain tap: a chord on a number, otherwise whatever the mode says. */
  function tap(index: number) {
    if (locked) return
    const cell = board.cells[index]
    if (cell.kind === 'number') act({ type: 'chord', cell: index })
    else act({ type: mode === 'flag' ? 'flag' : 'reveal', cell: index })
  }

  function flag(index: number) {
    if (locked) return
    act({ type: 'flag', cell: index })
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <div class="toolbar">
    <span class="readout">Mines: {remaining}</span>
    <button
      class="tool mode"
      class:hidden={locked}
      inert={locked}
      aria-pressed={mode === 'flag'}
      onclick={() => (mode = mode === 'flag' ? 'reveal' : 'flag')}
      >⚑ Flag mode</button
    >
  </div>

  <BoardGrid
    width={board.width}
    height={board.height}
    views={board.cells}
    bind:focusIndex
    ontap={tap}
    onflag={flag}
  />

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
    gap: var(--pad-btn);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    max-width: var(--board-size);
    text-align: center;
  }

  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    width: var(--board-size);
    font-size: 0.875rem;
    white-space: nowrap;
  }

  .readout {
    font-variant-numeric: tabular-nums;
    min-width: 5.1em;
  }

  .tool {
    padding: 6px;
    font-size: inherit;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Hidden rather than removed, so the row keeps its height. */
  .tool.hidden {
    visibility: hidden;
  }

  .tool:hover {
    background: var(--btn-hover);
  }

  .tool:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* A ring as well as a fill, so "on" doesn't rest on colour alone. */
  .mode[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    box-shadow: inset 0 0 0 2px var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    .tool {
      transition: none;
    }
  }
</style>
