<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { shotChanges } from './history'
  import type { Stat } from '../shared/hud/stat'
  import { applyPlan, chooseShot, DIFFICULTIES } from './ai'
  import PoolTable, { RAIL } from './PoolTable.svelte'
  import {
    callPocket,
    canShoot,
    mustCall,
    newRack,
    other,
    placeCue,
    placeProblem,
    remaining,
    resolve,
    statusText,
    type Game,
    type Seat,
  } from './game'
  import {
    DEGREE,
    POCKETS,
    restingBalls,
    rotate,
    step,
    strike,
    TICK,
    unit,
    WIDTH,
    type Ball,
    type Drop,
    type Shot,
    type Vec,
  } from './table'

  /** How long the computer "thinks" before showing its aim, then shooting. */
  const COMPUTER_THINK_MS = 900
  const COMPUTER_AIM_MS = 700
  /** How long the computer's aim line takes to sweep to its final direction. */
  const AIM_SWEEP_MS = 500
  /** Frames are capped so a stalled tab can't make one frame do a second's work. */
  const MAX_TICKS_PER_FRAME = 12
  /** How far one press of a move button or arrow key nudges the cue ball. */
  const NUDGE = 0.5

  /**
   * The table departs from the shared board rule (see the design doc): its
   * width is the smallest of 90vw, 37.5vh and 420px, sized for a 1-by-2 shape.
   * The fourth term keeps the screen from scrolling once the header, status,
   * tiles and controls are counted -- it only bites below about 880px tall.
   */
  const TABLE_WIDTH =
    'min(90vw, 37.5vh, 420px, ' +
    'calc((100vh - 218px - var(--hud-row)) * 57 / 107))'

  /**
   * Above the table, the tiles and the History button need more than its
   * width. Beside it `--hud-row` is 0px, and they stand against the table.
   */
  const TILES_ACROSS = `min(90vw, 420px, calc(${TABLE_WIDTH} + var(--hud-row) * 2))`

  /** Short visible labels for the pocket buttons, in POCKETS order. */
  const POCKET_GLYPHS = ['↖', '↗', '←', '→', '↙', '↘']

  // The setup's "mark" stands in for the break choice: X means the toss winner
  // breaks, O that they let the other side break. Neither is ever shown.
  const BREAK = 'X' as const
  const LET_THEM_BREAK = 'O' as const

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Replaced by the real rack once setup ends; this one is never shown.
  const placeholder = newRack(0)
  let game = $state.raw<Game>(placeholder)
  const history = createHistory()
  /** The balls as drawn: the game's, or a shot's in flight. */
  let balls = $state.raw<readonly Ball[]>(placeholder.balls)
  /** The computer's called pocket, shown before it shoots. */
  let shownCall = $state<number | null>(null)
  let aim = $state<Vec>({ x: 0, y: -1 })
  let power = $state(50)
  let placing = $state(false)
  let rolling = $state(false)
  let paused = $state(false)
  /** A one-off message that replaces the status line, e.g. a refused spot. */
  let note = $state('')
  /** Balls that dropped on the shot in flight, for the shrink-into-pocket. */
  let drops = $state.raw<readonly Drop[]>([])

  let shot: Shot | null = null
  let frame = 0
  let lastTime: number | null = null
  let accumulated = 0
  let dragging = false
  let svg = $state<SVGSVGElement | null>(null)

  const setupStep = $derived(stepFor(setup))
  const names = $derived<[string, string]>([
    roleLabel(setup.mode, 'first'),
    roleLabel(setup.mode, 'second'),
  ])
  const over = $derived(game.over !== null)
  const isComputerSeat = (seat: Seat) => setup.mode === 'pvc' && seat === 1
  const awaitingComputer = $derived(
    setupStep === 'play' && !over && !rolling && isComputerSeat(game.turn),
  )
  const humanCanAct = $derived(
    setupStep === 'play' && !over && !rolling && !awaitingComputer,
  )
  const shootable = $derived(humanCanAct && canShoot(game))
  const inHand = $derived(humanCanAct && game.inHand !== null)
  const calling = $derived(humanCanAct && mustCall(game))
  const called = $derived(game.called ?? shownCall)

  const status = $derived(
    rolling
      ? 'Balls rolling…'
      : note ||
          statusText(game, names) +
            (awaitingComputer ? ' The computer is thinking…' : ''),
  )
  const stats = $derived<Stat[]>(
    ([0, 1] as const).map((seat) => {
      const group = game.groups?.[seat]
      return {
        label: names[seat],
        value: group ? remaining(game, group) : '–',
        // Until a ball decides the groups the table is open to both.
        unit: group ?? 'open',
        active: !over && game.turn === seat,
      }
    }),
  )

  const cue = $derived(balls[0])
  const showAim = $derived(!rolling && !over && !cue.down)
  const aimDegrees = $derived(
    Math.round(((Math.atan2(aim.x, -aim.y) / DEGREE + 360) % 360) * 10) / 10,
  )

  function reducedMotion(): boolean {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  // --- Setup ---------------------------------------------------------------

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  /** The seat that breaks, from the toss and the winner's choice. */
  function breakerFor(s: Setup): Seat {
    const winner: Seat =
      s.call && s.flip && tossWinner(s.call, s.flip) === 'second' ? 1 : 0
    return s.startingMark === LET_THEM_BREAK ? other(winner) : winner
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer always chooses to break, so that screen is skipped for it.
    const next = withToss(setup, c, flip, () => BREAK)
    setup = next
    pendingToss = null
    if (next.startingMark) startRack(breakerFor(next))
  }

  function chooseBreak(mark: 'X' | 'O') {
    setup = { ...setup, startingMark: mark }
    startRack(breakerFor(setup))
  }

  function goBack() {
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    stopShot()
    setup = previous
  }

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const breakChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )

  // --- The rack ------------------------------------------------------------

  function setGame(next: Game) {
    game = next
    balls = next.balls
    shownCall = null
    note = ''
    // Ball in hand switches placing on by itself, for a person.
    placing = next.inHand !== null && !next.over && !isComputerSeat(next.turn)
  }

  function startRack(breaker: Seat) {
    stopShot()
    aim = { x: 0, y: -1 }
    power = 50
    setGame(newRack(breaker))
    history.start()
  }

  function playAgain() {
    // The break alternates; mode and difficulty stay, and there's no new toss.
    startRack(other(game.breaker))
  }

  // --- Shooting ------------------------------------------------------------

  function shoot() {
    if (!shootable) return
    begin(game)
  }

  function begin(from: Game) {
    game = from
    shot = strike(from.balls, aim, power)
    rolling = true
    placing = false
    note = ''
    drops = []
    lastTime = null
    accumulated = 0
    frame = requestAnimationFrame(tick)
  }

  /** Advances the shot by however many fixed ticks the elapsed time covers. */
  function tick(time: number) {
    frame = 0
    if (!shot) return
    const dt = lastTime === null ? 0 : Math.min(0.1, (time - lastTime) / 1000)
    lastTime = time
    if (!paused) {
      accumulated += dt
      for (let n = 0; n < MAX_TICKS_PER_FRAME && accumulated >= TICK; n++) {
        accumulated -= TICK
        if (!step(shot)) {
          finish()
          return
        }
      }
      if (shot.drops.length !== drops.length) drops = [...shot.drops]
      balls = restingBalls(shot)
    }
    frame = requestAnimationFrame(tick)
  }

  function finish() {
    if (!shot) return
    const done = shot
    shot = null
    rolling = false
    drops = []
    setGame(resolve(game, done))
    for (const { seat, kind, text } of shotChanges(game, names)) {
      history.add(
        kind,
        text,
        seat === null
          ? undefined
          : { name: names[seat], side: seat === 0 ? 'left' : 'right' },
      )
    }
  }

  function stopShot() {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    shot = null
    rolling = false
    drops = []
  }

  // Pause while the window is hidden, and pick up where it left off.
  $effect(() => {
    const onVisibility = () => {
      paused = document.hidden
      lastTime = null
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stopShot()
    }
  })

  // --- Aiming, power and ball in hand --------------------------------------

  function turn(degrees: number) {
    if (!humanCanAct) return
    aim = rotate(aim, degrees * DEGREE)
  }

  function setPower(value: number) {
    if (!humanCanAct) return
    power = Math.max(1, Math.min(100, Math.round(value)))
  }

  function tryPlace(x: number, y: number) {
    if (!inHand) return
    const problem = placeProblem(game, x, y)
    if (problem === null) {
      setGame(placeCue(game, x, y))
      placing = true
      return
    }
    note =
      problem === 'kitchen'
        ? 'The cue ball must go behind the head string (below the dashed line).'
        : problem === 'pocket'
          ? 'That spot is in a pocket.'
          : problem === 'ball'
            ? 'The cue ball can’t touch another ball.'
            : 'That spot is off the table.'
  }

  function nudge(dx: number, dy: number) {
    tryPlace(cue.x + dx, cue.y + dy)
  }

  function choosePocket(pocket: number) {
    if (!calling) return
    game = callPocket(game, pocket)
  }

  /** Table inches under a pointer event. */
  function tablePoint(event: PointerEvent): Vec | null {
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    if (!rect.width) return null
    const scale = (WIDTH + 2 * RAIL) / rect.width
    return {
      x: (event.clientX - rect.left) * scale - RAIL,
      y: (event.clientY - rect.top) * scale - RAIL,
    }
  }

  function pointAt(event: PointerEvent) {
    if (!humanCanAct) return
    const p = tablePoint(event)
    if (!p) return
    if (placing && game.inHand) {
      tryPlace(p.x, p.y)
      return
    }
    if ((p.x - cue.x) ** 2 + (p.y - cue.y) ** 2 > 0.01) {
      aim = unit(p.x - cue.x, p.y - cue.y)
    }
  }

  function onPointerDown(event: PointerEvent) {
    dragging = true
    try {
      svg?.setPointerCapture(event.pointerId)
    } catch {
      // Not every environment supports capture; dragging still works without.
    }
    pointAt(event)
  }

  function onPointerMove(event: PointerEvent) {
    // A drag aims; placing is by tap, so a drag never drags the cue ball.
    if (dragging && !(placing && game.inHand)) pointAt(event)
  }

  function onKeyDown(event: KeyboardEvent) {
    const fine = event.shiftKey
    const move = fine ? 0.1 : NUDGE
    const actions: Record<string, () => void> = {
      ArrowLeft: () => (placing ? nudge(-move, 0) : turn(fine ? -0.1 : -1)),
      ArrowRight: () => (placing ? nudge(move, 0) : turn(fine ? 0.1 : 1)),
      ArrowUp: () =>
        placing ? nudge(0, -move) : setPower(power + (fine ? 1 : 5)),
      ArrowDown: () =>
        placing ? nudge(0, move) : setPower(power - (fine ? 1 : 5)),
      ' ': shoot,
      Enter: shoot,
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  // --- The computer --------------------------------------------------------

  let sweep = 0

  /** Turns the aim line to `to`, sweeping unless motion is reduced. */
  function sweepAim(to: Vec) {
    cancelAnimationFrame(sweep)
    if (reducedMotion()) {
      aim = to
      return
    }
    const from = aim
    const started = performance.now()
    const animate = (now: number) => {
      const f = Math.min(1, (now - started) / AIM_SWEEP_MS)
      aim = unit(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f)
      if (f < 1) sweep = requestAnimationFrame(animate)
    }
    sweep = requestAnimationFrame(animate)
  }

  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return
    const snapshot = game
    const level = setup.difficulty
    let shootTimer: ReturnType<typeof setTimeout> | undefined
    const thinkTimer = setTimeout(() => {
      if (game !== snapshot) return
      const plan = chooseShot(snapshot, level)
      const ready = applyPlan(snapshot, plan)
      // Shown before it shoots: where it put the cue ball, what it called,
      // and the aim and power it chose.
      balls = ready.balls
      shownCall = ready.called
      power = Math.round(plan.power)
      sweepAim(plan.aim)
      shootTimer = setTimeout(
        () => {
          if (game !== snapshot) return
          cancelAnimationFrame(sweep)
          aim = plan.aim
          power = plan.power
          shownCall = null
          begin(ready)
        },
        reducedMotion() ? 300 : COMPUTER_AIM_MS,
      )
    }, COMPUTER_THINK_MS)
    return () => {
      clearTimeout(thinkTimer)
      clearTimeout(shootTimer)
      cancelAnimationFrame(sweep)
    }
  })

  // --- Drawing ------------------------------------------------------------

  const tableLabel = $derived(
    `Pool table. Aim ${aimDegrees} degrees, power ${Math.round(power)}.` +
      (placing && inHand ? ' Placing the cue ball.' : ''),
  )
