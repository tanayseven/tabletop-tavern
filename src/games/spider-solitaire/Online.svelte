<!--
  Spider's online screen. The board comes from the host; the only state kept
  here is what this player has selected, which never leaves the device until
  it becomes a move. Clicks go through the same select-then-place logic as the
  local game (table.ts), and a committed move or deal is sent to the host
  instead of being applied here.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import { isWon, RUNS_TO_WIN } from './game'
  import type { Board } from './net'
  import SpiderTable from './SpiderTable.svelte'
  import {
    clickCard,
    clickEmpty,
    clickStock,
    statusText,
    type Selection,
    type Table,
  } from './table'

  let { view, you, players, act }: OnlineProps<SoloView<Board>> = $props()

  const game = $derived(view.board.game)
  const won = $derived(isWon(game))
  const done = $derived(won || view.board.gaveUp)
  const watching = $derived(you === null)
  const locked = $derived(watching || done)

  let selection = $state.raw<Selection | null>(null)
  let message = $state<string | null>(null)

  // Any change to the board (yours, or a partner's in co-op) drops the
  // selection: what was picked up may no longer be there.
  let seenMoves = -1
  $effect(() => {
    if (game.moves !== seenMoves) {
      seenMoves = game.moves
      selection = null
      message = null
    }
  })

  const table = $derived<Table>({ game, past: [], selection, message })

  const status = $derived.by(() => {
    if (won) {
      return view.mode === 'coop' ? 'Solved together!' : 'You cleared it!'
    }
    if (view.board.gaveUp) {
      return view.mode === 'coop' ? 'The board was given up.' : 'You gave up.'
    }
    if (watching) return 'Watching.'
    return statusText(table)
  })

  /**
   * Runs a click through the local rules. If it would commit a move, the move
   * goes to the host (which checks it again); otherwise only the selection
   * and the status line change.
   */
  function click(next: (t: Table) => Table, to: number) {
    if (locked) return
    const before = table
    const after = next(before)
    if (after.past.length > 0 && before.selection) {
      const { column, index } = before.selection
      act({ type: 'move', from: column, index, to })
      selection = null
      message = null
      return
    }
    selection = after.selection
    message = after.message
  }

  function onstock() {
    if (locked) return
    const after = clickStock(table)
    if (after.past.length > 0) {
      selection = null
      message = null
      act({ type: 'deal' })
      return
    }
    selection = after.selection
    message = after.message
  }

  const oncard = (column: number, index: number) =>
    click((t) => clickCard(t, column, index), column)

  const onempty = (column: number) =>
    click((t) => clickEmpty(t, column), column)
</script>

<div class="game">
  <p class="status" aria-live="polite">{status}</p>

  <div class="toolbar">
    <button
      disabled={locked}
      onclick={() => act({ type: 'give-up' })}
      aria-label={view.mode === 'coop'
        ? 'Give up, ending the board for everyone'
        : 'Give up'}>Give Up</button
    >
    <span class="count">Moves: {game.moves}</span>
    <span class="count">Runs: {game.completed.length} of {RUNS_TO_WIN}</span>
  </div>

  <SpiderTable {table} {locked} chrome="420px" {onstock} {oncard} {onempty} />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  /* Three lines reserved, as in the local game, so a refusal doesn't push the
     table down. */
  .status {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: 3.9em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .toolbar button {
    padding: 6px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  .toolbar button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .toolbar button:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  .count {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    white-space: nowrap;
  }
</style>
