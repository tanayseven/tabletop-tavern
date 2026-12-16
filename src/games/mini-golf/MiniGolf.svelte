<script lang="ts">
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { DIFFICULTIES, planShot, seededRng, type Shot } from './ai'
  import {
    aimAt,
    AIM_FINE_STEP,
    AIM_STEP,
    bearing,
    changePower,
    dragAim,
    percent,
    POWER_FINE_STEP,
    POWER_STEP,
    turnAim,
    type Aim,
  } from './aim'
  import { accumulate } from './clock'
  import {
    COURSE_SIZE,
    HOLES,
    holesFor,
    parOf,
    type CourseChoice,
    type Point,
  } from './course'
  import {
    currentPlayer,
    drawOrder,
    holeOf,
    newGame,
    step as stepGame,
    strike,
    totalOf,
    type Game,
    type GameEvent,
  } from './game'
  import { BALL_R, CUP_R, gateAt } from './physics'
  import {
    back,
    choosePlayers as withPlayers,
    DEFAULT_KINDS,
    EMPTY_SETUP,
    isComputerSeat,
    PLAYER_COUNTS,
    stepFor,
    type GolfSetup,
    type SeatKind,
  } from './setup'
  import {
    eventText,
    playerName,
    resultText,
    shortName,
    turnText,
  } from './text'

  /**
   * The source of every random draw: the order of play, and the seed for the
   * computer players' errors. Injectable so the component test can fix them;
   * the app itself never passes one.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** The computer's pause before striking, with its aim line shown: 0.75 s. */
  const COMPUTER_DELAY_FRAMES = 90
  /** Ball positions kept for the fading trail behind a rolling ball. */
  const TRAIL_LENGTH = 24
  /** How long the ripple where a ball drops into water lasts. */
  const RIPPLE_MS = 600
  /** Course units of aim line per unit of power, and its shortest length. */
  const AIM_LINE_MIN = 4
  const AIM_LINE_SPAN = 22

  let setup = $state<GolfSetup>({ ...EMPTY_SETUP })
  /** The seat screen's choices, committed only on Continue. */
  let draftKinds = $state<SeatKind[]>([...DEFAULT_KINDS])
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, so reassignment is the only change there is to track.
  let game = $state.raw<Game>(newGame({ players: 1, holes: [0] }))
  let aim = $state<Aim>({ angle: -Math.PI / 2, power: 0.4 })
  /** The latest event, in words; the status line adds whose turn it is. */
  let message = $state('')
  let paused = $state(false)
  let scorecardOpen = $state(false)
  let trail = $state.raw<Point[]>([])
  let ripple = $state<{ at: Point; key: number } | null>(null)

  let course = $state<SVGSVGElement | null>(null)

  /** A drag in progress: where it began, and the aim to restore on cancel. */
  let drag: { start: Point; before: Aim } | null = null

  /**
   * The computer's next stroke: planned for frame `at`, and filled in once
   * the planner finishes. Hard's planner runs a slice per redraw.
   */
  let plan: {
    at: number
    work: Generator<void, Shot, void>
    shot: Shot | null
  } | null = null
  /** Seeds the computer's errors for the round. */
  let roundRng: Rng = seededRng(0)

  const step = $derived(stepFor(setup))
  const hole = $derived(holeOf(game))
  const over = $derived(game.phase === 'over')
  const player = $derived(currentPlayer(game))
  const computerTurn = $derived(
    step === 'play' && !over && isComputerSeat(setup, player),
  )
  /** A person may aim and strike only now: their turn, ball at rest. */
  const canAct = $derived(
    step === 'play' && game.phase === 'aim' && !computerTurn && !paused,
  )
  const gates = $derived(hole.gates.map((g) => gateAt(g, game.frame)))
  const reducedMotion = prefersReducedMotion()

  function name(seat: number): string {
    return playerName(seat, setup.kinds)
  }

  const statusText = $derived(
    [
      message,
      over
        ? resultText(game, name)
        : game.phase === 'aim'
          ? turnText(game, name)
          : '',
    ]
      .filter(Boolean)
      .join(' '),
  )

  const readoutText = $derived(
    over
      ? 'Round over'
      : `Hole ${game.hole + 1} · par ${hole.par} · stroke ${game.strokes + 1}` +
          ` · aim ${bearing(aim)}° · power ${percent(aim)}%`,
  )

  const courseLabel = $derived(
    `Course, hole ${game.hole + 1}, ${hole.name}. ` +
      'Arrow keys aim and set power, Space or Enter putts; ' +
      'or drag back from the ball and let go.',
  )

  const aimEnd = $derived.by(() => {
    const length = AIM_LINE_MIN + aim.power * AIM_LINE_SPAN
    return {
      x: game.ball.x + Math.cos(aim.angle) * length,
      y: game.ball.y + Math.sin(aim.angle) * length,
    }
  })

  /** Downhill arrows across a ramp, spaced along its width. */
  function rampArrows(area: {
    x1: number
    y1: number
    x2: number
    y2: number
  }) {
    const y = (area.y1 + area.y2) / 2
    const xs: number[] = []
    for (let x = area.x1 + 6; x < area.x2; x += 10) xs.push(x)
    return xs.map(
      (x) => `${x - 2.5},${y - 2} ${x},${y + 2} ${x + 2.5},${y - 2}`,
    )
  }

  function prefersReducedMotion(): boolean {
    // Not every webview implements matchMedia, and jsdom doesn't.
    return typeof matchMedia === 'function'
      ? matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  }

  // --- Setup ---

  function choosePlayers(count: number) {
    setup = withPlayers(setup, count)
  }

  function setKind(seat: number, kind: SeatKind) {
    draftKinds[seat] = kind
  }

  function confirmSeats() {
    setup = { ...setup, kinds: draftKinds.slice(0, setup.players ?? 1) }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function chooseCourse(choice: CourseChoice) {
    // The draw stands in for the coin toss: made here, shown on the next
    // screen, and made afresh if the player steps back past it.
    setup = {
      ...setup,
      course: choice,
      order: drawOrder(setup.players ?? 1, rng),
    }
  }

  function teeOff() {
    if (!setup.course || !setup.order) return
    startRound(setup.order)
    setup = { ...setup, started: true }
  }

  function startRound(order: readonly number[]) {
    game = newGame({
      players: setup.players ?? 1,
      holes: holesFor(setup.course ?? 'full'),
      order,
    })
    roundRng = seededRng(Math.floor(rng() * 2 ** 32))
    aim = aimAt(game.ball, holeOf(game).cup)
    plan = null
    drag = null
    message = ''
    trail = []
    ripple = null
    paused = false
    scorecardOpen = false
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function playAgain() {
    // Same players, seats, difficulty and course; a fresh draw for hole 1.
    startRound(drawOrder(setup.players ?? 1, rng))
  }

  // --- Aiming and striking ---

  function turn(degrees: number) {
    if (canAct) aim = turnAim(aim, degrees)
  }

  function power(delta: number) {
    if (canAct) aim = changePower(aim, delta)
  }

  function putt() {
    if (!canAct) return
    const next = strike(game, aim.angle, aim.power)
    if (next === game) return
    game = next
    trail = []
    message = `${name(player)} putts (stroke ${next.strokes}).`
  }

  function onKey(event: KeyboardEvent) {
    const fine = event.shiftKey
    const actions: Record<string, () => void> = {
      ArrowLeft: () => turn(-(fine ? AIM_FINE_STEP : AIM_STEP)),
      ArrowRight: () => turn(fine ? AIM_FINE_STEP : AIM_STEP),
      ArrowUp: () => power(fine ? POWER_FINE_STEP : POWER_STEP),
      ArrowDown: () => power(-(fine ? POWER_FINE_STEP : POWER_STEP)),
      ' ': putt,
      Enter: putt,
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  /** A pointer position in course units. */
  function coursePoint(event: PointerEvent): Point {
    const r = course?.getBoundingClientRect()
    const w = r?.width || 1
    const h = r?.height || 1
    return {
      x: ((event.clientX - (r?.left ?? 0)) / w) * COURSE_SIZE,
      y: ((event.clientY - (r?.top ?? 0)) / h) * COURSE_SIZE,
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (!canAct) return
    course?.focus()
    drag = { start: coursePoint(event), before: { ...aim } }
    course?.setPointerCapture?.(event.pointerId)
    event.preventDefault()
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag || !canAct) return
    const next = dragAim(drag.start, coursePoint(event))
    aim = next ?? drag.before
  }

  function onPointerUp(event: PointerEvent, cancelled = false) {
    if (!drag) return
    const { start, before } = drag
    drag = null
    if (!canAct) return
    const next = cancelled ? null : dragAim(start, coursePoint(event))
    if (next === null) {
      aim = before
      message = 'Putt cancelled.'
      return
    }
    aim = next
    putt()
  }

  // --- The clock ---

  /** Turns a frame's events into words, and resets the aim for a new ball. */
  function describe(before: Game, after: Game, events: GameEvent[]) {
    const parts = events
      .map((e) => eventText(before, e, name))
      .filter((t): t is string => t !== null)
    if (parts.length) message = parts.join(' ')
    else if (events.some((e) => e.kind === 'stopped')) message = ''
    if (after.turn !== before.turn || after.hole !== before.hole) {
      aim = aimAt(after.ball, holeOf(after).cup)
    }
  }

  /** Lets the computer plan, and strike once its pause is over. */
  function driveComputer(g: Game): Game {
    if (g.phase !== 'aim' || !isComputerSeat(setup, currentPlayer(g))) return g
    const level = setup.difficulty ?? 'medium'
    if (!plan) {
      const at = g.frame + COMPUTER_DELAY_FRAMES
      plan = { at, work: planShot(g, level, at, roundRng), shot: null }
      // Only Hard's search is big enough to need spreading out.
      if (level !== 'hard') finishPlan(Infinity)
      return g
    }
    if (g.frame < plan.at) return g
    if (!plan.shot) {
      // The thinking overran its moment: plan again from now, so the search
      // matches where the gates really are.
      plan = null
      return g
    }
    const shot = plan.shot
    plan = null
    const next = strike(g, shot.angle, shot.power)
    message = `${name(currentPlayer(g))} putts (stroke ${next.strokes}).`
    trail = []
    return next
  }

  /** Runs up to `slices` slices of the planner; shows the aim once done. */
  function finishPlan(slices: number) {
    if (!plan || plan.shot) return
    for (let i = 0; i < slices; i++) {
      const r = plan.work.next()
      if (r.done) {
        plan.shot = r.value
        aim = { angle: r.value.angle, power: r.value.power }
        return
      }
    }
  }

  function runFrames(frames: number) {
    let g = game
    let path = trail
    for (let i = 0; i < frames && g.phase !== 'over'; i++) {
      g = driveComputer(g)
      const rolling = g.phase === 'rolling'
      const lastBall = g.ball
      const { game: next, events } = stepGame(g)
      if (events.length) {
        describe(g, next, events)
        path = []
        if (!reducedMotion && events.some((e) => e.kind === 'water')) {
          showRipple({ x: lastBall.x, y: lastBall.y })
        }
      } else if (rolling && !reducedMotion) {
        path = [...path, { x: next.ball.x, y: next.ball.y }].slice(
          -TRAIL_LENGTH,
        )
      }
      g = next
    }
    game = g
    trail = path
  }

  let rippleTimer: ReturnType<typeof setTimeout> | undefined
  function showRipple(at: Point) {
    ripple = { at, key: (ripple?.key ?? 0) + 1 }
    clearTimeout(rippleTimer)
    rippleTimer = setTimeout(() => (ripple = null), RIPPLE_MS)
  }

  // The real-time loop. It redraws as often as the screen does, but the
  // rules only ever advance in whole fixed frames.
  $effect(() => {
    if (step !== 'play') return
    let carry = 0
    let last: number | null = null
    let handle = requestAnimationFrame(function loop(now: number) {
      const elapsed = last === null ? 0 : (now - last) / 1000
      last = now
      if (!paused && game.phase !== 'over') {
        if (plan && !plan.shot) finishPlan(1)
        const due = accumulate(carry, elapsed)
        carry = due.carry
        if (due.frames) runFrames(due.frames)
      }
      handle = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(handle)
  })

  // A hidden or unfocused app pauses itself, so a ball is never seen jumping
  // when a background tab catches up.
  $effect(() => {
    const pause = () => {
      if (step === 'play' && !over) paused = true
    }
    const onVisibility = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', pause)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', pause)
    }
  })

  $effect(() => () => clearTimeout(rippleTimer))

  const roundPar = $derived(parOf(game.holes))
</script>

<div class="game">
  {#if step === 'players'}
    <h2>How many players?</h2>
    <div class="choices">
      {#each PLAYER_COUNTS as count (count)}
        <button onclick={() => choosePlayers(count)}>
          {count === 1 ? '1 player' : `${count} players`}
        </button>
      {/each}
    </div>
  {:else if step === 'seats'}
    <h2>Who plays each seat?</h2>
    <div class="seats">
      {#each Array.from({ length: setup.players ?? 0 }, (_, i) => i) as seat (seat)}
        <div class="seat-row" role="group" aria-label={`Player ${seat + 1}`}>
          <span class="seat-name">Player {seat + 1}</span>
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
    <p class="note">One level for every computer seat.</p>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="golf-blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="golf-blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'course'}
    <h2>Choose the course</h2>
    <div class="choices">
      <button
        class="wide"
        aria-label="Full course"
        aria-describedby="golf-course-full"
        onclick={() => chooseCourse('full')}
      >
        <span class="level">Full course</span>
        <span class="blurb" id="golf-course-full">
          All nine holes, par {parOf(holesFor('full'))}.
        </span>
      </button>
      <button
        class="wide"
        aria-label="Quick round"
        aria-describedby="golf-course-quick"
        onclick={() => chooseCourse('quick')}
      >
        <span class="level">Quick round</span>
        <span class="blurb" id="golf-course-quick">
          Holes 1 to 3, par {parOf(holesFor('quick'))}.
        </span>
      </button>
    </div>
  {:else if step === 'order'}
    <h2>Order of play</h2>
    <p class="note">
      Drawn at random for the first hole. After that, the lowest score on each
      hole tees off first.
    </p>
    <ol class="order" aria-label="Order of play for hole 1">
      {#each setup.order ?? [] as seat (seat)}
        <li>{name(seat)}</li>
      {/each}
    </ol>
    <div class="choices">
      <button onclick={teeOff}>Tee off</button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="course-wrap">
      <!-- `application`: the course takes its own keys (arrows aim, Space
           putts), which a screen reader would otherwise swallow. Svelte does
           not count that role as interactive, hence the ignore. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <svg
        bind:this={course}
        class="course"
        viewBox="0 0 {COURSE_SIZE} {COURSE_SIZE}"
        role="application"
        tabindex="0"
        aria-label={courseLabel}
        onkeydown={onKey}
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={(e) => onPointerUp(e)}
        onpointercancel={(e) => onPointerUp(e, true)}
      >
        <defs>
          <!-- Every surface carries a pattern as well as a colour, so none is
               told apart by colour alone. -->
          <pattern
            id="golf-sand"
            width="3"
            height="3"
            patternUnits="userSpaceOnUse"
          >
            <rect class="sand" width="3" height="3" />
            <circle class="sand-dot" cx="1.5" cy="1.5" r="0.4" />
          </pattern>
          <pattern
            id="golf-water"
            width="8"
            height="4"
            patternUnits="userSpaceOnUse"
          >
            <rect class="water" width="8" height="4" />
            <path class="wave" d="M0 2 Q2 0.8 4 2 T8 2" />
          </pattern>
          <pattern
            id="golf-hatch"
            width="2"
            height="2"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect class="gate" width="2" height="2" />
            <line class="hatch" x1="0" y1="0" x2="0" y2="2" />
          </pattern>
        </defs>

        <!-- Keyed by the hole, so each new hole slides in. Decoration only:
             reduced motion turns it into an instant change. -->
        {#key `${game.hole}/${game.order.join()}`}
          <g class="hole-drawing">
            <rect class="outside" width={COURSE_SIZE} height={COURSE_SIZE} />
            {#each hole.floor as poly, i (i)}
              <polygon
                class="turf"
                points={poly.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            {/each}
            {#each hole.ramps as ramp, i (i)}
              <rect
                class="ramp"
                x={ramp.area.x1}
                y={ramp.area.y1}
                width={ramp.area.x2 - ramp.area.x1}
                height={ramp.area.y2 - ramp.area.y1}
              />
              {#each rampArrows(ramp.area) as points (points)}
                <polyline class="ramp-arrow" {points} />
              {/each}
            {/each}
            {#each hole.sand as r, i (i)}
              <rect
                x={r.x1}
                y={r.y1}
                width={r.x2 - r.x1}
                height={r.y2 - r.y1}
                fill="url(#golf-sand)"
              />
            {/each}
            {#each hole.water as r, i (i)}
              <rect
                x={r.x1}
                y={r.y1}
                width={r.x2 - r.x1}
                height={r.y2 - r.y1}
                fill="url(#golf-water)"
              />
            {/each}
            {#each hole.blocks as r, i (i)}
              <rect
                class="block"
                x={r.x1}
                y={r.y1}
                width={r.x2 - r.x1}
                height={r.y2 - r.y1}
              />
            {/each}
            {#each hole.walls as w, i (i)}
              <line class="wall" x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
            {/each}
            {#each gates as g, i (i)}
              <rect
                class="gate-edge"
                x={g.x1}
                y={g.y1}
                width={g.x2 - g.x1}
                height={g.y2 - g.y1}
                fill="url(#golf-hatch)"
              />
            {/each}

            <rect
              class="tee"
              x={hole.tee.x - 2}
              y={hole.tee.y - 2}
              width="4"
              height="4"
            />
            <circle class="cup" cx={hole.cup.x} cy={hole.cup.y} r={CUP_R} />
            <line
              class="pole"
              x1={hole.cup.x}
              y1={hole.cup.y}
              x2={hole.cup.x}
              y2={hole.cup.y - 7}
            />
            <polygon
              class="flag"
              points="{hole.cup.x},{hole.cup.y - 7} {hole.cup.x + 4},{hole.cup
                .y - 5.8} {hole.cup.x},{hole.cup.y - 4.6}"
            />

            {#if trail.length > 1}
              <polyline
                class="trail"
                points={trail.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            {/if}
            {#if ripple}
              {#key ripple.key}
                <circle
                  class="ripple"
                  cx={ripple.at.x}
                  cy={ripple.at.y}
                  r="1"
                />
              {/key}
            {/if}

            {#if game.phase === 'aim' && !over}
              <!-- Direction and strength only: never the path or where it stops. -->
              <line
                class="aim"
                x1={game.ball.x}
                y1={game.ball.y}
                x2={aimEnd.x}
                y2={aimEnd.y}
              />
            {/if}
            {#if !over}
              <circle
                class="ball"
                cx={game.ball.x}
                cy={game.ball.y}
                r={BALL_R}
              />
            {/if}
          </g>
        {/key}
      </svg>

      <div class="card" class:open={scorecardOpen}>
        <table aria-label="Scorecard">
          <thead>
            <tr>
              <th scope="col">
                <span class="long">Hole</span><span class="short">H</span>
              </th>
              {#each game.holes as index, h (index)}
                <th scope="col">
                  <span class="short">H</span>{h + 1}
                </th>
              {/each}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Par</th>
              {#each game.holes as index, h (h)}
                <td>{HOLES[index].par}</td>
              {/each}
              <td>{roundPar}</td>
            </tr>
            {#each Array.from({ length: game.players }, (_, p) => p) as p (p)}
              {@const now = !over && player === p}
              <tr class:now aria-current={now ? 'true' : undefined}>
                <th scope="row">
                  <span aria-hidden="true">{now ? '▶ ' : ''}</span><span
                    class="long">{name(p)}</span
                  ><span class="short" aria-hidden="true">{shortName(p)}</span>
                </th>
                {#each game.scores[p] as score, h (h)}
                  <td>{score ?? ''}</td>
                {/each}
                <td>{totalOf(game, p)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>

    <p class="readout">{readoutText}</p>

    <!-- The aim buttons and the end-of-round row share one grid cell: the
         buttons are no use once the round is over. Both are always rendered
         and only hidden, so the cell keeps its size and the column never
         jumps -- inserting the row at the end of the round would grow the
         centred column and shunt the course upwards. `inert` keeps whichever
         is hidden out of the focus order and the accessibility tree. -->
    <div class="dock">
      <div class="controls" class:hidden={over} inert={over}>
        <button
          aria-label="Aim left"
          disabled={!canAct}
          onclick={() => turn(-AIM_STEP)}
        >
          <span aria-hidden="true">◀</span><span
            class="label"
            aria-hidden="true">Aim</span
          >
        </button>
        <button
          aria-label="Aim right"
          disabled={!canAct}
          onclick={() => turn(AIM_STEP)}
        >
          <span class="label" aria-hidden="true">Aim</span><span
            aria-hidden="true">▶</span
          >
        </button>
        <button
          aria-label="Power down"
          disabled={!canAct}
          onclick={() => power(-POWER_STEP)}
        >
          <span class="label" aria-hidden="true">Power</span><span
            aria-hidden="true">−</span
          >
        </button>
        <button
          aria-label="Power up"
          disabled={!canAct}
          onclick={() => power(POWER_STEP)}
        >
          <span class="label" aria-hidden="true">Power</span><span
            aria-hidden="true">+</span
          >
        </button>
        <button class="putt" disabled={!canAct} onclick={putt}>Putt</button>
      </div>
      <div class="choices row endgame" class:hidden={!over} inert={!over}>
        <button onclick={playAgain}>Play Again</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>

    <div class="clock-row">
      <button
        class="pause"
        aria-pressed={paused}
        disabled={over}
        onclick={() => (paused = !paused)}
      >
        {paused ? 'Resume' : 'Pause'}
      </button>
      <button
        class="card-toggle"
        aria-expanded={scorecardOpen}
        onclick={() => (scorecardOpen = !scorecardOpen)}
      >
        Scorecard
      </button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the other games: pre-game screens on the shell tokens, the
     course on the --game-* set. The palette has no greens or blues, so the
     surfaces are mixed from it -- and every one also carries a pattern, so
     none depends on its colour alone. */
  .game {
    --course-size: min(90vw, 55vh, 420px);
    --turf: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    --outside: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    --rail: var(--game-grid);
    --sand: color-mix(in srgb, var(--game-win-highlight) 40%, var(--game-bg));
    --water: color-mix(in srgb, var(--game-o) 70%, var(--game-bg));
    --ramp: color-mix(in srgb, var(--game-grid) 25%, var(--turf));
    --gate: color-mix(in srgb, var(--game-x) 65%, var(--game-bg));

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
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
  .controls button,
  .clock-row button {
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

  /* No taller than the aim buttons it shares a cell with. */
  .choices.row button {
    width: auto;
    min-width: 160px;
    padding: 6px 12px;
    font-size: 1rem;
  }

  .hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .toggle button:hover,
  .controls button:hover:not(:disabled),
  .clock-row button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .controls button:active:not(:disabled),
  .clock-row button:active:not(:disabled) {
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

  /* --- Who plays each seat --- */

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
    font-size: var(--fs-button);
  }

  .toggle {
    display: flex;
  }

  .toggle button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  /* Pressed is carried by the fill *and* the weight, not by colour alone. */
  .toggle button[aria-pressed='true'],
  .clock-row button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 700;
  }

  .order {
    margin: 0;
    padding-left: 1.5em;
    font-size: var(--fs-button);
  }

  /* --- Play --- */

  /* A fixed three lines: the column is centred, so a status that grew with
     a long message would shunt the course up and down mid-round. */
  .status {
    margin: 0;
    width: var(--course-size);
    height: calc(3 * 1.3em);
    overflow-y: auto;
    font-size: 0.875rem;
    line-height: 1.3;
    text-align: center;
  }

  .course-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .course {
    display: block;
    width: var(--course-size);
    height: var(--course-size);
    aspect-ratio: 1;
    /* Drags aim the ball; they must not scroll or zoom the page. */
    touch-action: none;
    cursor: crosshair;
  }

  .outside {
    fill: var(--outside);
  }

  .hole-drawing {
    animation: slide-in 300ms ease-out;
  }

  @keyframes slide-in {
    from {
      transform: translateX(100px);
    }
  }

  .turf {
    fill: var(--turf);
  }

  .ramp {
    fill: var(--ramp);
  }

  .ramp-arrow {
    fill: none;
    stroke: var(--rail);
    stroke-width: 0.6;
  }

  .sand {
    fill: var(--sand);
  }

  .sand-dot {
    fill: var(--game-text);
  }

  .water {
    fill: var(--water);
  }

  .wave {
    fill: none;
    stroke: var(--game-bg);
    stroke-width: 0.5;
  }

  .gate {
    fill: var(--gate);
  }

  .hatch {
    stroke: var(--game-bg);
    stroke-width: 0.5;
  }

  .gate-edge {
    stroke: var(--rail);
    stroke-width: 0.3;
  }

  .block {
    fill: var(--rail);
  }

  .wall {
    stroke: var(--rail);
    stroke-width: 1.2;
    stroke-linecap: round;
  }

  .tee {
    fill: none;
    stroke: var(--rail);
    stroke-width: 0.4;
  }

  .cup {
    fill: var(--game-grid);
    stroke: var(--game-bg);
    stroke-width: 0.3;
  }

  .pole {
    stroke: var(--game-text);
    stroke-width: 0.4;
  }

  .flag {
    fill: var(--game-x);
  }

  .trail {
    fill: none;
    /* Mixed into the turf rather than faded, so it reads alike in both
       palettes. */
    stroke: color-mix(in srgb, var(--game-text) 30%, var(--turf));
    stroke-width: 0.8;
    stroke-linecap: round;
  }

  .ripple {
    fill: none;
    stroke: var(--game-bg);
    stroke-width: 0.5;
    animation: ripple 600ms ease-out forwards;
  }

  @keyframes ripple {
    to {
      r: 8;
      stroke-opacity: 0;
    }
  }

  .aim {
    stroke: var(--game-win-highlight);
    stroke-width: 0.7;
    stroke-dasharray: 1.5 1;
    stroke-linecap: round;
  }

  .ball {
    fill: var(--game-bg);
    stroke: var(--game-text);
    stroke-width: 0.5;
  }

  .readout {
    margin: 0;
    font-size: 14px;
    color: var(--text-muted);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  /* An explicit column, not auto: the end-of-round row sizes itself as a
     percentage of it. */
  .dock {
    display: grid;
    grid-template-columns: min(90vw, 420px);
    grid-template-rows: auto;
    justify-items: center;
    align-items: center;
  }

  .dock > * {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
  }

  .controls,
  .clock-row {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .controls button,
  .clock-row button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 10px;
    font-size: 1rem;
  }

  .controls button:disabled,
  .clock-row button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .putt {
    font-weight: 700;
  }

  /* --- Scorecard --- */

  .card {
    max-width: 100%;
  }

  table {
    border-collapse: collapse;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 2px 5px;
    border: 1px solid color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
    text-align: center;
  }

  tbody th {
    text-align: left;
    white-space: nowrap;
  }

  tr.now {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    font-weight: 700;
  }

  .short {
    display: none;
  }

  .card-toggle {
    display: none !important;
  }

  /* Narrow windows: short labels ("H1", "P1") rather than a sideways scroll. */
  @media (max-width: 440px) {
    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }

  /* Short windows: the scorecard folds behind its button and shows over the
     course while open, and the aim buttons shrink to their icons -- the
     aria-labels keep their names. The default 600x900 window shows
     everything at once; below about 860px tall, a four-player card under a
     full-size course no longer fits without scrolling. */
  @media (max-height: 859px) {
    .card-toggle {
      display: inline-flex !important;
    }

    .card {
      position: absolute;
      inset: 0;
      display: none;
      overflow: auto;
      padding: 8px;
      background: var(--game-bg);
      border: 1px solid var(--game-grid);
    }

    .card.open {
      display: block;
    }

    .controls .label {
      display: none;
    }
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

  /* Reduced motion keeps the rolling and the gates -- they are the game --
     and drops only decoration: the trail and the ripple are never drawn (see
     the script), a new hole appears without sliding in, and the buttons stop
     fading. */
  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toggle button,
    .controls button,
    .clock-row button {
      transition: none;
    }

    .ripple,
    .trail {
      display: none;
    }

    .hole-drawing {
      animation: none;
    }
  }
</style>
