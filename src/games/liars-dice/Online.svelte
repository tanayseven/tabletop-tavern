<!--
  Liar's Dice's online screen. It holds no game state of its own: everything
  comes from the host's view, which carries your own cup and nobody else's,
  and every click is a request the host may refuse. The table and the bid
  controls are the local screen's own.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import BidControls from './BidControls.svelte'
  import {
    bidProblem,
    DICE_PER_PLAYER,
    matchesFace,
    minRaise,
    type Bid,
    type Face,
  } from './game'
  import type { LastReveal, LiarsView } from './net'
  import SeatRow, { type DieSlot } from './SeatRow.svelte'
  import { bidText } from './text'

  let { view, you, players, act }: OnlineProps<LiarsView> = $props()

  const seats = $derived(Array.from({ length: view.players }, (_, i) => i))
  const diceInPlay = $derived(view.counts.reduce((sum, n) => sum + n, 0))
  const over = $derived(view.phase === 'over')
  const myTurn = $derived(
    you !== null && view.phase === 'bidding' && view.turn === you,
  )

  let selection = $state<Bid>({ quantity: 1, face: 2 })
  const problem = $derived(bidProblem(view.bid, selection, diceInPlay))

  // When the turn comes round, start the controls on a legal bid, as the
  // local screen does.
  $effect(() => {
    if (!myTurn) return
    const current = $state.snapshot(selection)
    if (!bidProblem(view.bid, current, diceInPlay)) return
    const prefer = view.bid?.face ?? current.face
    for (const face of [prefer, 2, 3, 4, 5, 6, 1] as Face[]) {
      const quantity = minRaise(view.bid, face, diceInPlay)
      if (quantity !== null) {
        selection = { quantity, face }
        return
      }
    }
  })

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? `Player ${player + 1}`)

  const faceWord = (n: number, face: Face) =>
    bidText({ quantity: n, face }).replace(/^\d+ /, '')

  function revealLine({ reveal }: LastReveal): string {
    const { bid, tally } = reveal
    const whose = bid.by === you ? 'your' : `${nameOf(bid.by)}'s`
    const count =
      bid.face === 1
        ? `${tally.total} (ones only)`
        : `${tally.total} (${tally.face} ${faceWord(tally.face, bid.face)} + ` +
          `${tally.ones} ${faceWord(tally.ones, 1)})`
    const verdict = reveal.stands ? 'the bid stands' : 'the bid fails'
    const loser = nameOf(reveal.loser)
    const lost = reveal.out
      ? reveal.loser === you
        ? 'You lose your last die and are out.'
        : `${loser} loses their last die and is out.`
      : `${loser} ${reveal.loser === you ? 'lose' : 'loses'} a die.`
    return (
      `${nameOf(reveal.challenger)} called Liar on ${whose} ${bidText(bid)}. ` +
      `The count is ${count}: ${verdict}. ${lost}`
    )
  }

  const openingLine = $derived.by(() => {
    const { opening } = view
    const last = opening.rounds[opening.rounds.length - 1]
    const roll = last.find((r) => r.seat === opening.first)?.roll
    const tie = opening.rounds.length > 1 ? ' after a tie' : ''
    return `${nameOf(opening.first)} won the opening roll with a ${roll}${tie}.`
  })

  const status = $derived.by(() => {
    if (over) {
      const result =
        view.winner === you ? 'You win!' : `${nameOf(view.winner ?? 0)} wins!`
      return view.last ? `${revealLine(view.last)} ${result}` : result
    }
    const said = view.bid
      ? `${nameOf(view.bid.by)} bid ${bidText(view.bid)}.`
      : view.last
        ? revealLine(view.last)
        : openingLine
    if (!myTurn) {
      return `${said} ${nameOf(view.turn)} ${view.bid ? 'to bid' : 'opens the bidding'}.`
    }
    return view.bid
      ? `${said} Your turn — raise it, or call Liar.`
      : `${said} Your turn — open the bidding.`
  })

  const hint = $derived.by(() => {
    if (!myTurn) return ''
    return problem ?? ''
  })

  /** The face the last challenge counted, while its cups are on show. */
  const countedFace = $derived(
    over ? (view.last?.reveal.bid.face ?? null) : null,
  )

  function slots(
    hand: readonly Face[] | null,
    count: number,
    face: Face | null,
  ): DieSlot[] {
    return Array.from({ length: DICE_PER_PLAYER }, (_, i) => {
      if (hand === null) {
        // Someone else's cup: as many hidden dice as they hold.
        return i < count
          ? { value: 1 as Face, shown: false, counts: false }
          : { value: null, shown: false, counts: false }
      }
      const value = hand[i] ?? null
      return {
        value,
        shown: true,
        counts: face !== null && value !== null && matchesFace(value, face),
      }
    })
  }

  function note(seat: number): string {
    if (view.counts[seat] === 0) return 'out'
    if (view.phase === 'bidding' && view.turn === seat) return 'to bid'
    const latest = view.latest[seat]
    return latest ? `bid ${bidText(latest)}` : ''
  }

  function label(seat: number): string {
    const count = view.counts[seat]
    const parts = [
      nameOf(seat),
      count === 0 ? 'out' : `${count} ${count === 1 ? 'die' : 'dice'}`,
    ]
    if (view.phase === 'bidding' && view.turn === seat) parts.push('to bid')
    const latest = view.latest[seat]
    if (latest) parts.push(`latest bid ${bidText(latest)}`)
    return parts.join(', ')
  }

  const diceLabel = (seat: number) =>
    seat === you ? 'Your dice' : `${nameOf(seat)}'s dice`

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[view.turn] && !players[view.turn].connected
      ? players[view.turn]
      : null,
  )
