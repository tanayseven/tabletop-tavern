<!--
  The Fifteen Puzzle's online screen: your board in a race (or the leader's,
  when watching), the shared board in co-op, and the standings. Every slide is
  a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import Board from './Board.svelte'
  import { isSolved, levelLabel, type Game } from './game'

  let { view, you, players, act }: OnlineProps<SoloView<Game>> = $props()

  const game = $derived(view.board)
  const solved = $derived(isSolved(game.tiles))
  const mine = $derived(
    you !== null && (view.mode === 'coop' || view.boardOf === you),
  )
  const locked = $derived(!mine || solved)

  const statusText = $derived.by(() => {
    const moves = `${game.moves} ${game.moves === 1 ? 'move' : 'moves'}`
    if (solved) return `Solved in ${moves}!`
    return `${levelLabel(game.level)} · Moves: ${game.moves}`
  })
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <Board
    tiles={game.tiles}
    {solved}
    {locked}
    ontap={(index) => {
      if (!locked) act({ type: 'tap', index })
    }}
    onarrow={(direction) => {
      if (!locked) act({ type: 'arrow', direction })
    }}
  />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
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
    font-variant-numeric: tabular-nums;
  }
</style>
