<!--
  Klondike's online screen. The board comes from the host; the only state kept
  here is what this player has selected, which never leaves the device until
  it becomes a move. Clicks go through the same select-then-place logic as the
  local game (table.ts), and a committed move is sent to the host instead of
  being applied here.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import type { Suit } from './cards'
  import { foundationTarget, isWon, type Source, type Target } from './game'
  import KlondikeTable from './KlondikeTable.svelte'
  import type { Board } from './net'
  import {
    clickColumn,
    clickFoundation,
    clickWaste,
    statusText,
    type Table,
  } from './table'

  let { view, you, players, act }: OnlineProps<SoloView<Board>> = $props()

  const game = $derived(view.board.game)
  const won = $derived(isWon(game))
  const done = $derived(won || view.board.gaveUp)
  const watching = $derived(you === null)
  const locked = $derived(watching || done)

  let selection = $state.raw<Source | null>(null)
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
  function click(next: (t: Table) => Table, target: (from: Source) => Target) {
    if (locked) return
    const before = table
    const after = next(before)
    if (after.past.length > 0 && before.selection) {
      act({
        type: 'move',
        source: before.selection,
        target: target(before.selection),
      })
      selection = null
      message = null
      return
    }
    selection = after.selection
    message = after.message
  }

  const toFoundation = (from: Source): Target =>
    foundationTarget(game, from) ?? { kind: 'foundation', suit: 0 }

  function onstock() {
    if (locked) return
    selection = null
    message = null
    act({ type: 'stock' })
  }

  const onwaste = () => click(clickWaste, toFoundation)

  const onfoundation = (suit: Suit) =>
    click(
      (t) => clickFoundation(t, suit),
      () => ({ kind: 'foundation', suit }),
    )

  const oncolumn = (column: number, index: number | null) =>
    click(
      (t) => clickColumn(t, column, index),
      (from) =>
        from.kind === 'tableau' && from.column === column
          ? toFoundation(from)
          : { kind: 'tableau', column },
    )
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
    <span class="moves">Moves: {game.moves}</span>
  </div>

  <KlondikeTable
    {table}
    {locked}
    chrome="420px"
    {onstock}
    {onwaste}
    {onfoundation}
    {oncolumn}
  />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--pad-btn);
    width: 100%;
    color: var(--game-text);
  }

  /* Two lines reserved, as in the local game, so a refusal doesn't push the
     table down. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .toolbar button {
    padding: 6px 14px;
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

  .moves {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
</style>
