<!--
  The Ludo board: the track, the home columns, the yards and the centre, with
  every token not yet home. Shared by the one-device screen and the online
  one. Clicking a highlighted token calls `onchoose`; whether a token is
  highlighted is the rules' call, and whether anyone may click is the
  screen's (`interactive`).
-->
<script lang="ts">
  import {
    ALL_SEATS,
    homeCount,
    isSafeSquare,
    movableTokens,
    phaseOf,
    SEATS,
    TOKENS_PER_SEAT,
    type Game,
    type Seat,
  } from './game'
  import {
    CENTRE_ORIGIN,
    CENTRE_SPAN,
    HOME_COLUMNS,
    placeKey,
    placeOf,
    startOwner,
    TRACK,
    YARD_ORIGINS,
    YARD_SPAN,
    type Place,
    type Point,
  } from './layout'
  import { seatName, tokenDescription, tokenLabel } from './text'

  let {
    game,
    interactive,
    who,
    onchoose,
  }: {
    game: Game
    /** Whether the player to move may pick a token on this screen. */
    interactive: boolean
    /** A seat's name as the yard label says it. */
    who: (seat: Seat) => string
    onchoose: (seat: Seat, token: number) => void
  } = $props()

  const active = $derived(game.active)
  const over = $derived(phaseOf(game) === 'over')
  const movable = $derived(movableTokens(game))

  interface Piece {
    seat: Seat
    token: number
    progress: number
    canMove: boolean
  }

  /** Every token not yet home, grouped by the place it is drawn. */
  const pieces = $derived.by(() => {
    const byPlace: Record<string, Piece[]> = {}
    for (const seat of game.active) {
      game.tokens[seat].forEach((progress, token) => {
        const place = placeOf(seat, token, progress)
        if (place.kind === 'home') return
        const key = placeKey(place)
        const canMove =
          interactive && seat === game.turn && movable.includes(token)
        ;(byPlace[key] ??= []).push({ seat, token, progress, canMove })
      })
    }
    return byPlace
  })

  function at(place: Place): Piece[] {
    return pieces[placeKey(place)] ?? []
  }

  /** Inline placement on the 15-by-15 grid, 1-based as CSS counts. */
  function area(point: Point, span = 1): string {
    return (
      `grid-row: ${point.row + 1} / span ${span}; ` +
      `grid-column: ${point.column + 1} / span ${span}`
    )
  }

  function yardLabel(seat: Seat): string {
    if (!active.includes(seat)) return `${seatName(seat)}'s corner, not playing`
    const turn = !over && seat === game.turn ? ', to play' : ''
    return `${who(seat)}'s yard, ${homeCount(game, seat)} of ${TOKENS_PER_SEAT} home${turn}`
  }
</script>

