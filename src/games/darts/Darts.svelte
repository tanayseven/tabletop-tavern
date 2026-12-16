<script lang="ts">
  import {
    flipCoin,
    roleLabel,
    tossWinner,
    type Coin,
    type Mode,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { DIFFICULTIES } from './ai'
  import {
    RING,
    TARGETS,
    targetName,
    targetPoint,
    type Point,
    type TargetId,
  } from './board'
  import { BANDS, HALF, LABELS, NUMBER_SIZE } from './drawing'
  import {
    DEFAULT_OPTIONS,
    newMatch,
    type LegsToWin,
    type MatchOptions,
    type Seat,
    type StartScore,
  } from './game'
  import {
    back,
    chooseOrder,
    EMPTY_SETUP,
    firstThrower,
    recordToss,
    stepFor,
    type DartsSetup,
  } from './setup'
  import { aimLine, statusLine, visitLine, type Names } from './text'
  import {
    FLIGHT_STEPS,
    nudgeAim,
    release,
    setAim,
    sightAt,
    startThrowing,
    stepsFor,
    update,
    type StepClock,
    type Thrower,
    type Throwing,
  } from './throwing'

  /** Arrow-key aim steps, in board units: fine, and with Shift held. */
  const NUDGE = 2
  const NUDGE_SHIFT = 10

  const STARTS: readonly StartScore[] = [501, 301]
  const LENGTHS: readonly LegsToWin[] = [1, 2, 3]
  const SEATS: readonly Seat[] = [0, 1]

  let setup = $state<DartsSetup>({ ...EMPTY_SETUP })
  /** The options screen's selection, before it is confirmed. */
  let draft = $state<MatchOptions>({ ...DEFAULT_OPTIONS })
  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Raw, not deeply reactive: the rules never mutate state, and the loop
  // replaces it wholesale up to sixty times a second.
  let game = $state.raw<Throwing | null>(null)
  let paused = $state(false)
  let reduced = $state(false)
  /** The target last picked from the list; cleared when the aim moves. */
  let chosen = $state<TargetId | ''>('')

  let boardEl = $state<HTMLButtonElement | null>(null)

  const step = $derived(stepFor(setup))
  const names = $derived<Names>([
    roleLabel(setup.mode, 'first'),
    roleLabel(setup.mode, 'second'),
  ])

  const throwers = $derived<readonly [Thrower, Thrower]>([
    'human',
    setup.mode === 'pvc' && setup.difficulty ? setup.difficulty : 'human',
  ])

  const phase = $derived(game?.phase ?? 'over')
  const over = $derived(phase === 'over')
  const canAim = $derived(phase === 'aim' && !paused)

  const statusText = $derived(game ? statusLine(game, names, paused) : '')
  const visitText = $derived(game ? visitLine(game) : '')
  const aimText = $derived(game ? aimLine(game, names) : '')

  const darts = $derived(game?.match.leg.darts ?? [])
  const sight = $derived<Point | null>(
    game && (phase === 'aim' || phase === 'computer' || phase === 'flight')
      ? sightAt(game, reduced)
      : null,
  )
  const aimPoint = $derived(game ? game.aims[game.match.leg.toThrow] : null)

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const orderChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )

  function env() {
    return { rng: Math.random, reduced }
  }

  /** Every setup change goes through here, so reaching play starts a match. */
  function commit(next: DartsSetup) {
    setup = next
    if (stepFor(next) === 'play') startMatch()
  }

  function startMatch() {
    game = startThrowing(
      newMatch(setup.options ?? DEFAULT_OPTIONS, firstThrower(setup)),
      throwers,
    )
    paused = false
    chosen = ''
  }

  function chooseMode(mode: Mode) {
    commit({ ...setup, mode })
  }

  function chooseDifficulty(difficulty: Difficulty) {
    commit({ ...setup, difficulty })
  }

  function confirmOptions() {
    commit({ ...setup, options: { ...draft } })
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    pendingToss = null
    commit(recordToss(setup, c, flip))
  }

  function order(throwFirst: boolean) {
    commit(chooseOrder(setup, throwFirst))
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function throwNow() {
    if (!game || paused) return
    game = release(game, env())
  }

  function moveAim(next: Throwing) {
    // Pause disables throwing, and aiming with it: the sight is frozen, so a
    // moved aim would only show once play resumed.
    if (next === game || paused) return
    game = next
    chosen = ''
  }

  function aimAt(event: MouseEvent) {
    // Enter and Space on the board arrive as a click with no pointer detail:
    // that's the keyboard's throw. A real tap or click only ever aims.
    if (event.detail === 0) {
      throwNow()
      return
    }
    if (!game || !boardEl) return
    const rect = boardEl.getBoundingClientRect()
    if (!rect.width) return
    const scale = rect.width / 2 / HALF
    moveAim(
      setAim(game, {
        x: (event.clientX - rect.left - rect.width / 2) / scale,
        y: -(event.clientY - rect.top - rect.height / 2) / scale,
      }),
    )
  }

  function nudge(event: KeyboardEvent) {
    const d = event.shiftKey ? NUDGE_SHIFT : NUDGE
    const move: Record<string, [number, number]> = {
      ArrowLeft: [-d, 0],
      ArrowRight: [d, 0],
      ArrowUp: [0, d],
      ArrowDown: [0, -d],
    }
    const delta = move[event.key]
    if (!delta) return
    event.preventDefault()
    if (!game) return
    moveAim(nudgeAim(game, delta[0], delta[1]))
  }

  function pickTarget(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value
    if (!game || !value) return
    const id = value as TargetId
    if (paused) return
    const next = setAim(game, targetPoint(id))
    if (next === game) return
    game = next
    chosen = id
  }

  function playAgain() {
    // Same options and first thrower, no new toss. Focus goes to the board,
    // as the button just pressed is about to be hidden.
    startMatch()
    boardEl?.focus()
  }

  function togglePause() {
    paused = !paused
  }

  // The fixed-step loop. Animation frames only say how much time has passed;
  // the game itself advances in sixtieths of a second, so it runs at the same
  // speed on any refresh rate. Paused, it still draws but never steps.
  $effect(() => {
    if (step !== 'play') return
    let frame = 0
    let last: number | null = null
    let clock: StepClock = { carry: 0 }

    const tick = (now: number) => {
      const elapsed = last === null ? 0 : now - last
      last = now
      const result = stepsFor(clock, elapsed, { paused })
      clock = result.clock
      if (game && result.steps > 0 && game.phase !== 'over') {
        let next = game
        const e = env()
        for (let i = 0; i < result.steps; i++) next = update(next, e)
        game = next
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  })

  // A hidden window stops the game, and only the player resumes it.
  $effect(() => {
    const onVisibility = () => {
      if (document.hidden && game && game.phase !== 'over') paused = true
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  })

  // Not every webview implements matchMedia (jsdom doesn't), so this is
  // guarded and falls back to full motion.
  $effect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced = query.matches
    const onChange = () => (reduced = query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  })
</script>

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => chooseMode('pvp')}>Player vs Player</button>
      <button onclick={() => chooseMode('pvc')}>Player vs Computer</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`darts-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`darts-blurb-${level.id}`}>{level.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'options'}
    <h2>Choose the game</h2>
    <div class="choices">
      <div class="option-group" role="group" aria-label="Starting score">
        <span class="option-label">Starting score</span>
        <div class="option-row">
          {#each STARTS as start (start)}
            <button
              class="option"
              aria-pressed={draft.start === start}
              onclick={() => (draft = { ...draft, start })}>{start}</button
            >
          {/each}
        </div>
      </div>
      <div class="option-group" role="group" aria-label="Match length">
        <span class="option-label">Match length</span>
        <div class="option-row">
          {#each LENGTHS as legsToWin (legsToWin)}
            <button
              class="option"
              aria-pressed={draft.legsToWin === legsToWin}
              onclick={() => (draft = { ...draft, legsToWin })}
              >First to {legsToWin} leg{legsToWin === 1 ? '' : 's'}</button
            >
          {/each}
        </div>
      </div>
      <button onclick={confirmOptions}>Continue</button>
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} wins the toss.
      </p>
      <div class="choices">
        <button onclick={acknowledgeToss}>Continue</button>
      </div>
    {:else}
      <h2>Call the coin</h2>
      <div class="choices">
        <button onclick={() => call('heads')}>Heads</button>
        <button onclick={() => call('tails')}>Tails</button>
      </div>
    {/if}
  {:else if step === 'order'}
    <h2>{orderChooserLabel}, throw first or second?</h2>
    <div class="choices">
      <button onclick={() => order(true)}>Throw first</button>
      <button onclick={() => order(false)}>Throw second</button>
    </div>
  {:else if game}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="scoreboard">
      {#each SEATS as seat (seat)}
        {@const throwing = !over && game.match.leg.toThrow === seat}
        <div class="seat" class:throwing>
          <span class="seat-name">{names[seat]}</span>
          <span class="seat-score">{game.match.leg.remaining[seat]}</span>
          <span class="seat-legs">Legs {game.match.legsWon[seat]}</span>
          <span class="seat-turn">{throwing ? 'Throwing' : ''}</span>
        </div>
      {/each}
    </div>

    <button
      bind:this={boardEl}
      class="board"
      aria-label={`Dartboard. ${aimText} Tap or click to move the aim, arrow keys to nudge it, Enter or Space to throw.`}
      onclick={aimAt}
      onkeydown={nudge}
    >
      <svg
        viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`}
        aria-hidden="true"
      >
        <circle class="surround" r={HALF - 4} />
        {#each BANDS as band, i (i)}
          <path class={band.shade} d={band.d} />
        {/each}
        <circle class="ring-b" r={RING.outerBull} />
        <circle class="ring-a" r={RING.bull} />
        {#each LABELS as label (label.n)}
          <text class="number" x={label.x} y={label.y} font-size={NUMBER_SIZE}
            >{label.n}</text
          >
        {/each}

        {#each darts as dart, i (i)}
          <g transform={`translate(${dart.at.x} ${-dart.at.y})`}>
            <circle class="dart" r="8" />
            <text class="dart-number" font-size="11">{i + 1}</text>
          </g>
        {/each}

        {#if game.phase === 'flight' && game.flight}
          <circle
            class="flight"
            cx={game.flight.x}
            cy={-game.flight.y}
            r={8 + (30 * game.wait) / FLIGHT_STEPS}
          />
        {/if}

        {#if sight && aimPoint}
          <g class="sight" transform={`translate(${sight.x} ${-sight.y})`}>
            <circle class="halo" r="10" />
            <path class="halo" d="M -16 0 H 16 M 0 -16 V 16" />
            <circle r="10" />
            <path d="M -16 0 H 16 M 0 -16 V 16" />
          </g>
          <circle class="aim-dot" cx={aimPoint.x} cy={-aimPoint.y} r="3" />
        {/if}
      </svg>
    </button>

    <p class="line">{aimText}</p>
    <p class="line">{visitText}</p>

    <!-- The aim row and the end-of-match row share one reserved slot, one of
         them hidden at any time, so nothing is ever inserted into the column
         and the board never moves. Hidden rows are inert, so they stay out of
         the focus order and the accessibility tree. -->
    <div class="slot">
      <div class="aim-row" class:hidden={over} inert={over}>
        <select
          aria-label="Aim at"
          value={chosen}
          disabled={!canAim}
          onchange={pickTarget}
        >
          <option value="">Choose a target…</option>
          {#each TARGETS as id (id)}
            <option value={id}>{targetName(id)}</option>
          {/each}
        </select>
        <button class="primary" disabled={!canAim} onclick={throwNow}
          >Throw</button
        >
        <button aria-pressed={paused} onclick={togglePause}
          >{paused ? 'Resume' : 'Pause'}</button
        >
      </div>
      <div class="choices row endgame" class:hidden={!over} inert={!over}>
        <button onclick={playAgain}>Play Again</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The playing surface draws from the --game-* set; the pre-game screens are
     chrome, so their buttons stay on the shell's roles. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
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

  .choices button,
  .aim-row button,
  .aim-row select {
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

  .choices button:hover:not(:disabled),
  .aim-row button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .aim-row button:active:not(:disabled) {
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

  .option-group {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
  }

  .option-label {
    font-size: 1rem;
    color: var(--text-muted);
  }

  .option-row {
    display: flex;
    gap: 8px;
    width: 100%;
  }

  .option-row .option {
    flex: 1 1 0;
    min-width: 0;
    padding: 10px 6px;
    font-size: 1rem;
  }

  /* Chosen is said by a thick border and weight as well as the fill, so it
     never depends on colour alone. */
  .option[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 700;
    box-shadow: inset 0 0 0 3px var(--focus-ring);
  }

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  .status {
    margin: 0;
    font-size: 1.05rem;
    text-align: center;
    /* Two lines reserved: the longest messages wrap, and the board below must
       not move when they do. */
    min-height: 2.6em;
    max-width: min(90vw, 420px);
  }

  .scoreboard {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto;
    gap: 8px;
    width: min(90vw, 420px);
  }

  .seat {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-rows: auto auto;
    align-items: baseline;
    min-width: 0;
    min-height: 0;
    padding: 4px 10px;
    border: 2px solid var(--border);
    background: var(--game-bg);
  }

  /* The thrower is marked by the word "Throwing" and a heavier border, so the
     turn is never shown by colour alone. */
  .seat.throwing {
    border-color: var(--game-win-highlight);
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
  }

  .seat-name {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .seat-score {
    font-size: 1.5rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .seat-legs,
  .seat-turn {
    font-size: 0.875rem;
    color: var(--text-muted);
    min-height: 1.2em;
  }

  .seat-turn {
    text-align: right;
    font-weight: 600;
    color: var(--game-text);
  }

  .board {
    display: block;
    padding: 0;
    border: none;
    background: none;
    /* The shared square-board rule, plus one more cap: Darts carries more
       below its board than the other games (two readout lines, the aim row),
       so 55vh alone overflows the stage below ~900px tall -- by 111px at the
       400x600 minimum -- and clicking Throw scrolled the board away. 392px is
       the game header plus everything else in this column. */
    width: min(90vw, 55vh, calc(100vh - 392px), 420px);
    aspect-ratio: 1;
    flex: none;
    cursor: crosshair;
    touch-action: manipulation;
  }

  .board:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .board svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .surround {
    fill: var(--game-grid);
  }

  .board path {
    stroke: var(--game-grid);
    stroke-width: 0.8;
  }

  .single-light {
    fill: var(--game-bg);
  }

  .single-dark {
    fill: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
  }

  .ring-a {
    fill: var(--game-x);
  }

  .ring-b {
    fill: var(--game-o);
  }

  .number {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .dart {
    fill: var(--game-text);
    stroke: var(--game-bg);
    stroke-width: 2;
  }

  .dart-number {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .flight {
    fill: none;
    stroke: var(--game-text);
    stroke-width: 2.5;
  }

  /* The sight is drawn twice: a wide halo in the background colour under a
     narrow highlight, so it reads on every area of the board in both palettes. */
  .sight circle,
  .sight path {
    fill: none;
    stroke: var(--game-win-highlight);
    stroke-width: 2.5;
  }

  .sight .halo {
    stroke: var(--game-bg);
    stroke-width: 5.5;
  }

  .aim-dot {
    fill: var(--game-win-highlight);
    stroke: var(--game-bg);
    stroke-width: 1.5;
  }

  .line {
    margin: 0;
    min-height: 1.3em;
    font-size: 1rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* One grid cell, both rows stacked in it: the slot is as tall as the taller
     of the two, whichever is showing. */
  .slot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    width: min(100%, 420px);
  }

  .slot > * {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
  }

  .aim-row {
    display: flex;
    gap: 8px;
    justify-content: center;
    align-items: stretch;
  }

  .aim-row select {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 1rem;
    padding: 8px;
  }

  .aim-row button {
    flex: none;
    min-width: 88px;
  }

  .aim-row .primary {
    font-weight: 700;
  }

  .aim-row button:disabled,
  .aim-row select:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .hidden {
    visibility: hidden;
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
    .aim-row button,
    .aim-row select {
      transition: none;
    }
  }
</style>
