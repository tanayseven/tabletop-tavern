<script module lang="ts">
  export interface Delays {
    /** Between squares as a token steps along the path. */
    step: number
    /** Before a token climbs or slides, so the landing square registers. */
    jump: number
    /** Before a computer seat rolls. */
    computer: number
    /** Before a computer seat picks one of two dice. */
    choose: number
  }
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import Die from '../shared/dice/Die.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { chooseDie, LEVELS } from './ai'
  import { ladderShape, snakeShape } from './drawing'
  import {
    choose,
    hasFinished,
    newGame,
    roll,
    rollDice,
    type Game,
    type Report,
  } from './game'
  import {
    FINISH,
    isValidSeed,
    LAYOUT_OPTIONS,
    ladderAt,
    newSeed,
    SEED_MAX,
    SEED_MIN,
    snakeAt,
    squarePosition,
  } from './layouts'
  import {
    back,
    chooseCount,
    confirmSeats,
    difficultyNote,
    emptySetup,
    PLAYER_COUNTS,
    rulesFor,
    setOptions,
    start,
    stepFor,
    toggleSeat,
    type Options,
    type SeatKind,
    type Setup,
  } from './seats'
  import { sound } from './sound.svelte'
  import {
    movingText,
    ordinal,
    placesText,
    seatLabel,
    squareLabel,
    statusText,
    where,
  } from './text'

  const DELAYS: Delays = { step: 160, jump: 350, computer: 800, choose: 600 }

  // Both optional and only ever passed by tests: the game host renders this
  // with no props at all, so real play always uses `Math.random` and the
  // delays above.
  let { rng = Math.random, delays = DELAYS }: { rng?: Rng; delays?: Delays } =
    $props()

  const SQUARES = Array.from({ length: FINISH }, (_, k) => k + 1)
  const SEATS = [0, 1, 2, 3]

  let setup = $state<Setup>(emptySetup(newSeed()))
  let game = $state<Game>(newGame(2))
  /** Wins per seat, for as long as this screen stays open. */
  let tally = $state([0, 0, 0, 0])
  /** Where tokens are drawn while one is still stepping along the board. */
  let shown = $state<number[] | null>(null)
  let root = $state<HTMLElement | null>(null)
  /** What the seed box holds, which may be mid-edit and not yet valid. */
  let seedText = $state('')

  const step = $derived(stepFor(setup))
  const kinds = $derived(setup.kinds)
  const options = $derived(setup.options)
  const rules = $derived(rulesFor(options))
  const layout = $derived(rules.layout)
  const positions = $derived(shown ?? game.positions)
  /** Holds each roll back until the dice have tumbled. */
  const roller = createRoller()
  const moving = $derived(shown !== null)
  /** Dice in the air or a token on its way: either way, wait. */
  const busy = $derived(moving || roller.rolling)
  const note = $derived(difficultyNote(setup))
  /** True while the seed box holds something that is not a usable seed. */
  const seedInvalid = $derived(
    seedText !== '' && !isValidSeed(Number(seedText)),
  )
  const computerTurn = $derived(
    step === 'play' && !game.over && kinds[game.turn] === 'computer',
  )
  const canRoll = $derived(
    step === 'play' &&
      !game.over &&
      !busy &&
      !game.pending &&
      kinds[game.turn] === 'person',
  )
  const picking = $derived(
    step === 'play' &&
      !game.over &&
      !busy &&
      game.pending !== null &&
      kinds[game.turn] === 'person',
  )

  const status = $derived(
    moving && game.last
      ? movingText(game.last, kinds)
      : statusText(game, kinds),
  )

  const layoutLabel = $derived(
    LAYOUT_OPTIONS.find((o) => o.id === options.layout)?.label ?? '',
  )

  function prefersReducedMotion(): boolean {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  // --- Timers: every pending step is cancelled by a new game or unmount ---

  let timers: ReturnType<typeof setTimeout>[] = []

  function later(fn: () => void, ms: number) {
    timers.push(setTimeout(fn, ms))
  }

  function cancelTimers() {
    timers.forEach(clearTimeout)
    timers = []
  }

  $effect(() => cancelTimers)

  // --- Setup ---

  function update(next: Setup) {
    setup = next
  }

  function setOption<K extends keyof Options>(key: K, value: Options[K]) {
    update(setOptions(setup, { [key]: value }))
  }

  function onSeedInput(event: Event) {
    seedText = (event.currentTarget as HTMLInputElement).value
    const seed = Number(seedText)
    // Only a whole number in range replaces the board; anything else waits
    // for the player to finish typing.
    update(setOptions(setup, { seed, layout: 'random' }))
  }

  function newRandomLayout() {
    const seed = newSeed()
    seedText = String(seed)
    update(setOptions(setup, { seed, layout: 'random' }))
  }

  function setKind(seat: number, kind: SeatKind) {
    if (setup.kinds[seat] !== kind) update(toggleSeat(setup, seat))
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    update(previous)
  }

  async function startGame() {
    update(start(setup))
    resetGame()
    // The rules screen is long and is usually scrolled to its Start button;
    // the play screen must open at its top, with the status line and Roll in
    // view. (jsdom has no scrollIntoView, hence the optional call.)
    await tick()
    root?.scrollIntoView?.({ block: 'start' })
  }

  function resetGame() {
    cancelTimers()
    roller.cancel()
    shown = null
    game = newGame(setup.kinds.length)
  }

  // --- Play ---

  function press(fn: () => void) {
    // Every press on the game screen may wake the audio; nothing before one
    // does, so opening the game is always silent.
    sound.wake()
    fn()
  }

  function doRoll() {
    const before = game
    const after = roll(before, rules, rollDice(rules, rng))
    if (after === before) return
    sound.play('roll')
    roller.roll(() => {
      game = after
      if (!after.pending) animate(before, after)
    })
  }

  function pick(index: 0 | 1) {
    const before = game
    const after = choose(before, rules, index)
    if (after === before) return
    game = after
    animate(before, after)
  }

  /**
   * Walks the mover along its path one square at a time, then up or down any
   * snake or ladder. The game itself has already moved on; this only delays
   * what is drawn, and the Roll button waits for it.
   */
  function animate(before: Game, after: Game) {
    const report = after.last
    if (!report) return
    const o = report.outcome

    if (o === null || o.stayed || prefersReducedMotion()) {
      if (o?.jump) sound.play(o.jump)
      // Nothing to step through, but the result is still held for a moment
      // with Roll unavailable, so a double-click on Roll can't roll for the
      // next player as well.
      shown = [...after.positions]
      later(() => settle(report), delays.jump)
      return
    }

    const frame = [...before.positions]
    shown = frame
    const stepTo = (k: number) => {
      if (k < o.path.length) {
        frame[report.seat] = o.path[k]
        shown = [...frame]
        later(() => stepTo(k + 1), delays.step)
        return
      }
      const jump = o.jump
      if (!jump) {
        settle(report)
        return
      }
      later(() => {
        sound.play(jump)
        settle(report)
      }, delays.jump)
    }
    stepTo(0)
  }

  function settle(report: Report) {
    shown = null
    if (report.place === 1) {
      tally[report.seat] += 1
      sound.play('win')
    }
  }

  function playAgain() {
    press(resetGame)
  }

  // Drive the computer seats: roll after a pause, and pick a die after another.
  $effect(() => {
    if (!computerTurn || busy) return
    const snapshot = game
    const pending = snapshot.pending
    const ms = pending ? delays.choose : delays.computer
    const timer = setTimeout(() => {
      if (game !== snapshot) return
      if (pending) {
        const from = snapshot.positions[snapshot.turn]
        pick(chooseDie(rules, from, pending, options.level, rng))
      } else {
        doRoll()
      }
    }, ms)
    return () => clearTimeout(timer)
  })

  // --- Board ---

  function jumpAt(square: number) {
    const ladder = ladderAt(layout, square)
    if (ladder) return { kind: 'ladder' as const, to: ladder.to }
    const snake = snakeAt(layout, square)
    if (snake) return { kind: 'snake' as const, to: snake.to }
    return null
  }

  function seatsOn(square: number): number[] {
    return positions
      .map((p, seat) => (p === square ? seat : -1))
      .filter((seat) => seat >= 0)
  }

  function seatSummary(seat: number): string {
    const kind = kinds[seat] === 'computer' ? 'Computer' : 'Person'
    const place = hasFinished(game, seat)
      ? ` · ${ordinal(game.places.indexOf(seat) + 1)}`
      : ''
    return `${kind} · ${where(positions[seat])} · wins: ${tally[seat]}${place}`
  }
</script>

<div class="game" bind:this={root}>
  {#if step === 'players'}
    <h2>How many players?</h2>
    <div class="choices">
      {#each PLAYER_COUNTS as count (count)}
        <button onclick={() => update(chooseCount(setup, count))}>
          {count} players
        </button>
      {/each}
    </div>
  {:else if step === 'seats'}
    <h2>Who is each player?</h2>
    <ul class="seat-rows">
      {#each kinds as kind, seat (seat)}
        <li class="seat-row">
          <span class="token p{seat + 1}" aria-hidden="true">{seat + 1}</span>
          <span class="seat-name">{seatLabel(seat)}</span>
          {#if seat === 0}
            <span class="fixed">Person</span>
          {:else}
            <div
              class="toggle"
              role="group"
              aria-label="{seatLabel(seat)} is played by"
            >
              <button
                aria-pressed={kind === 'person'}
                onclick={() => setKind(seat, 'person')}>Person</button
              >
              <button
                aria-pressed={kind === 'computer'}
                onclick={() => setKind(seat, 'computer')}>Computer</button
              >
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    <div class="choices">
      <button onclick={() => update(confirmSeats(setup))}>Continue</button>
    </div>
  {:else if step === 'rules'}
    <h2>Board and rules</h2>
    <form
      class="rules"
      onsubmit={(event) => {
        event.preventDefault()
        startGame()
      }}
    >
      <fieldset>
        <legend>Layout</legend>
        {#each LAYOUT_OPTIONS as option (option.id)}
          <label class="option">
            <input
              type="radio"
              name="layout"
              value={option.id}
              checked={options.layout === option.id}
              onchange={() => setOption('layout', option.id)}
            />
            <span>
              <span class="option-label">{option.label}</span>
              <span class="blurb">{option.blurb}</span>
            </span>
          </label>
        {/each}
        <div class="seed-row">
          <label class="seed">
            Seed
            <input
              type="number"
              inputmode="numeric"
              min={SEED_MIN}
              max={SEED_MAX}
              value={seedText || String(options.seed)}
              disabled={options.layout !== 'random'}
              aria-invalid={seedInvalid}
              aria-describedby="seed-note"
              oninput={onSeedInput}
            />
          </label>
          <button type="button" class="small-btn" onclick={newRandomLayout}>
            New random layout
          </button>
        </div>
        <p class="note" id="seed-note" aria-live="polite">
          {seedInvalid
            ? `A seed is a whole number from ${SEED_MIN} to ${SEED_MAX.toLocaleString('en')}; still using ${options.seed}.`
            : ''}
        </p>
      </fieldset>

      <fieldset>
        <legend>Rolling past 100</legend>
        <label class="option">
          <input
            type="radio"
            name="overshoot"
            checked={options.overshoot === 'bounce'}
            onchange={() => setOption('overshoot', 'bounce')}
          />
          <span>Bounce back</span>
        </label>
        <label class="option">
          <input
            type="radio"
            name="overshoot"
            checked={options.overshoot === 'stay'}
            onchange={() => setOption('overshoot', 'stay')}
          />
          <span>Stay put</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>House rules</legend>
        <label class="option">
          <input
            type="checkbox"
            checked={options.sixAgain}
            onchange={(e) => setOption('sixAgain', e.currentTarget.checked)}
          />
          <span>Another roll on a six</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            checked={options.sendBack}
            onchange={(e) => setOption('sendBack', e.currentTarget.checked)}
          />
          <span>Send back on landing</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            checked={options.playOn}
            onchange={(e) => setOption('playOn', e.currentTarget.checked)}
          />
          <span>Play on for places</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            checked={options.chooseDie}
            onchange={(e) => setOption('chooseDie', e.currentTarget.checked)}
          />
          <span>Choose your die</span>
        </label>
      </fieldset>

      <fieldset disabled={note !== null} aria-describedby="level-note">
        <legend>Computer difficulty</legend>
        {#each LEVELS as level (level.id)}
          <label class="option">
            <input
              type="radio"
              name="level"
              checked={options.level === level.id}
              onchange={() => setOption('level', level.id)}
            />
            <span>
              <span class="option-label">{level.label}</span>
              <span class="blurb">{level.blurb}</span>
            </span>
          </label>
        {/each}
        <p class="note" id="level-note">
          {note ??
            'Even Hard is far from unbeatable: the dice decide most of the game.'}
        </p>
      </fieldset>

      <div class="choices">
        <button type="submit">Start</button>
      </div>
    </form>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <div class="controls">
      <span class="die"
        ><span class="sr">First die: {game.lastRoll[0] ?? '–'}</span><Die
          value={game.lastRoll[0] ?? null}
          rolling={roller.rolling}
        /></span
      >
      <!-- Always rendered, so turning on "choose your die" never shifts
           anything beside or below it. -->
      <span
        class="die"
        class:hidden={!rules.chooseDie}
        aria-hidden={!rules.chooseDie}
        ><span class="sr">Second die: {game.lastRoll[1] ?? '–'}</span><Die
          value={game.lastRoll[1] ?? null}
          rolling={roller.rolling && rules.chooseDie}
        /></span
      >
      <button
        class="roll"
        disabled={!canRoll}
        aria-label={rules.chooseDie ? 'Roll both dice' : 'Roll the die'}
        onclick={() =>
          press(() => {
            if (canRoll) doRoll()
          })}>Roll</button
      >
      <!-- One row, as in the design doc's mockup, so the play screen fits the
           default window. The pick buttons keep their place when hidden. -->
      <span
        class="picks"
        class:hidden={!picking}
        inert={!picking}
        role="group"
        aria-label="Choose a die"
      >
        {#each [0, 1] as const as index (index)}
          {@const value = game.pending?.[index]}
          <button
            aria-label={value === undefined
              ? 'No die to choose'
              : `Move by ${value}, the ${index === 0 ? 'first' : 'second'} die`}
            onclick={() => press(() => pick(index))}>Move {value ?? '–'}</button
          >
        {/each}
      </span>
      <button
        class="sound"
        aria-pressed={!sound.muted}
        onclick={() => press(() => sound.setMuted(!sound.muted))}
        >Sound: {sound.muted ? 'off' : 'on'}</button
      >
    </div>

    <div class="board-wrap">
      <ol class="board" aria-label="Snakes and Ladders board">
        {#each SQUARES as square (square)}
          {@const place = squarePosition(square)}
          {@const jump = jumpAt(square)}
          {@const here = seatsOn(square)}
          <li
            class="square"
            class:alt={(place.row + place.column) % 2 === 1}
            class:won={square === FINISH && game.over}
            style:grid-row={place.row + 1}
            style:grid-column={place.column + 1}
          >
            <span class="sr">{squareLabel(square, jump, here)}</span>
            <span class="num" aria-hidden="true">{square}</span>
            {#if jump}
              <span
                class="link"
                class:up={jump.kind === 'ladder'}
                aria-hidden="true"
                >{jump.kind === 'ladder' ? '↑' : '↓'}{jump.to}</span
              >
            {/if}
            {#if here.length > 0}
              <!-- Absolutely positioned, so a token arriving never resizes
                   its square. -->
              <span class="tokens" aria-hidden="true">
                {#each here as seat (seat)}
                  <span class="token p{seat + 1} slot{seat + 1}"
                    >{seat + 1}</span
                  >
                {/each}
              </span>
            {/if}
          </li>
        {/each}
      </ol>

      <svg
        class="drawing"
        viewBox="0 0 10 10"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {#each layout.ladders as ladder (ladder.from)}
          {@const shape = ladderShape(ladder)}
          <g class="ladder">
            {#each [...shape.rails, ...shape.rungs] as s, k (k)}
              <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
            {/each}
          </g>
        {/each}
        {#each layout.snakes as snake (snake.from)}
          {@const shape = snakeShape(snake)}
          <g class="snake">
            <path d={shape.body} />
            <circle cx={shape.head.cx} cy={shape.head.cy} r="0.2" />
          </g>
        {/each}
      </svg>
    </div>

    <p class="layout-line">
      Board: {layoutLabel}{options.layout === 'random'
        ? ` · seed ${options.seed}`
        : ''}
    </p>

    <ul class="players" aria-label="Players">
      {#each SEATS as seat (seat)}
        {#if seat < kinds.length}
          <li
            class:current={seat === game.turn && !game.over}
            aria-current={seat === game.turn && !game.over ? 'true' : undefined}
          >
            <span class="token p{seat + 1}" aria-hidden="true">{seat + 1}</span>
            <span class="player-name">{seatLabel(seat)}</span>
            <span class="player-info">{seatSummary(seat)}</span>
          </li>
        {/if}
      {/each}
    </ul>

    <!-- A line kept even before anyone has finished, so it never appears and
         pushes things about. -->
    <p class="places">
      {game.places.length > 0 ? `Places: ${placesText(game.places)}` : ' '}
    </p>

    <!-- Always rendered, only hidden, so the row keeps its space in the
         column. `inert` keeps the hidden buttons out of the focus order. -->
    <div
      class="choices row endgame"
      class:hidden={!game.over}
      inert={!game.over}
    >
      <button onclick={playAgain}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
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

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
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

  button {
    font: inherit;
  }

  .choices button,
  .controls button,
  .toggle button,
  .small-btn {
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

  .choices button:hover,
  .controls button:hover:not(:disabled),
  .toggle button:hover,
  .small-btn:hover {
    background: var(--btn-hover);
  }

  .choices button:active,
  .controls button:active:not(:disabled),
  .toggle button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .controls button:disabled {
    cursor: default;
    color: var(--text-muted);
    background: color-mix(in srgb, var(--btn) 50%, var(--game-bg));
  }

  .hidden {
    visibility: hidden;
  }

  /* --- Seats --- */

  .seat-rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .seat-row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .seat-name {
    font-size: 1.125rem;
    margin-right: auto;
  }

  .fixed {
    padding: var(--pad-btn);
    color: var(--text-muted);
  }

  .toggle {
    display: flex;
  }

  .toggle button {
    font-size: 1rem;
    padding: 8px 12px;
  }

  /* --- Board and rules --- */

  .rules {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  fieldset {
    margin: 0;
    padding: 8px 12px 12px;
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
    /* A fieldset's min-inline-size is min-content by default, which a long
       blurb would push past a 400px window. */
    min-inline-size: 0;
  }

  fieldset:disabled {
    color: var(--text-muted);
  }

  legend {
    font-weight: 600;
    padding: 0 4px;
  }

  .option {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    cursor: pointer;
  }

  .option > span {
    display: flex;
    flex-direction: column;
  }

  .option-label {
    font-size: 1rem;
  }

  .blurb,
  .note {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .note {
    margin: 4px 0 0;
  }

  .seed-row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 4px;
  }

  .seed {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .seed input {
    width: 8ch;
    padding: 6px;
    font: inherit;
    color: var(--text);
    background: var(--game-bg);
    border: 1px solid var(--border);
  }

  .small-btn {
    font-size: 1rem;
    padding: 6px 12px;
  }

  /* --- Play --- */

  .status {
    margin: 0;
    font-size: var(--fs-note);
    line-height: 1.3;
    /* Room for the longest message, so a long one never grows the column
       and nudges the board: four lines at the board's full width, five once
       the window narrows. */
    min-height: calc(4 * 1.3em);
    max-width: 420px;
    text-align: center;
  }

  @media (max-width: 480px) {
    .status {
      min-height: calc(5 * 1.3em);
    }
  }

  /* Wraps onto a second line in a narrow window. Every item has a fixed
     minimum width, so where it wraps never depends on what the dice show. */
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .controls button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  .picks {
    display: flex;
    gap: 8px;
  }

  /* The 3D die with its number beneath, about as tall as Roll beside it. */
  .die {
    --die-size: 32px;
    display: flex;
  }

  .roll {
    min-width: 96px;
  }

  .picks button {
    min-width: 88px;
  }

  .sound {
    min-width: 7em;
  }

  /* The shared sizing rule: one number across every game. */
  .board-wrap {
    --board-size: min(90vw, 55vh, 420px);
    position: relative;
    width: var(--board-size);
    aspect-ratio: 1;
    flex: none;
    /* Its own stacking context, so the drawing can sit between the squares'
       fills and their numbers. */
    isolation: isolate;
    border: 2px solid var(--game-grid);
    box-sizing: content-box;
  }

  .board {
    list-style: none;
    margin: 0;
    padding: 0;
    position: absolute;
    inset: 0;
    display: grid;
    /* Both axes, so a square's row never sizes itself to what is in it. */
    grid-template-columns: repeat(10, 1fr);
    grid-template-rows: repeat(10, 1fr);
    background: var(--game-bg);
  }

  .square {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--game-bg);
    font-size: calc(var(--board-size) / 38);
    line-height: 1;
  }

  .square.alt {
    background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
  }

  .square.won {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  /* Numbers and labels sit above the drawing, on a fill of their own, so a
     snake or ladder never hides one. */
  .num,
  .link {
    position: absolute;
    z-index: 2;
    padding: 1px 2px;
    background: color-mix(in srgb, var(--game-bg) 85%, transparent);
  }

  .num {
    top: 1px;
    left: 1px;
  }

  .link {
    right: 1px;
    bottom: 1px;
    font-weight: 700;
    color: var(--game-x);
  }

  .link.up {
    color: var(--game-o);
  }

  .drawing {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    pointer-events: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ladder {
    stroke: color-mix(in srgb, var(--game-o) 75%, transparent);
    stroke-width: 0.07;
  }

  .snake {
    stroke: color-mix(in srgb, var(--game-x) 70%, transparent);
    stroke-width: 0.14;
  }

  .snake circle {
    fill: color-mix(in srgb, var(--game-x) 80%, transparent);
    stroke: none;
  }

  /* Up to four tokens share a square as a two-by-two block, each in its own
     corner by seat, so all four stay visible and none hides another. */
  .tokens {
    position: absolute;
    inset: 12% 4% 4%;
    z-index: 3;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(2, 1fr);
    place-items: center;
    pointer-events: none;
  }

  .tokens .token {
    width: 88%;
    height: 88%;
    min-width: 0;
    min-height: 0;
    font-size: calc(var(--board-size) / 34);
  }

  .slot1 {
    grid-area: 1 / 1;
  }

  .slot2 {
    grid-area: 1 / 2;
  }

  .slot3 {
    grid-area: 2 / 1;
  }

  .slot4 {
    grid-area: 2 / 2;
  }

  /* Tokens carry their seat number, so colour is never the only signal. The
     four colours are the playing surface's existing ones. */
  .token {
    display: inline-grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 50%;
    border: 2px solid var(--game-bg);
    font-weight: 700;
    line-height: 1;
    color: var(--game-bg);
    flex: none;
  }

  .p1 {
    background: var(--game-x);
  }

  .p2 {
    background: var(--game-o);
  }

  .p3 {
    background: var(--game-win-highlight);
  }

  .p4 {
    background: var(--game-grid);
  }

  .layout-line {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .players {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    max-width: 420px;
  }

  .players li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px;
    border-left: 4px solid transparent;
  }

  .players .token {
    width: 1.3rem;
    height: 1.3rem;
    font-size: 0.8125rem;
  }

  .players li.current {
    border-left-color: var(--game-win-highlight);
    font-weight: 600;
  }

  .player-info {
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .places {
    margin: 0;
    min-height: 1.3em;
    text-align: center;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
    .controls button,
    .toggle button,
    .small-btn {
      transition: none;
    }
  }
</style>
