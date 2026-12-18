<!--
  TriPeaks' online screen. The board comes from the host; the only state kept
  here is the note explaining a refused click. A click is checked against the
  local rules first, so a card that doesn't fit is explained at once without a
  round trip; a legal one is sent to the host, which checks it again.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import { PEAK_COUNT, play, turnStock, type Game } from './game'
  import { describeOutcome, statusText } from './text'
  import TriPeaksTable from './TriPeaksTable.svelte'

  let { view, you, players, act }: OnlineProps<SoloView<Game>> = $props()

  const game = $derived(view.board)
  const done = $derived(game.result !== 'playing')
  const watching = $derived(you === null)
  const locked = $derived(watching || done)

  let note = $state('')

  // Any change to the board (yours, or a partner's in co-op) drops the note:
  // it was about a pile that may no longer be on top.
  let seen = -1
  $effect(() => {
    if (game.pile.length !== seen) {
      seen = game.pile.length
      note = ''
    }
  })

  const status = $derived.by(() => {
    if (game.result === 'won' && view.mode === 'coop') {
      return `Cleared together! Final score ${game.score}.`
    }
    if (game.result === 'lost' && view.mode === 'coop') {
      return `No moves left and the stock is empty. Final score ${game.score}.`
    }
    if (done) return statusText(game)
    if (watching) return 'Watching.'
    return statusText(game, note)
  })

  function onplay(place: number) {
    if (locked) return
    const outcome = play(game, place)
    if (outcome.kind === 'refused') {
      note = describeOutcome(outcome)
      return
    }
    act({ type: 'play', place })
  }

  function onturn() {
    if (locked || turnStock(game).kind === 'refused') return
    act({ type: 'turn' })
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{status}</p>

  <p class="score">
    Score {game.score} · Run {game.run} · Peaks {game.peaksCleared} of {PEAK_COUNT}
  </p>

  <TriPeaksTable {game} {locked} {onplay} {onturn} />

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

  /* Four lines reserved, as in the local game, so a refusal doesn't push the
     table down. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 5.2em;
    max-width: 540px;
    text-align: center;
  }

  .score {
    margin: 0;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
</style>