</script>

<div class="game">
  {#if setupStep === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
    </div>
  {:else if setupStep === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`pool-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`pool-blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if setupStep === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} wins the toss.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if setupStep === 'mark'}
    <h2>{breakChooserLabel}, who breaks?</h2>
    <div class="choices">
      <button onclick={() => chooseBreak(BREAK)}>Break</button>
      <button onclick={() => chooseBreak(LET_THEM_BREAK)}>Let them break</button
      >
    </div>
  {:else}
    <HudLayout {stats} {history} boardWidth={TILES_ACROSS}>
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>
      {/snippet}

      {#snippet surface()}
        <div class="table-size" style:--table-width={TABLE_WIDTH}>
          <PoolTable
            bind:svg
            {balls}
            {drops}
            {aim}
            {showAim}
            {called}
            placing={placing && inHand}
            label={tableLabel}
            onpointerdown={onPointerDown}
            onpointermove={onPointerMove}
            onpointerup={() => (dragging = false)}
            onpointercancel={() => (dragging = false)}
            onkeydown={onKeyDown}
          />
        </div>
      {/snippet}

      {#snippet below()}
        <div class="controls">
          <div class="row shot-row">
            <button
              aria-label="Turn aim left"
              disabled={!humanCanAct}
              onclick={() => turn(-1)}>↺</button
            >
            <button
              aria-label="Turn aim right"
              disabled={!humanCanAct}
              onclick={() => turn(1)}>↻</button
            >
            <label class="power">
              <span>Power</span>
              <input
                type="range"
                aria-label="Power"
                min="1"
                max="100"
                value={Math.round(power)}
                disabled={!humanCanAct}
                oninput={(e) => setPower(Number(e.currentTarget.value))}
              />
              <span class="power-value" aria-hidden="true"
                >{Math.round(power)}</span
              >
            </label>
            <button class="shoot" disabled={!shootable} onclick={shoot}
              >Shoot</button
            >
          </div>

          <div class="row hand-row">
            <button
              class="place"
              aria-label="Place cue ball"
              aria-pressed={placing && inHand}
              disabled={!inHand}
              onclick={() => (placing = !placing)}>Place</button
            >
            <button
              aria-label="Move cue ball up"
              disabled={!(inHand && placing)}
              onclick={() => nudge(0, -NUDGE)}>↑</button
            >
            <button
              aria-label="Move cue ball down"
              disabled={!(inHand && placing)}
              onclick={() => nudge(0, NUDGE)}>↓</button
            >
            <button
              aria-label="Move cue ball left"
              disabled={!(inHand && placing)}
              onclick={() => nudge(-NUDGE, 0)}>←</button
            >
            <button
              aria-label="Move cue ball right"
              disabled={!(inHand && placing)}
              onclick={() => nudge(NUDGE, 0)}>→</button
            >
          </div>
        </div>

        <!-- The pocket buttons and the end-of-game row share one slot: the pockets
         are never needed once the rack is over. Both are always rendered and
         only hidden, so the column never grows or shrinks under the table. -->
        <div class="slot">
          <div class="row pockets" class:hidden={over} inert={over}>
            <span class="call-label" aria-hidden="true">Call the 8:</span>
            {#each POCKETS as pocket, i (i)}
              <button
                aria-label={`Call the ${pocket.name} pocket for the 8`}
                aria-pressed={called === i}
                disabled={!calling}
                onclick={() => choosePocket(i)}>{POCKET_GLYPHS[i]}</button
              >
            {/each}
          </div>
          <div class="row endgame" class:hidden={!over} inert={!over}>
            <button onclick={playAgain}>Play Again</button>
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if setupStep !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The table's own palette lives in PoolTable.svelte. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    --hud-gap: 3px;
    gap: 3px;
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

  .choices button {
    width: 100%;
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

  /* Three lines are reserved, so a long message never pushes the table. */
  .status {
    margin: 0;
    width: 100%;
    max-width: 420px;
    font-size: 0.8125rem;
    line-height: 1.25;
    height: 3.75em;
    overflow-y: auto;
    text-align: center;
  }

  .table-size {
    display: contents;
  }

  .controls {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }

  .row {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }

  .row button {
    min-width: 30px;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 0.875rem;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .row button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .row button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .row button:disabled {
    cursor: default;
    color: var(--text-muted);
    background: color-mix(in srgb, var(--btn) 50%, var(--bg-page));
  }

  .power {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8125rem;
  }

  .power input {
    width: 88px;
    min-width: 0;
    accent-color: var(--btn-active);
  }

  .power-value {
    width: 2.2em;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .call-label {
    font-size: 0.8125rem;
  }

  /* One slot, two rows stacked in the same cell. The grid sizes the cell to
     the larger of them, whichever is showing. */
  .slot {
    display: grid;
    grid-template-columns: auto;
    grid-template-rows: auto;
    justify-items: center;
  }

  .slot > .row {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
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

  @media (hover: hover) and (pointer: fine) {
    .row button:hover:not(:disabled) {
      background: var(--btn-hover);
    }
  }

  /* Short of the default window's height, the shot row and the ball-in-hand
     row merge into one. */
  @media (max-height: 879px) {
    .controls {
      flex-direction: row;
    }

    .row {
      gap: 3px;
    }

    .row button {
      min-width: 26px;
      padding: 0 6px;
    }

    /* The slider keeps its accessible name from aria-label. */
    .power > span {
      display: none;
    }

    .power input {
      width: 56px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .row button,
    .choices button {
      transition: none;
    }
  }
</style>
