<!--
  Mahjong Solitaire's online screen. The board comes from the host; what this
  player has selected, and any hint they asked for, stay on this device. A
  click goes through the same rules as the local game, and only a matched pair
  is sent to the host (which checks it again).
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import {
    canHint,
    canShuffle,
    canUndo,
    clickTile,
    hint,
    hinted,
    pairsAvailable,
    phase,
    tilesLeft,
    type Game,
  } from './game'
  import MahjongTable from './MahjongTable.svelte'
  import type { Board } from './net'

  let { view, you, players, act }: OnlineProps<SoloView<Board>> = $props()

  const board = $derived(view.board)
  const result = $derived(phase(board.game))
  const done = $derived(result !== 'playing' || board.gaveUp)
  const watching = $derived(you === null)
  const locked = $derived(watching || done)

  /**
   * This player's own overlay on the host's board: a selection or a hint,
   * worked out by the local rules. Dropped whenever the board changes, since
   * a partner in co-op may have taken the selected tile.
   */
  let local = $state.raw<Game | null>(null)
  let seen = ''
  $effect(() => {
    const key = `${board.game.history.length}:${board.game.shufflesLeft}:${tilesLeft(board.game)}:${board.game.faces.join()}`
    if (key !== seen) {
      seen = key
      local = null
    }
  })

  const game = $derived(local ?? board.game)

  const status = $derived.by(() => {
    if (result === 'won') {
      return view.mode === 'coop' ? 'Cleared together!' : 'You cleared it!'
    }
    if (board.gaveUp) {
      return view.mode === 'coop' ? 'The board was given up.' : 'You gave up.'
    }
    if (watching) return `Watching. ${board.game.message}`
    return game.message
  })

  const infoText = $derived(
    `Tiles left: ${tilesLeft(game)} · ` +
      `Free pairs: ${result === 'won' ? 0 : pairsAvailable(game).length} · ` +
      `Shuffles left: ${game.shufflesLeft}`,
  )

  function take(i: number) {
    if (locked) return
    const next = clickTile(game, i)
    if (tilesLeft(next) < tilesLeft(game) && game.selected !== null) {
      act({ type: 'pair', a: game.selected, b: i })
      local = null
      return
    }
    local = next
  }

  function send(action: { type: 'shuffle' | 'undo' | 'give-up' }) {
    if (locked) return
    local = null
    act(action)
  }
</script>

<div class="game">
  <p class="status" role="status">{status}</p>

  <MahjongTable {game} hinted={hinted(game)} {locked} ontake={take} />

  <p class="info">{infoText}</p>

  <div class="tools">
    <button
      disabled={locked || !canHint(game)}
      onclick={() => (local = hint(game))}
    >
      Hint
    </button>
    <button
      disabled={locked || !canUndo(board.game)}
      aria-label={view.mode === 'coop'
        ? 'Undo, taking back the last move on the shared board'
        : 'Undo'}
      onclick={() => send({ type: 'undo' })}
    >
      Undo
    </button>
    <button
      aria-label={`Shuffle, ${board.game.shufflesLeft} left`}
      disabled={locked || !canShuffle(board.game)}
      onclick={() => send({ type: 'shuffle' })}
    >
      Shuffle ({board.game.shufflesLeft})
    </button>
    <button
      disabled={locked}
      aria-label={view.mode === 'coop'
        ? 'Give up, ending the board for everyone'
        : 'Give up'}
      onclick={() => send({ type: 'give-up' })}
    >
      Give Up
    </button>
  </div>

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
    color: var(--game-text);
  }

  /* Two lines reserved, as in the local game, so a longer message doesn't
     push the table down. */
  .status {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    min-height: 2.6em;
    line-height: 1.3;
    max-width: 420px;
    text-align: center;
  }

  .info {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .tools button {
    min-width: 90px;
    padding: 6px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tools button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .tools button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .tools button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  @media (max-height: 680px) {
    .game {
      gap: 4px;
    }

    .tools button {
      padding: 4px 12px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tools button {
      transition: none;
    }
  }
</style>
