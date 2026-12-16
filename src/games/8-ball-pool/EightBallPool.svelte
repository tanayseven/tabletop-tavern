<script lang="ts">
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { applyPlan, chooseShot, DIFFICULTIES } from './ai'
  import {
    callPocket,
    canShoot,
    groupOf,
    groupsText,
    mustCall,
    newRack,
    other,
    placeCue,
    placeProblem,
    resolve,
    statusText,
    type Game,
    type Seat,
  } from './game'
  import {
    aimEnd,
    BALL_RADIUS,
    DEGREE,
    FOOT_SPOT,
    HEAD_STRING,
    LENGTH,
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
  /** Rail width around the felt, in table inches. */
  const RAIL = 3.5
  /** How far one press of a move button or arrow key nudges the cue ball. */
  const NUDGE = 0.5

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
  const groupsLong = $derived(groupsText(game, names))
  const groupsShort = $derived(groupsText(game, names, true))

  const cue = $derived(balls[0])
  const showAim = $derived(!rolling && !over && !cue.down)
  const aimLine = $derived(aimEnd(balls, cue, aim))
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
    let next: Setup = { ...setup, call: c, flip }
    // The computer always chooses to break, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: BREAK }
    }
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

  function ballClass(id: number): string {
    const g = groupOf(id)
    return g === 'cue' ? 'cue' : g === 'eight' ? 'eight' : g
  }

  function ballLabel(b: Ball): string {
    if (b.id === 0) return 'Cue ball'
    return `${b.id} ball, ${ballClass(b.id) === 'eight' ? 'the 8' : ballClass(b.id).slice(0, -1)}`
  }

  const tableLabel = $derived(
    `Pool table. Aim ${aimDegrees} degrees, power ${Math.round(power)}.` +
      (placing && inHand ? ' Placing the cue ball.' : ''),
  )
</script>

