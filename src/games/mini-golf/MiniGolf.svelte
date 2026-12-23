<script lang="ts">
  import PlayersIcon from '../shared/PlayersIcon.svelte'
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { DIFFICULTIES, planShot, type Shot } from './ai'
  import { seededRng } from '../shared/random'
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
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesFrom, holeText } from './history'
  import type { Stat } from '../shared/hud/stat'
  import CourseView from './CourseView.svelte'
  import Scorecard from './Scorecard.svelte'
  import {
    COURSE_SIZE,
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
    type Game,
    type GameEvent,
  } from './game'
  import { gateAt } from './physics'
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
  import { eventText, playerName, resultText, turnText } from './text'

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
  const history = createHistory()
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

  // The stroke about to be played; once the round is over there is none.
  const stats = $derived<Stat[]>([
    { label: 'Hole', value: `${game.hole + 1}/${game.holes.length}` },
    {
      label: 'Stroke',
      value: over ? '–' : game.strokes + 1,
      detail: `par ${hole.par}`,
    },
    { label: 'Aim', value: `${bearing(aim)}°` },
    { label: 'Power', value: `${percent(aim)}%` },
  ])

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
    history.start()
    history.add('note', holeText(game))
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

  /** Words and logs a frame's events, and resets the aim for a new ball. */
  function describe(before: Game, after: Game, events: GameEvent[]) {
    const parts = events
      .map((e) => eventText(before, e, name))
      .filter((t): t is string => t !== null)
    if (parts.length) message = parts.join(' ')
    else if (events.some((e) => e.kind === 'stopped')) message = ''
    for (const { player, kind, text } of changesFrom(
      before,
      after,
      events,
      name,
    )) {
      // Playing alone there is only one voice, so it needs no name.
      const speaker =
        player === null || after.players === 1
          ? undefined
          : ({
              name: name(player),
              side: player === 0 ? 'left' : 'right',
            } as const)
      history.add(kind, text, speaker)
    }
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
</script>

<div class="game">
  {#if step === 'players'}
    <h2>How many players?</h2>
    <div class="choices">
      {#each PLAYER_COUNTS as count (count)}
        <button onclick={() => choosePlayers(count)}>
          <PlayersIcon people={count} />{count === 1
            ? '1 player'
            : `${count} players`}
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
                <PlayersIcon
                  people={kind === 'person' ? 1 : 0}
                  computers={kind === 'computer' ? 1 : 0}
                />{kind === 'person' ? 'Person' : 'Computer'}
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
    <HudLayout {stats} {history} shortBoard>
      {#snippet above()}
        <p class="status" aria-live="polite">{statusText}</p>
      {/snippet}

      {#snippet surface()}
        <div class="course-wrap">
          <CourseView
            bind:svg={course}
            {hole}
            {gates}
            ball={over ? null : game.ball}
            aim={game.phase === 'aim' && !over
              ? { x1: game.ball.x, y1: game.ball.y, x2: aimEnd.x, y2: aimEnd.y }
              : null}
            {trail}
            {ripple}
            drawKey={`${game.hole}/${game.order.join()}`}
            label={courseLabel}
            onkeydown={onKey}
            onpointerdown={onPointerDown}
            onpointermove={onPointerMove}
            onpointerup={(e) => onPointerUp(e)}
            onpointercancel={(e) => onPointerUp(e, true)}
          />

          <div class="card" class:open={scorecardOpen}>
            <Scorecard {game} {player} {over} {name} />
          </div>
        </div>
      {/snippet}

      {#snippet below()}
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
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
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
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the other games: pre-game screens on the shell tokens, the
     course on the --game-* set (its surfaces are drawn by CourseView). */
  .game {
    --course-size: min(90vw, 55vh, 420px);
    --hud-gap: 6px;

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

  .card-toggle {
    display: none !important;
  }

  /* Narrow windows: short labels ("H1", "P1") rather than a sideways scroll. */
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

  /* At the smallest windows the rows close up, to make room for the tiles. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 3px;
    }

    .status {
      height: calc(3 * 1.2em);
      font-size: 0.8125rem;
      line-height: 1.2;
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
     the script and CourseView), a new hole appears without sliding in, and
     the buttons stop fading. */
  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toggle button,
    .controls button,
    .clock-row button {
      transition: none;
    }
  }
</style>
