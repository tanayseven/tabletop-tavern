<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import Die from '../shared/dice/Die.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { chooseToken, DIFFICULTIES, type LudoDifficulty } from './ai'
  import {
    ALL_SEATS,
    homeCount,
    isSafeSquare,
    movableTokens,
    move,
    newGame,
    openingRoll,
    phaseOf,
    roll,
    rollDie,
    SEATS,
    TOKENS_PER_SEAT,
    type Game,
    type PlayerCount,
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
  import {
    activeSeats,
    back,
    DEFAULT_KINDS,
    EMPTY_SETUP,
    isComputerSeat,
    stepFor,
    type LudoSetup,
    type SeatKind,
  } from './setup'
  import {
    eventText,
    openingText,
    seatName,
    tokenDescription,
    tokenLabel,
  } from './text'

  /**
   * The die. Injectable so the component test can fix every roll; the app
   * itself never passes one.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /**
   * How long a computer seat waits before rolling, and again before moving,
   * so a person watching can follow what happened. Fixed, per the design doc.
   */
  const COMPUTER_ROLL_DELAY_MS = 650
  const COMPUTER_MOVE_DELAY_MS = 550
  /**
   * After a person's roll that nobody could use hands the turn to someone
   * else, Roll ignores clicks this long, so a fast double-click cannot roll
   * for the next player too.
   */
  const HANDOVER_MS = 600

  let setup = $state<LudoSetup>({ ...EMPTY_SETUP })
  /** The seat screen's choices, committed only on Continue. */
  let draftKinds = $state<SeatKind[]>([...DEFAULT_KINDS])
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, so reassignment is the only change there is to track.
  let game = $state.raw<Game>(newGame([0, 2]))

  let rollButton = $state<HTMLButtonElement | null>(null)
  let handingOver = $state(false)
  let handoverTimer: ReturnType<typeof setTimeout> | undefined
  /** Holds each roll back until the die has tumbled. */
  const roller = createRoller()

  const step = $derived(stepFor(setup))
  const active = $derived(activeSeats(setup))
  const phase = $derived(phaseOf(game))
  const over = $derived(phase === 'over')
  const movable = $derived(movableTokens(game))
  const computerTurn = $derived(
    step === 'play' && !over && isComputerSeat(setup, game.turn),
  )
  const canRoll = $derived(
    step === 'play' &&
      phase === 'roll' &&
      !computerTurn &&
      !handingOver &&
      !roller.rolling,
  )

  /** The last value the die showed, which a forfeited third 6 still was. */
  const dieValue = $derived.by(() => {
    if (game.roll !== null) return game.roll
    const last = game.last
    if (!last) return null
    return last.kind === 'forfeit' ? 6 : last.roll
  })

  function who(seat: Seat): string {
    return seatName(seat) + (isComputerSeat(setup, seat) ? ' (computer)' : '')
  }

  const promptText = $derived.by(() => {
    if (game.winner !== null) return `${seatName(game.winner)} wins!`
    const name = who(game.turn)
    if (phase === 'roll') {
      return computerTurn
        ? `${name} is rolling…`
        : `${name}'s turn — roll the die.`
    }
    return computerTurn
      ? `${name} is choosing…`
      : `${name}: choose a highlighted token to move ${game.roll}.`
  })

  const eventLine = $derived.by(() => {
    const last = game.last
    if (!last) return setup.opening ? openingText(setup.opening) : ''
    let text = eventText(last)
    if (last.kind === 'moved' && last.roll === 6 && !over) {
      text += ` ${seatName(last.seat)} rolls again.`
    }
    return text
  })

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
          !computerTurn && seat === game.turn && movable.includes(token)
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

  // --- Setup ---

  function choosePlayers(players: PlayerCount) {
    setup = { ...setup, players }
  }

  function setKind(seat: Seat, kind: SeatKind) {
    draftKinds[seat] = kind
  }

  function confirmSeats() {
    setup = { ...setup, kinds: [...draftKinds] }
  }

  function chooseDifficulty(difficulty: LudoDifficulty) {
    setup = { ...setup, difficulty }
  }

  function rollOpening() {
    setup = { ...setup, opening: openingRoll(active, rng) }
  }

  function start() {
    if (!setup.opening) return
    game = newGame(active, setup.opening.first)
    setup = { ...setup, started: true }
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  // --- Play ---

  function doRoll() {
    if (!canRoll) return
    const before = game.turn
    const next = roll(game, rollDie(rng))
    roller.roll(() => {
      game = next
      if (game.turn !== before) {
        handingOver = true
        clearTimeout(handoverTimer)
        handoverTimer = setTimeout(() => (handingOver = false), HANDOVER_MS)
      }
    })
  }

  async function choose(seat: Seat, token: number) {
    // `move` takes a token index of the player to move, so a click on anyone
    // else's token must stop here rather than move the same-numbered one.
    if (computerTurn || seat !== game.turn) return
    const next = move(game, token)
    if (next === game) return // not a legal choice
    game = next
    // The chosen token has just been re-rendered on another square, taking
    // keyboard focus with it. Hand it to Roll, which is what comes next.
    await tick()
    if (canRoll) rollButton?.focus()
  }

  function playAgain() {
    // Same seats and difficulty; a fresh board and a fresh opening roll.
    const opening = openingRoll(active, rng)
    setup = { ...setup, opening }
    roller.cancel()
    game = newGame(active, opening.first)
  }

  $effect(() => () => clearTimeout(handoverTimer))

  // Drive the computer seats: roll after a pause, then move after another.
  // Every change of game re-runs this, which is what carries a computer seat
  // through a 6 and on to the next seat.
  $effect(() => {
    if (!computerTurn || !setup.difficulty || roller.rolling) return

    const snapshot = game
    const difficulty = setup.difficulty
    const rolling = phaseOf(snapshot) === 'roll'
    const timer = setTimeout(
      () => {
        // Guard against the game having moved on (reset, navigation) while
        // the timer was pending.
        if (game !== snapshot) return
        if (rolling) {
          const next = roll(snapshot, rollDie(rng))
          roller.roll(() => (game = next))
        } else {
          game = move(snapshot, chooseToken(snapshot, difficulty, rng))
        }
      },
      rolling ? COMPUTER_ROLL_DELAY_MS : COMPUTER_MOVE_DELAY_MS,
    )

    return () => clearTimeout(timer)
  })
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
      onclick={() => choose(piece.seat, piece.token)}
    >
      {tokenLabel(piece.seat, piece.token)}
    </button>
  {/each}
{/snippet}

<div class="game">
  {#if step === 'players'}
    <h2>How many players?</h2>
    <div class="choices">
      {#each [2, 3, 4] as const as count (count)}
        <button onclick={() => choosePlayers(count)}>{count} players</button>
      {/each}
    </div>
  {:else if step === 'seats'}
    <h2>Who sits where?</h2>
    <div class="seats">
      {#each active as seat (seat)}
        <div class="seat-row" role="group" aria-label={seatName(seat)}>
          <span class="seat-name s{seat}">
            <span class="swatch" aria-hidden="true"></span>
            {seatName(seat)}
          </span>
          <div class="toggle">
            {#each ['person', 'computer'] as const as kind (kind)}
              <button
                aria-pressed={draftKinds[seat] === kind}
                onclick={() => setKind(seat, kind)}
              >
                {kind === 'person' ? 'Person' : 'Computer'}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
    <div class="choices">
      <button onclick={confirmSeats}>Continue</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <p class="note">
      One level for every computer seat. The dice decide a lot, so no level wins
      every game.
    </p>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="ludo-blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="ludo-blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'opening'}
    <h2>Opening roll</h2>
    {#if setup.opening}
      <div class="opening" aria-live="polite">
        {#each setup.opening.rounds as round, index (index)}
          <p>
            {index === 0 ? 'Rolls' : 'Tied, so again'}:
            {round.map((r) => `${seatName(r.seat)} ${r.roll}`).join(', ')}
          </p>
        {/each}
        <p><strong>{seatName(setup.opening.first)} goes first.</strong></p>
      </div>
      <div class="choices">
        <button onclick={start}>Start</button>
      </div>
    {:else}
      <p class="note">
        Everyone rolls once and the highest goes first. Ties roll again.
      </p>
      <div class="choices">
        <button onclick={rollOpening}>Roll for first turn</button>
      </div>
    {/if}
  {:else}
    <div class="status" aria-live="polite">
      <p class="prompt">{promptText}</p>
      <p class="event">{eventLine}</p>
    </div>

    <div class="turn-bar">
      <span
        class="die"
        role="img"
        aria-label={roller.rolling
          ? 'Die, rolling'
          : dieValue === null
            ? 'Die, not rolled yet'
            : `Die shows ${dieValue}`}
        ><Die value={dieValue} rolling={roller.rolling} /></span
      >
      <button
        class="roll"
        bind:this={rollButton}
        disabled={!canRoll}
        onclick={doRoll}
      >
        Roll
      </button>
    </div>

    <!-- `group` rather than `grid`: the squares are not rows and columns a
         screen reader can walk, only places tokens sit. Every token names its
         own position instead. -->
    <div class="board" role="group" aria-label="Ludo board">
      {#each TRACK as point, square (square)}
        {@const owner = startOwner(square)}
        {@const star = owner === null && isSafeSquare(square)}
        <div
          class="square {owner === null ? '' : `start s${owner}`}"
          class:star
          class:crowd={at({ kind: 'track', square }).length > 1}
          style={area(point)}
          data-mark={owner !== null
            ? SEATS[owner].letter
            : star
              ? '★'
              : undefined}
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

    <!-- Always rendered, only hidden, so the row keeps its space below the
         board. Inserting it at game over would grow the centred column and
         shunt the board upwards. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={playAgain}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens: pre-game screens on the shell
     tokens, the board on the --game-* set. */
  .game {
    /* Four seats need four colours and the palette has fewer, so the third
       and fourth are mixed from it. None is ever the only signal: tokens carry
       initials, yards carry names and safe squares carry marks. */
    --seat-0: var(--game-x);
    --seat-1: var(--game-o);
    --seat-2: var(--game-win-highlight);
    --seat-3: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    --track-line: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    --board-mark: color-mix(in srgb, var(--game-text) 45%, var(--game-bg));

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
    color: var(--game-text);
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

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .note {
    margin: 0;
    max-width: 420px;
    text-align: center;
    color: var(--text-muted);
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button,
  .toggle button,
  .roll {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .toggle button:hover,
  .roll:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .roll:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  /* --- Who sits where --- */

  .seats {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    max-width: 420px;
  }

  .seat-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .seat-name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-button);
  }

  .swatch {
    width: 1em;
    height: 1em;
    border: 2px solid var(--game-grid);
    border-radius: 50%;
    background: var(--seat);
  }

  .toggle {
    display: flex;
  }

  .toggle button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  /* Pressed is carried by the fill *and* the weight, not by colour alone. */
  .toggle button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 700;
  }

  .opening {
    text-align: center;
  }

  .opening p {
    margin: 4px 0;
  }

  /* --- Play --- */

  /* Fixed heights, so a longer message never pushes the board down. */
  .status {
    width: 100%;
    max-width: 420px;
    text-align: center;
  }

  .status p {
    margin: 0;
  }

  .prompt {
    min-height: 1.3em;
    font-size: 1.125rem;
    font-weight: 600;
  }

  .event {
    min-height: 2.6em;
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .turn-bar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  /* The 3D die with its number beneath, about as tall as Roll beside it. */
  .die {
    --die-size: 40px;
    display: inline-flex;
  }

  .roll {
    min-width: 120px;
    padding: 8px 16px;
  }

  .roll:disabled {
    cursor: default;
    color: var(--text-muted);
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

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .back:hover {
    color: var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toggle button,
    .roll {
      transition: none;
    }
  }
</style>