</script>

<div class="column">
  <p class="status" aria-live="polite">{status}</p>

  <div class="table" role="group" aria-label="Liar's Dice table">
    {#each seats as seat (seat)}
      <SeatRow
        name={nameOf(seat)}
        note={note(seat)}
        label={label(seat)}
        diceLabel={diceLabel(seat)}
        turn={view.phase === 'bidding' && view.turn === seat}
        out={view.counts[seat] === 0}
        slots={slots(view.dice[seat], view.counts[seat], countedFace)}
      />
    {/each}
  </div>

  {#if view.last && !over}
    {@const last = view.last}
    <details class="last">
      <summary>Cups at the last challenge</summary>
      <div class="table" role="group" aria-label="Cups at the last challenge">
        {#each seats as seat (seat)}
          <SeatRow
            name={nameOf(seat)}
            note={seat === last.reveal.loser ? 'lost a die' : ''}
            label={`${nameOf(seat)} at the last challenge`}
            diceLabel={`${diceLabel(seat)} at the last challenge`}
            turn={false}
            out={last.dice[seat].length === 0}
            slots={slots(last.dice[seat], 0, last.reveal.bid.face)}
          />
        {/each}
      </div>
    </details>
  {/if}

  {#if you !== null}
    <BidControls
      bind:selection
      {diceInPlay}
      enabled={myTurn}
      {problem}
      canLiar={myTurn && view.bid !== null}
      {hint}
      onbid={() => {
        if (myTurn && !problem) act({ type: 'bid', ...selection })
      }}
      onliar={() => {
        if (myTurn) act({ type: 'liar' })
      }}
    />
  {/if}

  <p class="score">
    Wins: {seats
      .map((seat) => `${nameOf(seat)} ${view.wins[seat]}`)
      .join(' · ')}
  </p>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so the end of a game doesn't shift the
       table (see CLAUDE.md's layout traps). -->
  <div
    class="endgame"
    class:hidden={!over || you === null}
    inert={!over || you === null}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
</div>

<style>
  /* The local screen's single centred column, at the app's board width. */
  .column {
    --column: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: var(--column);
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.35;
    min-height: calc(3 * 1.35em);
    text-align: center;
  }

  .table {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .last summary {
    cursor: pointer;
    color: var(--text-muted);
    font-size: 0.9rem;
    margin-bottom: 6px;
  }

  .score,
  .hint {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-muted);
    text-align: center;
  }

  .endgame {
    display: flex;
    justify-content: center;
  }

  .endgame button {
    min-width: 160px;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .endgame button:hover {
      background: var(--btn-hover);
    }
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .endgame button {
      transition: none;
    }
  }
</style>
