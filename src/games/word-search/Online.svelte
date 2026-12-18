<!--
  Word Search's online screen. The board comes from the host's view; the only
  thing kept here is a selection's start letter, since only a finished
  selection is sent.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import { isSolved, statusText, type Game, type Outcome } from './game'
  import LetterGrid from './LetterGrid.svelte'
  import WordList from './WordList.svelte'

  let { view, you, players, act }: OnlineProps<SoloView<Game>> = $props()

  /** The start letter of a selection under way, on this device only. */
  let start = $state<number | null>(null)
  /** A cancelled selection, which the host never hears about. */
  let cancelled = $state(false)

  const solved = $derived(isSolved(view.board))
  const locked = $derived(you === null || solved)

  const game = $derived.by((): Game => {
    const last: Outcome =
      start !== null
        ? { kind: 'started', cell: start }
        : cancelled
          ? { kind: 'cancelled' }
          : view.board.last
    return { ...view.board, start: locked ? null : start, last }
  })

  const status = $derived.by(() => {
    if (you === null && view.boardOf !== null) {
      const name = players[view.boardOf]?.name ?? 'The leader'
      return `${name}: ${view.board.found.length} of ${view.board.puzzle.placements.length} words found.`
    }
    return statusText(game)
  })

  function send(from: number, to: number) {
    start = null
    cancelled = false
    act({ type: 'select', from, to })
  }

  function ontap(cell: number) {
    if (locked) return
    if (start === null) {
      start = cell
      cancelled = false
    } else if (start === cell) {
      start = null
      cancelled = true
    } else send(start, cell)
  }

  function oncancel() {
    if (start === null) return
    start = null
    cancelled = true
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">
    {#key game}<span>{status}</span>{/key}
  </p>

  <LetterGrid
    {game}
    disabled={locked}
    {ontap}
    onselect={(from, to) => !locked && send(from, to)}
    {oncancel}
  />

  <WordList {game} />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    --board-size: min(90vw, 50vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.25;
    /* Two lines reserved, so the grid never moves when a message wraps. */
    min-height: 2.5em;
    max-width: 440px;
    text-align: center;
  }
</style>