<div class="game">
  {#if setupStep === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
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
  {:else if setupStep === 'mark'}
    <h2>{breakChooserLabel}, who breaks?</h2>
    <div class="choices">
      <button onclick={() => chooseBreak(BREAK)}>Break</button>
      <button onclick={() => chooseBreak(LET_THEM_BREAK)}>Let them break</button
      >
    </div>
  {:else}
    <p class="status" aria-live="polite">{status}</p>
    <p class="groups">
      <span class="long">{groupsLong}</span>
      <span class="short">{groupsShort}</span>
    </p>

    <!-- The table takes focus for the keyboard controls; every one of them
         also has a visible button below. "application" is the right role for
         a surface that handles its own keys, but Svelte's checker doesn't
         count it as interactive. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <svg
      bind:this={svg}
      class="table"
      class:placing={placing && inHand}
      viewBox={`${-RAIL} ${-RAIL} ${WIDTH + 2 * RAIL} ${LENGTH + 2 * RAIL}`}
      role="application"
      aria-label={tableLabel}
      tabindex="0"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={() => (dragging = false)}
      onpointercancel={() => (dragging = false)}
      onkeydown={onKeyDown}
    >
      <defs>
        <clipPath id="pool-ball-clip">
          <circle r={BALL_RADIUS} />
        </clipPath>
      </defs>
      <rect
        class="rail"
        x={-RAIL}
        y={-RAIL}
        width={WIDTH + 2 * RAIL}
        height={LENGTH + 2 * RAIL}
        rx="1.5"
      />
      <rect class="felt" x="0" y="0" width={WIDTH} height={LENGTH} />
      <line
        class="head-string"
        x1="0"
        y1={HEAD_STRING}
        x2={WIDTH}
        y2={HEAD_STRING}
      />
      <circle class="spot" cx={FOOT_SPOT.x} cy={FOOT_SPOT.y} r="0.35" />

      {#each POCKETS as pocket, i (i)}
        <circle class="pocket" cx={pocket.x} cy={pocket.y} r={pocket.r} />
        {#if called === i}
          <circle
            class="called"
            cx={pocket.x}
            cy={pocket.y}
            r={pocket.r + 0.6}
          />
          <text
            class="called-label"
            x={pocket.x === 0
              ? 4.5
              : pocket.x === WIDTH
                ? WIDTH - 4.5
                : pocket.x}
            y={pocket.y === 0
              ? 4.5
              : pocket.y === LENGTH
                ? LENGTH - 4.5
                : pocket.y}
          >
            8
          </text>
        {/if}
      {/each}

      {#if showAim}
        <line class="aim" x1={cue.x} y1={cue.y} x2={aimLine.x} y2={aimLine.y} />
        {#if aimLine.ball !== null}
          <circle class="ghost" cx={aimLine.x} cy={aimLine.y} r={BALL_RADIUS} />
        {/if}
      {/if}

      {#each drops as drop (drop.id)}
        {@const p = POCKETS[drop.pocket]}
        <g transform={`translate(${p.x} ${p.y})`}>
          <g class="sinking">
            <circle class={`ball ${ballClass(drop.id)}`} r={BALL_RADIUS} />
          </g>
        </g>
      {/each}

      {#each balls as b (b.id)}
        {#if !b.down}
          <g
            class="ball-group"
            transform={`translate(${b.x} ${b.y})`}
            aria-label={ballLabel(b)}
            role="img"
          >
            <circle class={`ball ${ballClass(b.id)}`} r={BALL_RADIUS} />
            {#if groupOf(b.id) === 'stripes'}
              <rect
                class="band"
                clip-path="url(#pool-ball-clip)"
                x={-BALL_RADIUS}
                y={-BALL_RADIUS * 0.55}
                width={BALL_RADIUS * 2}
                height={BALL_RADIUS * 1.1}
              />
            {/if}
            <circle class="edge" r={BALL_RADIUS} />
            {#if b.id !== 0}
              <circle class="number-disc" r={BALL_RADIUS * 0.55} />
              <text class="number" y="0.05">{b.id}</text>
            {/if}
          </g>
        {/if}
      {/each}

      {#if showAim && placing && inHand}
        <circle class="in-hand" cx={cue.x} cy={cue.y} r={BALL_RADIUS + 0.8} />
      {/if}
    </svg>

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
          <span class="power-value" aria-hidden="true">{Math.round(power)}</span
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
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}

  {#if setupStep !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The felt, cushions, pockets and balls are mixed from the game palette, so
     both themes work without a colour of their own. Solids and stripes differ
     by shape (a full colour against a band) and by number, never by colour
     alone. */
  .game {
    --felt: color-mix(in srgb, var(--game-o) 70%, var(--game-bg));
    --rail: color-mix(in srgb, var(--game-x) 55%, var(--game-grid));
    --pocket: color-mix(in srgb, var(--game-text) 80%, var(--game-grid));
    --ball-cue: var(--game-bg);
    --ball-solid: var(--game-x);
    --ball-stripe: var(--game-win-highlight);
    --ball-eight: var(--game-text);
    --aim-line: var(--game-bg);
    --win: var(--game-win-highlight);

    display: flex;
    flex-direction: column;
    align-items: center;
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

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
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

  .groups {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.25;
    color: var(--text-muted);
    text-align: center;
    white-space: nowrap;
  }

  .groups .short {
    display: none;
  }

  /*
   * The table departs from the shared board rule (see the design doc): its
   * width is the smallest of 90vw, 37.5vh and 420px, sized for a 1-by-2 shape.
   * The fourth term keeps the screen from scrolling once the header, status
   * and controls are counted -- it only bites below about 880px tall.
   */
  .game {
    --table-width: min(90vw, 37.5vh, 420px, calc((100vh - 240px) * 57 / 107));
  }

  .table {
    display: block;
    width: var(--table-width);
    aspect-ratio: 57 / 107;
    flex: none;
    touch-action: none;
    cursor: crosshair;
  }

  .table.placing {
    cursor: pointer;
  }

  .rail {
    fill: var(--rail);
  }

  .felt {
    fill: var(--felt);
  }

  /* Mixed towards the felt rather than faded with opacity, so the markings
     read the same in both palettes. */
  .head-string {
    stroke: color-mix(in srgb, var(--aim-line) 60%, var(--felt));
    stroke-width: 0.2;
    stroke-dasharray: 1 1;
  }

  .spot {
    fill: color-mix(in srgb, var(--aim-line) 60%, var(--felt));
  }

  .pocket {
    fill: var(--pocket);
  }

  .called {
    fill: none;
    stroke: var(--win);
    stroke-width: 0.6;
  }

  .called-label {
    fill: var(--win);
    font-size: 2.6px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .aim {
    stroke: var(--aim-line);
    stroke-width: 0.25;
    stroke-dasharray: 0.8 0.6;
  }

  .ghost {
    fill: none;
    stroke: var(--aim-line);
    stroke-width: 0.25;
  }

  .ball.cue,
  .ball.stripes {
    fill: var(--ball-cue);
  }

  .ball.solids {
    fill: var(--ball-solid);
  }

  .ball.eight {
    fill: var(--ball-eight);
  }

  .band {
    fill: var(--ball-stripe);
  }

  .edge {
    fill: none;
    stroke: var(--game-text);
    stroke-width: 0.12;
  }

  .number-disc {
    fill: var(--ball-cue);
  }

  .number {
    fill: var(--game-text);
    font-size: 0.9px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .in-hand {
    fill: none;
    stroke: var(--win);
    stroke-width: 0.3;
    stroke-dasharray: 0.6 0.4;
  }

  /* A ball shrinking into its pocket. Decoration only: reduced motion drops
     it, and the ball simply vanishes. */
  .sinking {
    animation: sink 250ms ease-in forwards;
  }

  @keyframes sink {
    from {
      transform: scale(1);
    }
    to {
      transform: scale(0);
    }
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
     row merge into one, and the groups line shortens. */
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

    .groups .long {
      display: none;
    }

    .groups .short {
      display: inline;
    }
  }

  /* The long groups line needs about 400px; a narrower window takes the
     short form rather than scrolling sideways. */
  @media (max-width: 479px) {
    .groups .long {
      display: none;
    }

    .groups .short {
      display: inline;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sinking {
      display: none;
    }

    .row button,
    .choices button {
      transition: none;
    }
  }
</style>
