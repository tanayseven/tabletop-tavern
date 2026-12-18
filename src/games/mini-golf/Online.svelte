<!--
  Mini Golf's online screen. Everything it shows comes from the host's view:
  each new stroke is replayed here with the game's own physics, then the
  host's result (scores, whose turn) is shown. A putt is a request the host
  may refuse.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import type { OnlineProps } from '../../lib/net/protocol'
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
  import { COURSE_SIZE, HOLES, type Point } from './course'
  import CourseView from './CourseView.svelte'
  import { currentPlayer, holeOf, type Game } from './game'
  import {
    isOver,
    MAX_WAIT,
    replayStart,
    type OnlineState,
    type ReplayFrame,
    type ShotRecord,
  } from './net'
  import { gateAt, rollFrame } from './physics'
  import Scorecard from './Scorecard.svelte'
  import { eventText, resultText } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const TRAIL_LENGTH = 24
  const RIPPLE_MS = 600
  const AIM_LINE_MIN = 4
  const AIM_LINE_SPAN = 22
  /** A putt the host hasn't answered in this long is taken as refused. */
  const SENT_TIMEOUT_MS = 3000

  /** The last stroke already replayed (or already history when we joined). */
  let lastSeen = untrack(() => view.seq)
  /** Strokes waiting to be replayed, oldest first. */
  let queue: ShotRecord[] = []
  /** The stroke being replayed. */
  let replay = $state.raw<{ shot: ShotRecord; at: ReplayFrame } | null>(null)
  /**
   * The game as last shown at rest. While strokes are being replayed it
   * stays as it was before them, so the scorecard doesn't tell the ending.
   */
  let settled = $state.raw<Game>(untrack(() => view.game))
  /** Frames since the ball came to rest on this screen; moves the gates. */
  let idle = $state(0)
  let message = $state('')
  let trail = $state.raw<Point[]>([])
  let ripple = $state<{ at: Point; key: number } | null>(null)
  let aim = $state<Aim>(
    untrack(() => aimAt(view.game.ball, holeOf(view.game).cup)),
  )
  /** A putt has been sent and not yet answered. */
  let sent = $state(false)
  let course = $state<SVGSVGElement | null>(null)
  let drag: { start: Point; before: Aim } | null = null

  const reducedMotion =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches

  const nameOf = (player: number) => players[player]?.name ?? 'Player'
  const cardName = (player: number) =>
    player === you ? `${nameOf(player)} (you)` : nameOf(player)

  const over = $derived(settled.phase === 'over' && !replay)
  const player = $derived(currentPlayer(settled))
  const hole = $derived(replay ? HOLES[replay.shot.holeId] : holeOf(settled))
  const frame = $derived(replay ? replay.at.frame : settled.frame + idle)
  const gates = $derived(hole.gates.map((g) => gateAt(g, frame)))
  const myTurn = $derived(you !== null && player === you)
  const canAct = $derived(
    myTurn && !replay && !sent && settled.phase === 'aim' && !over,
  )

  const aimEnd = $derived.by(() => {
    const length = AIM_LINE_MIN + aim.power * AIM_LINE_SPAN
    return {
      x: settled.ball.x + Math.cos(aim.angle) * length,
      y: settled.ball.y + Math.sin(aim.angle) * length,
    }
  })

  const turnLine = $derived.by(() => {
    if (replay) {
      const { shot } = replay
      return `${nameOf(shot.player)} putts (stroke ${shot.stroke}).`
    }
    if (over) return resultText(settled, nameOf)
    const h = holeOf(settled)
    const who = myTurn ? 'Your turn' : `${nameOf(player)}'s turn`
    return (
      `${who}: hole ${settled.hole + 1} of ${settled.holes.length}, ` +
      `${h.name} (par ${h.par}), stroke ${settled.strokes + 1}.`
    )
  })

  const statusText = $derived(
    [replay ? '' : message, turnLine].filter(Boolean).join(' '),
  )

  const readoutText = $derived(
    over
      ? 'Round over'
      : `Hole ${settled.hole + 1} · par ${hole.par} · stroke ${settled.strokes + 1}` +
          (canAct ? ` · aim ${bearing(aim)}° · power ${percent(aim)}%` : ''),
  )

  const courseLabel = $derived(
    `Course, hole ${settled.hole + 1}, ${hole.name}. ` +
      (canAct
        ? 'Arrow keys aim and set power, Space or Enter putts; ' +
          'or drag back from the ball and let go.'
        : 'Waiting for your turn.'),
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[player] && !players[player].connected
      ? players[player]
      : null,
  )

  // New strokes from the host go on the queue; anything else that changed
  // (a new round) is shown straight away if nothing is being replayed.
  $effect(() => {
    const fresh = view.shots.filter((s) => s.seq > lastSeen)
    const game = view.game
    untrack(() => {
      sent = false
      if (fresh.length) {
        queue.push(...fresh)
        lastSeen = fresh[fresh.length - 1].seq
        if (!replay) next()
      } else if (!replay && queue.length === 0 && game !== settled) {
        show(game)
      }
    })
  })

  /** Starts the next queued stroke, or shows the host's game once done. */
  function next() {
    const shot = queue.shift()
    if (!shot) {
      replay = null
      show(view.game)
      return
    }
    trail = []
    replay = { shot, at: replayStart(shot) }
  }

  function show(game: Game) {
    const newBall =
      game.hole !== settled.hole ||
      game.turn !== settled.turn ||
      game.order.join() !== settled.order.join() ||
      game.phase !== settled.phase
    settled = game
    idle = 0
    if (newBall) aim = aimAt(game.ball, holeOf(game).cup)
  }

  function finishReplay() {
    if (!replay) return
    const { shot, at } = replay
    const parts = shot.events
      .map((e) => eventText(view.game, e, nameOf))
      .filter((t): t is string => t !== null)
    message = parts.join(' ')
    if (!reducedMotion && at.outcome === 'water') {
      ripple = {
        at: { x: at.ball.x, y: at.ball.y },
        key: (ripple?.key ?? 0) + 1,
      }
      setTimeout(() => (ripple = null), RIPPLE_MS)
    }
    trail = []
    next()
  }

  function runFrames(frames: number) {
    if (!replay) {
      idle = Math.min(idle + frames, MAX_WAIT)
      return
    }
    let { at } = replay
    const h = HOLES[replay.shot.holeId]
    let path = trail
    for (let i = 0; i < frames && !at.outcome; i++) {
      const r = rollFrame(h, at.ball, at.frame)
      at = { ball: r.ball, frame: at.frame + 1, outcome: r.outcome }
      if (!reducedMotion) {
        path = [...path, { x: r.ball.x, y: r.ball.y }].slice(-TRAIL_LENGTH)
      }
    }
    trail = path
    replay = { ...replay, at }
    if (at.outcome) finishReplay()
  }

  $effect(() => {
    let carry = 0
    let last: number | null = null
    let handle = requestAnimationFrame(function loop(now: number) {
      const elapsed = last === null ? 0 : (now - last) / 1000
      last = now
      const due = accumulate(carry, elapsed)
      carry = due.carry
      if (due.frames) runFrames(due.frames)
      handle = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(handle)
  })

  // --- Aiming and putting ---

  function turn(degrees: number) {
    if (canAct) aim = turnAim(aim, degrees)
  }

  function power(delta: number) {
    if (canAct) aim = changePower(aim, delta)
  }

  let sentTimer: ReturnType<typeof setTimeout> | undefined
  function putt() {
    if (!canAct) return
    sent = true
    act({ type: 'shot', angle: aim.angle, power: aim.power, wait: idle })
    clearTimeout(sentTimer)
    sentTimer = setTimeout(() => (sent = false), SENT_TIMEOUT_MS)
  }

  $effect(() => () => clearTimeout(sentTimer))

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
    aim = dragAim(drag.start, coursePoint(event)) ?? drag.before
  }

  function onPointerUp(event: PointerEvent, cancelled = false) {
    if (!drag) return
    const { start, before } = drag
    drag = null
    if (!canAct) return
    const dragged = cancelled ? null : dragAim(start, coursePoint(event))
    if (dragged === null) {
      aim = before
      message = 'Putt cancelled.'
      return
    }
    aim = dragged
    putt()
  }

  const ended = $derived(isOver(view) && !replay)
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <div class="course-wrap">
    <CourseView
      bind:svg={course}
      {hole}
      {gates}
      ball={replay ? replay.at.ball : over ? null : settled.ball}
      aim={canAct
        ? {
            x1: settled.ball.x,
            y1: settled.ball.y,
            x2: aimEnd.x,
            y2: aimEnd.y,
          }
        : null}
      {trail}
      {ripple}
      drawKey={replay
        ? `${replay.shot.holeId}`
        : `${settled.holes[settled.hole]}`}
      label={courseLabel}
      onkeydown={onKey}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={(e) => onPointerUp(e)}
      onpointercancel={(e) => onPointerUp(e, true)}
    />

    <Scorecard game={settled} {player} {over} name={cardName} />
  </div>

  <p class="readout">{readoutText}</p>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- The aim buttons and the end-of-round row share one cell, both always
       rendered, so the column never jumps (see CLAUDE.md's layout traps). -->
  <div class="dock">
    <div class="controls" class:hidden={ended} inert={ended}>
      <button
        aria-label="Aim left"
        disabled={!canAct}
        onclick={() => turn(-AIM_STEP)}
      >
        <span aria-hidden="true">◀</span><span class="label" aria-hidden="true"
          >Aim</span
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
    <div
      class="endgame"
      class:hidden={!ended || you === null}
      inert={!ended || you === null}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  </div>
</div>

<style>
  .game {
    --course-size: min(90vw, 50vh, 420px);

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  /* A fixed three lines, so a long message never moves the course. */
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
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    overflow-x: auto;
  }

  .readout,
  .hint {
    margin: 0;
    font-size: 14px;
    color: var(--text-muted);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .hidden {
    visibility: hidden;
  }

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
  .endgame {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .controls button,
  .endgame button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 10px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .endgame button {
    min-width: 160px;
    justify-content: center;
  }

  .controls button:hover:not(:disabled),
  .endgame button:hover {
    background: var(--btn-hover);
  }

  .controls button:active:not(:disabled),
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .controls button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .putt {
    font-weight: 700;
  }

  @media (max-height: 859px) {
    .controls .label {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .controls button,
    .endgame button {
      transition: none;
    }
  }
</style>
