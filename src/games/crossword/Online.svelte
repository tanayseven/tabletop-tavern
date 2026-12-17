<!--
  Crossword's online screen. The letters come from the host's view; where this
  player is typing (the selected square and direction) is kept here, and only
  a letter put in or taken out of a square is sent.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import CrosswordPlay from './CrosswordPlay.svelte'
  import {
    apply,
    clickSquare,
    newGame,
    selectAnswer,
    statusText,
    type Action,
    type Game,
  } from './game'
  import type { BoardView } from './net'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  const board = $derived(view.board)
  const solved = $derived(board.solved)
  const locked = $derived(you === null || solved)

  /**
   * The letters as this player last typed them: overwritten by every view
   * from the host, so keys pressed faster than the host answers still find
   * the next empty square.
   */
  let entries = $derived(board.entries)
  /** Where this player is typing; starts afresh for a new puzzle. */
  const puzzleId = $derived(board.puzzle.id)
  let cursor = $derived.by(() => {
    // Every view is a new object, so only a new puzzle id resets the cursor.
    void puzzleId
    const fresh = untrack(() => newGame(board.puzzle))
    return { selected: fresh.selected, direction: fresh.direction }
  })

  const game = $derived<Game>({ puzzle: board.puzzle, entries, ...cursor })

  const status = $derived.by(() => {
    if (solved) return statusText(game)
    const left = board.puzzle.solution.filter(
      (letter, cell) => letter !== null && entries[cell] === '',
    ).length
    if (left === 0) return 'The grid is full, but at least one letter is wrong.'
    return `${left} square${left === 1 ? '' : 's'} left to fill.`
  })

  /** Moves the cursor to `next`, and sends the square it changed, if any. */
  function update(next: Game) {
    cursor = { selected: next.selected, direction: next.direction }
    const cell = next.entries.findIndex((letter, i) => letter !== entries[i])
    if (cell === -1) return
    entries = next.entries
    act({ type: 'set', cell, letter: next.entries[cell] })
  }

  function onaction(action: Action) {
    if (!locked) update(apply(game, action))
  }
</script>

<div class="game">
  <CrosswordPlay
    {game}
    {status}
    {solved}
    {locked}
    {onaction}
    onclick={(cell) => !locked && update(clickSquare(game, cell))}
    onclue={(index) => !locked && update(selectAnswer(game, index))}
  />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    /* The board rule every square board shares, a little shorter to leave
       room for the standings. */
    --board-size: min(90vw, 50vh, 420px);
    --keys-width: min(100%, calc(var(--board-size) + 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 100%;
    color: var(--game-text);
  }
</style>