{#snippet tokens(list: Piece[])}
  {#each list as piece (`${piece.seat}:${piece.token}`)}
    <button
      class="token s{piece.seat}"
      class:movable={piece.canMove}
      disabled={!piece.canMove}
      aria-label={tokenDescription(
        piece.seat,
        piece.token,
        piece.progress,
        piece.canMove,
      )}
      onclick={() => onchoose(piece.seat, piece.token)}
    >
      {tokenLabel(piece.seat, piece.token)}
    </button>
  {/each}
{/snippet}

<div class="board" role="group" aria-label="Ludo board">
  {#each TRACK as point, square (square)}
    {@const owner = startOwner(square)}
    {@const star = owner === null && isSafeSquare(square)}
    <div
      class="square {owner === null ? '' : `start s${owner}`}"
      class:star
      class:crowd={at({ kind: 'track', square }).length > 1}
      style={area(point)}
      data-mark={owner !== null ? SEATS[owner].letter : star ? '★' : undefined}
    >
      {@render tokens(at({ kind: 'track', square }))}
    </div>
  {/each}

  {#each ALL_SEATS as seat (seat)}
    {#each HOME_COLUMNS[seat] as point, step (step)}
      <div
        class="square column s{seat}"
        class:crowd={at({ kind: 'column', seat, step }).length > 1}
        style={area(point)}
      >
        {@render tokens(at({ kind: 'column', seat, step }))}
      </div>
    {/each}

    <div
      class="yard s{seat}"
      class:idle={!active.includes(seat)}
      class:turn={!over && seat === game.turn}
      style={area(YARD_ORIGINS[seat], YARD_SPAN)}
      role="group"
      aria-label={yardLabel(seat)}
    >
      <span class="yard-name" aria-hidden="true">
        {active.includes(seat) ? seatName(seat) : 'not playing'}
      </span>
      {#each Array.from({ length: TOKENS_PER_SEAT }, (_, i) => i) as slot (slot)}
        <div class="slot">
          {@render tokens(at({ kind: 'yard', seat, slot }))}
        </div>
      {/each}
    </div>
  {/each}

  <div class="centre" style={area(CENTRE_ORIGIN, CENTRE_SPAN)}>
    {#each ALL_SEATS as seat (seat)}
      {@const live = active.includes(seat)}
      <div
        class="quad q{seat} s{seat}"
        class:live
        role="img"
        aria-label={live
          ? `${seatName(seat)}: ${homeCount(game, seat)} of ${TOKENS_PER_SEAT} home`
          : `${seatName(seat)}: not playing`}
      >
        {live ? `${SEATS[seat].letter} ${homeCount(game, seat)}` : ''}
      </div>
    {/each}
  </div>
</div>

<style>
  .board {
    /* Four seats need four colours and the palette has fewer, so the third
       and fourth are mixed from it. None is ever the only signal: tokens carry
       initials, yards carry names and safe squares carry marks. */
    --seat-0: var(--game-x);
    --seat-1: var(--game-o);
    --seat-2: var(--game-win-highlight);
    --seat-3: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    --track-line: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    --board-mark: color-mix(in srgb, var(--game-text) 45%, var(--game-bg));
  }

  .s0 {
    --seat: var(--seat-0);
  }

  .s1 {
    --seat: var(--seat-1);
  }

  .s2 {
    --seat: var(--seat-2);
  }

  .s3 {
    --seat: var(--seat-3);
  }

  /* The shared board rule from both Tic Tac Toe games. At its cap a square is
     about 28px; at the 400x600 minimum about 22px. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes fixed, so no square is ever sized by the tokens on it. */
    grid-template-columns: repeat(15, 1fr);
    grid-template-rows: repeat(15, 1fr);
    gap: 1px;
    padding: 2px;
    width: var(--board-size);
    aspect-ratio: 1;
    background: var(--track-line);
    border: 2px solid var(--game-grid);
  }

  /* Grid items default to min-width/min-height: auto and would grow to fit
     their tokens; every item in every grid here opts out. */
  .board > *,
  .yard > *,
  .centre > * {
    min-width: 0;
    min-height: 0;
  }

  .square {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    align-content: center;
    overflow: visible;
    background: var(--game-bg);
  }

  /* The safe-square mark: a star, or the owner's initial on a start square.
     Absolutely positioned so it never takes part in sizing anything. */
  .square[data-mark]::before {
    content: attr(data-mark);
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--board-mark);
    font-size: calc(var(--board-size) / 30);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
  }

  .square.start {
    background: color-mix(in srgb, var(--seat) 55%, var(--game-bg));
  }

  .square.column {
    background: color-mix(in srgb, var(--seat) 35%, var(--game-bg));
  }

  .yard {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 10%;
    padding: 16%;
    background: color-mix(in srgb, var(--seat) 40%, var(--game-bg));
  }

  .yard.idle {
    background: color-mix(in srgb, var(--game-bg) 70%, var(--game-grid));
  }

  /* Whose turn: a double outline, a shape rather than a colour. */
  .yard.turn {
    outline: 4px double var(--game-grid);
    outline-offset: -6px;
  }

  .yard-name {
    position: absolute;
    top: 3%;
    left: 0;
    right: 0;
    text-align: center;
    font-size: calc(var(--board-size) / 34);
    font-weight: 700;
    line-height: 1.2;
    pointer-events: none;
  }

  .slot {
    display: grid;
    place-items: center;
    border: 1px solid var(--track-line);
    border-radius: 50%;
    background: var(--game-bg);
  }

  .centre {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 1px;
    background: var(--game-grid);
  }

  /* Clockwise from Ruby's top-left, matching the yards. */
  .q0 {
    grid-area: 1 / 1;
  }

  .q1 {
    grid-area: 1 / 2;
  }

  .q2 {
    grid-area: 2 / 2;
  }

  .q3 {
    grid-area: 2 / 1;
  }

  .quad {
    display: grid;
    place-items: center;
    background: var(--game-bg);
    font-size: calc(var(--board-size) / 36);
    font-weight: 700;
  }

  .quad.live {
    background: color-mix(in srgb, var(--seat) 45%, var(--game-bg));
  }

  .token {
    position: relative;
    width: 84%;
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 2px solid var(--seat);
    border-radius: 50%;
    background: color-mix(in srgb, var(--seat) 30%, var(--game-bg));
    /* Set explicitly: a disabled button would otherwise take the browser's
       greyed-out text, and most tokens are disabled most of the time. */
    color: var(--game-text);
    font-size: calc(var(--board-size) / 42);
    font-weight: 700;
    line-height: 1;
    cursor: default;
  }

  .slot .token {
    width: 70%;
    font-size: calc(var(--board-size) / 34);
  }

  /* Several tokens on one square: smaller and side by side, each still its
     own button. */
  .square.crowd .token {
    width: 48%;
    border-width: 1px;
    font-size: calc(var(--board-size) / 70);
  }

  /* Movable is an outline and a size change, never hover, so it reads the
     same on a touch screen. */
  .token.movable {
    z-index: 1;
    cursor: pointer;
    outline: 3px solid var(--game-win-highlight);
    outline-offset: 1px;
    transform: scale(1.1);
  }
</style>
