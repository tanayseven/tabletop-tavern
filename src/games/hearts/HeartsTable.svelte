<!--
  The square Hearts table: a box for each seat round the edge and the trick
  in the middle, each card in front of whoever played it. Shared by the local
  and online screens; the parent sets --table-size.
-->
<script lang="ts" module>
  import type { Seat } from './game'

  export interface TableSeat {
    seat: Seat
    name: string
    cards: number
    total: number
    /** Points taken this hand. */
    points: number
    toMove: boolean
  }
</script>

<script lang="ts">
  import { cardName, isRed, rankLabel, SUIT_SYMBOLS, suitOf } from './cards'
  import type { Play } from './game'

  let {
    seats,
    trick,
    winner,
    side,
  }: {
    seats: readonly TableSeat[]
    trick: readonly Play[]
    /** The seat taking the trick shown, once it is complete. */
    winner: Seat | null
    /** Where a seat sits: 0 south (the viewer), 1 west, 2 north, 3 east. */
    side: (seat: Seat) => number
  } = $props()

  const SIDE_CLASS = ['south', 'west', 'north', 'east'] as const

  const nameOf = (seat: Seat) =>
    seats.find((s) => s.seat === seat)?.name ?? 'Player'

  function seatLabel(s: TableSeat): string {
    const parts = [
      s.name,
      `${s.cards} ${s.cards === 1 ? 'card' : 'cards'}`,
      `total ${s.total}`,
      `${s.points} this hand`,
    ]
    if (s.toMove) parts.push('to play')
    return parts.join(', ')
  }
</script>

<div class="table" role="group" aria-label="Hearts table">
  {#each seats as s (s.seat)}
    <div
      class="seat {SIDE_CLASS[side(s.seat)]}"
      class:to-move={s.toMove}
      role="group"
      aria-label={seatLabel(s)}
    >
      <span class="name"
        ><span class="marker" aria-hidden="true">{s.toMove ? '▶ ' : ''}</span
        >{s.name}</span
      >
      <span class="line" aria-hidden="true">
        {s.cards}
        {s.cards === 1 ? 'card' : 'cards'}
      </span>
      <span class="line" aria-hidden="true">
        {s.total} pts · +{s.points}
      </span>
    </div>
  {/each}

  <div class="trick" role="group" aria-label="Current trick">
    {#each trick as play (play.seat)}
      {@const wins = winner === play.seat}
      <div
        class="card played {SIDE_CLASS[side(play.seat)]}"
        class:red={isRed(play.card)}
        class:wins
        role="img"
        aria-label={`${nameOf(play.seat)}: ${cardName(play.card)}${wins ? ', takes the trick' : ''}`}
      >
        <span class="rank">{rankLabel(play.card)}</span>
        <span class="suit">{SUIT_SYMBOLS[suitOf(play.card)]}</span>
        {#if wins}<span class="star" aria-hidden="true">★</span>{/if}
      </div>
    {/each}
  </div>
</div>

<style>
  /* A square table, a seat box on each side and the trick in the middle.
     Both axes are explicit so no track is ever content-sized. */
  .table {
    display: grid;
    grid-template-columns: minmax(0, 22fr) minmax(0, 56fr) minmax(0, 22fr);
    grid-template-rows: minmax(0, 22fr) minmax(0, 56fr) minmax(0, 22fr);
    gap: 4px;
    padding: 4px;
    width: var(--table-size);
    aspect-ratio: 1;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 2px solid var(--game-grid);
    font-size: clamp(10px, calc(var(--table-size) / 30), 14px);
  }

  .seat,
  .trick {
    min-width: 0;
    min-height: 0;
  }

  .seat {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--game-grid);
    background: var(--game-bg);
    text-align: center;
    line-height: 1.15;
    overflow: hidden;
  }

  .seat.north {
    grid-area: 1 / 2;
  }

  .seat.west {
    grid-area: 2 / 1;
  }

  .seat.east {
    grid-area: 2 / 3;
  }

  .seat.south {
    grid-area: 3 / 2;
  }

  .seat.to-move {
    border: 3px solid var(--game-win-highlight);
  }

  .name {
    font-weight: 700;
  }

  .line {
    color: color-mix(in srgb, var(--game-text) 75%, var(--game-bg));
  }

  /* The trick laid out as a cross, each card in front of whoever played it. */
  .trick {
    grid-area: 2 / 2;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(3, minmax(0, 1fr));
    place-items: center;
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid var(--game-grid);
    border-radius: 4px;
    background: var(--game-bg);
    color: var(--game-text);
    line-height: 1;
    font-weight: 700;
  }

  .card.red {
    color: var(--game-x);
  }

  .played {
    height: 100%;
    aspect-ratio: 5 / 7;
    min-width: 0;
    min-height: 0;
    font-size: calc(var(--table-size) / 16);
  }

  .played.north {
    grid-area: 1 / 2;
  }

  .played.west {
    grid-area: 2 / 1;
  }

  .played.east {
    grid-area: 2 / 3;
  }

  .played.south {
    grid-area: 3 / 2;
  }

  .played.wins {
    outline: 3px solid var(--game-win-highlight);
  }

  .star {
    position: absolute;
    top: 2px;
    right: 2px;
    font-size: 0.6em;
    color: var(--game-win-highlight);
  }
</style>
