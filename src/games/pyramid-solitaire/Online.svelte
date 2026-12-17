<!--
  Pyramid Solitaire's online screen. The board comes from the host; the only
  state kept here is what this player has selected, which never leaves the
  device until it completes a pair. A completed pair (or a King) is sent to
  the host, which checks it again, instead of being applied here.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import { pyramidLeft, stockTurn, type Ref } from './game'
  import { pick, type BoardView } from './net'
  import PyramidTable from './PyramidTable.svelte'
  import { IDLE_PROMPT } from './table'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  const game = $derived(view.board.game)
  const result = $derived(view.board.result)
  const watching = $derived(you === null)
  const locked = $derived(watching || result !== null)

  let selected = $state<Ref | null>(null)
  let message = $state<string | null>(null)

  // Any change to the board (yours, or a partner's in co-op) drops the
  // selection: what was picked may no longer be there.
  // Each room update brings a new copy of the board, so a change is spotted
  // by what any accepted action alters, not by identity.
  const signature = $derived(
    `${pyramidLeft(game)}/${game.stock.length}/${game.waste.length}/${game.pass}`,
  )
  let seen = ''
  $effect(() => {
    if (signature !== seen) {
      seen = signature
      selected = null
      message = null
    }
  })

  const status = $derived.by(() => {
    if (result === 'won') {
      return view.mode === 'coop'
        ? 'Pyramid cleared together!'
        : 'Pyramid cleared — you win!'
    }
    if (view.board.gaveUp) {
      return view.mode === 'coop' ? 'The board was given up.' : 'You gave up.'
    }
    if (result === 'lost') {
      const left = pyramidLeft(game)
      return `No moves left — ${left} pyramid ${left === 1 ? "card can't" : "cards can't"} be removed.`
    }
    if (watching) return 'Watching.'
    return message ?? IDLE_PROMPT
  })

  function oncard(ref: Ref) {
    if (locked) return
    const next = pick(game, selected, ref)
    selected = next.selected
    message = next.message
    if (next.remove) act({ type: 'remove', refs: next.remove })
  }

  function onstock() {
    if (locked) return
    selected = null
    switch (stockTurn(game)) {
      case 'no-passes':
        message = 'No passes left — the stock stays empty.'
        return
      case 'empty':
        message = 'The stock and waste are both empty.'
        return
      default:
        message = null
        act({ type: 'stock' })
    }
  }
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
  </div>

  <PyramidTable {game} {selected} {locked} {oncard} {onstock} />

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

  /* Two lines reserved, as in the local game, so a refusal doesn't push the
     table down. */
  .status {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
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
</style>
