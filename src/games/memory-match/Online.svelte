<!--
  Memory Match's online screen. Everything comes from the host's view, which
  never carries a face-down card's symbol; every card turned is a request the
  host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import CardGrid, { type GridCard } from './CardGrid.svelte'
  import { FACES } from './game'
  import type { OnlineView } from './net'

  let { view, you, players, act }: OnlineProps<OnlineView> = $props()

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const pairs = (n: number) => `${n} ${n === 1 ? 'pair' : 'pairs'}`
  const pairCount = $derived(view.cards.length / 2)

  /** Whoever moves next: after a mismatch, the turn has passed on. */
  const mover = $derived(
    view.pending && view.players === 2 ? 1 - view.turn : view.turn,
  )
  const myTurn = $derived(you !== null && you === mover && !view.over)

  const statusText = $derived.by(() => {
    if (view.over) {
      if (view.players === 1) {
        return `All ${pairCount} pairs found in ${view.turns} turns.`
      }
      const [p, q] = view.scores
      if (p === q) return `It's a draw, ${p} pairs each.`
      const winner = p > q ? 0 : 1
      const who = nameOf(winner)
      return `${who} ${winner === you ? 'win' : 'wins'}, ${Math.max(p, q)} pairs to ${Math.min(p, q)}.`
    }
    const lead = myTurn ? 'Your turn' : `${nameOf(mover)}'s turn`
    if (view.pending && view.last) {
      const a = FACES[view.cards[view.last.a].face ?? 0].name
      const b = FACES[view.cards[view.last.b].face ?? 0].name
      return `${a} and ${b} don't match. ${lead}: pick a card.`
    }
    if (view.cards.every((c) => !c.up) && view.last?.match) {
      const found = FACES[view.cards[view.last.a].face ?? 0].plural
      return myTurn
        ? `You found a pair of ${found}. Pick another card.`
        : `${nameOf(view.turn)} found a pair of ${found} and goes again.`
    }
    const upCount = view.cards.filter((c) => c.up).length
    return upCount === 0
      ? `${lead}: pick a card.`
      : `${lead}: pick a second card.`
  })

  const scoreText = $derived(
    view.players === 1
      ? `Pairs: ${view.scores[0]} of ${pairCount} · Turns: ${view.turns}`
      : `${nameOf(0)}: ${pairs(view.scores[0])} · ${nameOf(1)}: ${pairs(view.scores[1])}`,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !view.over && players[mover]?.kind === 'member' && !players[mover].connected
      ? players[mover]
      : null,
  )

  function canPick(index: number): boolean {
    const card = view.cards[index]
    if (!myTurn || card.owner !== null) return false
    // A showing mismatch turns back with the next card, so either may be it.
    return view.pending || !card.up
  }

  const cards = $derived<GridCard[]>(
    view.cards.map((card, index) => {
      const where = `Row ${Math.floor(index / view.size) + 1}, card ${(index % view.size) + 1}`
      const name = card.face === null ? '' : FACES[card.face].name
      let label = `${where}, face down`
      if (card.owner !== null) {
        label =
          view.players === 1
            ? `${where}, ${name}, found`
            : `${where}, ${name}, claimed by ${nameOf(card.owner)}`
      } else if (card.up) {
        label = `${where}, ${name}, face up`
      }
      return {
        glyph: card.face === null ? null : FACES[card.face].glyph,
        label,
        up: card.up,
        claimed: card.owner !== null,
        seat: view.players === 1 ? null : card.owner,
        badge:
          card.owner === null
            ? null
            : view.players === 1
              ? 'Found'
              : (players[card.owner]?.name ?? '').slice(0, 3),
        disabled: !canPick(index),
      }
    }),
  )

  function pick(index: number) {
    if (canPick(index)) act({ type: 'turn', index })
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>
  <p class="score">{scoreText}</p>

  <CardGrid size={view.size} {cards} onpick={pick} onboard={() => {}} />

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so finishing doesn't shift the board
       (see CLAUDE.md's layout traps). -->
  <div
    class="choices row endgame"
    class:hidden={!view.over || you === null}
    inert={!view.over || you === null}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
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

  /* Two lines reserved, so the board never moves as the status changes. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    line-height: 1.3;
    min-height: 2.6em;
    display: flex;
    align-items: center;
    text-align: center;
  }

  .score,
  .hint {
    margin: 0;
    font-size: 18px;
    min-height: 1.3em;
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  .choices button {
    min-width: 160px;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
