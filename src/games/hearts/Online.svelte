<!--
  Hearts' online screen. It draws the table from the host's view and sends
  each choice as a request the host may refuse. The only state it keeps is
  your picks while you choose three cards to pass.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import { cardName, shortName, SUIT_NAMES, suitOf, type Card } from './cards'
  import type { Seat } from './game'
  import HeartsHand from './HeartsHand.svelte'
  import HeartsTable from './HeartsTable.svelte'
  import { passesTo, type HeartsView } from './net'

  let { view, you, players, act }: OnlineProps<HeartsView> = $props()

  const SEATS: readonly Seat[] = [0, 1, 2, 3]
  const DIRECTION_WORDS = {
    left: 'passing to the left',
    right: 'passing to the right',
    across: 'passing across',
    none: 'no passing',
  } as const

  /** Your picks while passing, in the order you chose them. */
  let selected = $state<Card[]>([])
  const handNumber = $derived(view.handNumber)
  $effect(() => {
    void handNumber
    selected = []
  })

  const seated = $derived(you !== null)
  const passing = $derived(view.phase === 'passing')
  const submitted = $derived(view.passing !== null)
  const choosing = $derived(passing && seated && !submitted)
  const yourTurn = $derived(
    seated && view.phase === 'playing' && view.turn === you,
  )
  const between = $derived(
    view.phase === 'hand-over' || view.phase === 'game-over',
  )
  /** Your picks: the ones you sent once sent, otherwise the ones in hand. */
  const picks = $derived(passing && view.passing ? view.passing : selected)
  const fresh = $derived(view.received?.cards ?? [])

  const nameOf = (seat: Seat) =>
    seat === you ? 'You' : (players[seat]?.name ?? 'Player')
  /** "You take" / "Ben takes". */
  const verb = (seat: Seat, plural: string, single: string) =>
    seat === you ? `You ${plural}` : `${nameOf(seat)} ${single}`
  const points = (n: number) => (n === 1 ? '1 point' : `${n} points`)

  /** You sit at the bottom; the others follow clockwise. */
  const side = (seat: Seat) => (seat - (you ?? 0) + 4) % 4

  function list(names: string[]): string {
    if (names.length < 2) return names.join('')
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  }

  function scoresText(): string {
    const scores = view.handScores
    if (!scores) return ''
    if (view.moon !== null) {
      return `${verb(view.moon, 'shot', 'shot')} the moon! Everyone else takes 26.`
    }
    return `${SEATS.map((s) => `${nameOf(s)} ${scores[s]}`).join(', ')}.`
  }

  function resultText(): string {
    const won = view.winners
    if (won.length === 0) return ''
    const low = view.totals[won[0]]
    if (won.length > 1) {
      return `${list(won.map(nameOf))} share the win with ${low}.`
    }
    return won[0] === you
      ? `You win with ${low}!`
      : `${nameOf(won[0])} wins with ${low}.`
  }

  const status = $derived.by(() => {
    switch (view.phase) {
      case 'passing': {
        if (choosing) {
          const to = passesTo(view, you as Seat)
          return `Choose 3 cards to pass to ${to === null ? '' : nameOf(to)} (${selected.length} of 3 chosen).`
        }
        const waiting = SEATS.filter((s) => !view.chosen[s]).map(nameOf)
        return `Waiting for ${list(waiting)} to choose 3 cards to pass…`
      }
      case 'hand-over':
        return `Hand ${view.handNumber}: ${scoresText()}`
      case 'game-over':
        return `Game over. ${scoresText()} ${resultText()}`
      default: {
        let text = ''
        if (view.received) {
          text += `${nameOf(view.received.from)} passed you ${view.received.cards.map(shortName).join(', ')}. `
        }
        if (view.shown) {
          const n = view.shown.points
          text += `${verb(view.shown.winner, 'take', 'takes')} the trick (${n ? points(n) : 'no points'}). `
        }
        const led = view.trick.length
          ? SUIT_NAMES[suitOf(view.trick[0].card)]
          : null
        if (yourTurn) {
          if (led) return `${text}Your turn: ${led} were led.`
          return view.trickNumber === 0
            ? `${text}Your lead: lead the 2♣.`
            : `${text}Your lead.`
        }
        return `${text}${nameOf(view.turn)} is playing${led ? `, ${led} led` : ''}…`
      }
    }
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    view.phase === 'playing' &&
      players[view.turn] &&
      !players[view.turn].connected
      ? players[view.turn]
      : null,
  )

  const tableSeats = $derived(
    SEATS.map((seat) => ({
      seat,
      name: nameOf(seat),
      cards: view.counts[seat],
      total: view.totals[seat],
      points: view.points[seat],
      toMove:
        (view.phase === 'playing' && view.turn === seat) ||
        (passing && !view.chosen[seat]),
    })),
  )

  function clickCard(card: Card) {
    if (choosing) {
      if (selected.includes(card)) {
        selected = selected.filter((c) => c !== card)
      } else if (selected.length < 3) {
        selected = [...selected, card]
      }
      return
    }
    if (yourTurn && view.legal.includes(card)) act({ type: 'play', card })
  }

  function pass() {
    if (choosing && selected.length === 3) {
      act({ type: 'pass', cards: selected })
    }
  }

  function cardLabel(card: Card): string {
    let label = cardName(card)
    if (picks.includes(card)) label += ', chosen to pass'
    if (yourTurn && !view.legal.includes(card)) {
      label += ', cannot be played now'
    }
    if (fresh.includes(card)) label += ', passed to you'
    return label
  }
</script>

<div class="game">
  <p class="status" role="status" aria-live="polite">{status}</p>

  <HeartsTable
    seats={tableSeats}
    trick={view.trick.length ? view.trick : (view.shown?.plays ?? [])}
    winner={view.trick.length ? null : (view.shown?.winner ?? null)}
    {side}
  />

  <p class="info">
    Hand {view.handNumber} · {DIRECTION_WORDS[view.direction]} · {view.heartsBroken
      ? 'hearts broken'
      : 'hearts not broken'}
  </p>

  {#if view.hand}
    <HeartsHand
      cards={view.hand}
      chosen={(card) => picks.includes(card)}
      unplayable={(card) => yourTurn && !view.legal.includes(card)}
      fresh={(card) => fresh.includes(card)}
      disabled={(card) =>
        choosing ? false : !yourTurn || !view.legal.includes(card)}
      pressable={passing}
      label={cardLabel}
      onclick={clickCard}
    />
  {:else}
    <p class="hint">You are watching. Nobody's cards are shown to you.</p>
  {/if}

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- One reserved row: Pass, Next hand and Play Again take turns in the same
       cell, always rendered and only hidden, so the table never moves. -->
  <div class="actions">
    <div class="choices row" class:hidden={!choosing} inert={!choosing}>
      <button disabled={selected.length !== 3} onclick={pass}
        >Pass 3 cards</button
      >
    </div>
    <div
      class="choices row"
      class:hidden={view.phase !== 'hand-over' || !seated}
      inert={view.phase !== 'hand-over' || !seated}
    >
      <button onclick={() => act({ type: 'next' })}>Next hand</button>
    </div>
    <div
      class="choices row"
      class:hidden={view.phase !== 'game-over' || !seated}
      inert={view.phase !== 'game-over' || !seated}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  </div>
  <p class="hint" class:hidden={!between || seated}>
    The players will deal the next hand.
  </p>
</div>

<style>
  .game {
    /* The local screen's sizing (see Hearts.svelte), with a little more
       height kept back for the room's header and the reconnect line. */
    --table-size: min(90vw, 420px, calc((100vh - 320px) / 1.37));
    --hand-gap: 4px;
    --hand-card-w: calc((var(--table-size) - 6 * var(--hand-gap)) / 7);
    --hand-card-h: calc(var(--hand-card-w) * 1.3);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    width: 100%;
    max-width: 420px;
    text-align: center;
  }

  .info {
    margin: 0;
    font-size: 13px;
    line-height: 1.3;
    color: var(--text-muted);
    text-align: center;
    white-space: nowrap;
  }

  .hint {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    width: 100%;
    max-width: 420px;
  }

  .actions > .choices {
    grid-area: 1 / 1;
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

  .choices button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .choices button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled) {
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
