<script lang="ts" module>
  import type { AimStyle as Aim } from './setup'

  /**
   * The aiming style is remembered for the rest of the session, across Back
   * to Menu, so it lives at module level rather than in one mounted game.
   */
  let rememberedAim: Aim | null = null
</script>

<script lang="ts">
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import { computerLine, DIFFICULTIES, type Difficulty } from './ai'
  import { FRAMES, MAX_BOWLERS, scoreSheet, totalOf } from './game'
  import {
    ALL_PINS,
    BALL_R,
    boardX,
    DOWN_R,
    DT,
    GUTTER,
    HEAD_Y,
    LANE_HALF,
    PIN_R,
    PIN_SPOTS,
    PIT_Y,
    BOARD,
    standingAfter,
    type Pin,
  } from './lane'
  import {
    back,
    DEFAULT_KINDS,
    DEFAULT_LEVEL,
    defaultAim,
    EMPTY_SETUP,
    seatName,
    stepFor,
    type AimStyle,
    type BowlingSetup,
    type SeatKind,
  } from './setup'
  import {
    frameLabel,
    readout,
    releasedText,
    standingText,
    statusText,
  } from './text'
  import {
    AIM_STEP,
    aimBy,
    canControl,
    moveBall,
    newLane,
    planned,
    pressRoll,
    tick,
    type Lane,
  } from './turn'

  /**
   * The release wobble and the computer's misses. Injectable so the component
   * test can roll fixed lines; the app itself never passes one.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** Let the new rack paint before the computer works out its line. */
  const THINK_DELAY_MS = 30
  /** Slow motion runs the simulation at a quarter of the speed. */
  const SLOW_FACTOR = 0.25
  /** A long stall (a background tab) never replays more than this at once. */
  const MAX_FRAME_S = 0.25
  const MAX_TICKS_PER_FRAME = 60

  // Not every webview implements matchMedia, and jsdom doesn't.
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let setup = $state<BowlingSetup>({ ...EMPTY_SETUP })
  /** The bowlers screen's choices, committed only on Continue. */
  let draftCount = $state(1)
  let draftKinds = $state<SeatKind[]>([...DEFAULT_KINDS])
  let draftLevels = $state<Difficulty[]>(
    Array<Difficulty>(MAX_BOWLERS).fill(DEFAULT_LEVEL),
  )

  // Raw, not deeply reactive: every rule returns a fresh lane rather than
  // mutating one, so reassignment is the only change there is to track.
  let lane = $state.raw<Lane>(newLane(['Bowler 1'], [false]))
  let paused = $state(false)
  let slow = $state(false)

  const step = $derived(stepFor(setup))
  const aim = $derived<AimStyle>(setup.aim ?? 'step')
  const kinds = $derived(setup.kinds ?? [])
  const names = $derived(kinds.map((k, i) => seatName(k, i)))
  const game = $derived(lane.game)
  const over = $derived(lane.phase === 'over')
  const control = $derived(canControl(lane) && !paused)

  const status = $derived(statusText(lane, aim))
  const shownStanding = $derived(
    lane.roll ? standingAfter(lane.roll) : over ? [] : game.standing,
  )
  const readoutText = $derived(
    lane.phase === 'rolling' || lane.phase === 'result'
      ? releasedText(lane.board)
      : readout(lane.board, lane.angle),
  )
  const sheets = $derived(game.bowlers.map((b) => scoreSheet(b)))

  // --- Setup screens ---

  function chooseCount(n: number) {
    draftCount = n
  }

  function chooseKind(seat: number, kind: SeatKind) {
    draftKinds[seat] = kind
  }

  function confirmBowlers() {
    setup = { ...setup, kinds: draftKinds.slice(0, draftCount) }
  }

  function chooseLevel(seat: number, level: Difficulty) {
    draftLevels[seat] = level
  }

  function confirmLevels() {
    setup = { ...setup, levels: draftLevels.slice(0, kinds.length) }
  }

  function chooseAim(style: AimStyle) {
    rememberedAim = style
    setup = { ...setup, aim: style }
    start()
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function start() {
    lane = newLane(
      names,
      kinds.map((k) => k === 'computer'),
    )
    paused = false
  }

  const suggestedAim = $derived(rememberedAim ?? defaultAim(reducedMotion))

  // --- Play ---

  function move(stepBy: number) {
    if (!control) return
    lane = moveBall(lane, stepBy)
  }

  function aimStep(stepBy: number) {
    if (!control) return
    lane = aimBy(lane, stepBy, aim)
  }

  function roll() {
    if (!control) return
    lane = pressRoll(lane, aim, rng)
  }

  function onKey(e: KeyboardEvent) {
    if (step !== 'play' || paused) return
    const target = e.target as HTMLElement | null
    const tag = target?.tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
    const k = e.key
    if (k === 'ArrowLeft') move(-1)
    else if (k === 'ArrowRight') move(1)
    else if (k === 'z' || k === 'Z') aimStep(-AIM_STEP)
    else if (k === 'x' || k === 'X') aimStep(AIM_STEP)
    else if ((k === ' ' || k === 'Enter') && tag !== 'BUTTON') roll()
    else return
    e.preventDefault()
  }

  /** Something is moving: a roll is never decided while nobody is watching. */
  function pauseIfMoving() {
    if (step !== 'play') return
    const p = lane.phase
    if (p === 'aiming' || p === 'computer' || p === 'rolling' || p === 'result')
      paused = true
  }

  function onVisibility() {
    if (document.hidden) pauseIfMoving()
  }

  function playAgain() {
    // Same bowlers, levels and aiming style; only the sheet is fresh.
    start()
  }

  // The fixed-tick loop. Ticks are always 1/120 s of game time, however often
  // the screen refreshes, so a slow device shows fewer frames but never a
  // different result.
  $effect(() => {
    if (step !== 'play') return

    let handle = 0
    let last: number | null = null
    let acc = 0
    const schedule = (fn: (now: number) => void) =>
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(fn)
        : (setTimeout(() => fn(performance.now()), 16) as unknown as number)
    const cancel = (h: number) =>
      typeof cancelAnimationFrame === 'function'
        ? cancelAnimationFrame(h)
        : clearTimeout(h)

    const frame = (now: number) => {
      if (paused) acc = 0
      else if (last !== null) {
        acc +=
          Math.min(MAX_FRAME_S, (now - last) / 1000) * (slow ? SLOW_FACTOR : 1)
        let next = lane
        for (let n = 0; acc >= DT && n < MAX_TICKS_PER_FRAME; n++) {
          next = tick(next, rng)
          acc -= DT
        }
        if (next !== lane) lane = next
      }
      last = now
      handle = schedule(frame)
    }
    handle = schedule(frame)
    return () => cancel(handle)
  })

  // Drive a computer bowler's line, once the new rack has been drawn.
  $effect(() => {
    if (step !== 'play' || lane.phase !== 'thinking') return
    const snapshot = lane
    const level = setup.levels?.[snapshot.game.current] ?? DEFAULT_LEVEL
    const timer = setTimeout(() => {
      if (lane !== snapshot) return
      lane = planned(snapshot, computerLine(level, snapshot.game.standing, rng))
    }, THINK_DELAY_MS)
    return () => clearTimeout(timer)
  })

  // --- Drawing ---
  // The lane is an SVG in lane units: crisp at any pixel density, and drawn
  // only from the game palette. 155 units square, foul line near the bottom.

  const VIEW = 155
  const X = (x: number) => VIEW / 2 + x
  const Y = (y: number) => VIEW - 10 - y
  const ARROWS = [-3, -2, -1, 0, 1, 2, 3]

  /** A fallen pin lies along the way it is sliding. */
  function lieAngle(p: Pin): number {
    if (p.vx === 0 && p.vy === 0) return 90
    return (Math.atan2(-p.vy, p.vx) * 180) / Math.PI
  }

  const pins = $derived(
    lane.roll
      ? lane.roll.pins
      : PIN_SPOTS.map((s) => ({
          id: s.id,
          x: s.x,
          y: s.y,
          vx: 0,
          vy: 0,
          state: (game.standing.includes(s.id)
            ? 'standing'
            : 'gone') as Pin['state'],
          byBall: false,
        })),
  )

  const ball = $derived(
    lane.roll ? lane.roll.ball : { x: boardX(lane.board), y: 0, gone: false },
  )

  const showAim = $derived(
    !lane.roll &&
      (lane.phase === 'position' ||
        lane.phase === 'aiming' ||
        lane.phase === 'computer'),
  )
  const aimEnd = $derived({
    x: boardX(lane.board) + Math.tan((lane.angle * Math.PI) / 180) * HEAD_Y,
    y: HEAD_Y,
  })

  // The pin indicator, in the margin to the right of the lane.
  const IND_R = 4.3
  const IND_GAP = IND_R * 2.5
  const IND_X = (X(LANE_HALF + GUTTER) + VIEW) / 2
  const IND_Y = VIEW * 0.14
  const indicator = PIN_SPOTS.map((s) => ({
    id: s.id,
    x: IND_X + (s.x / 12) * IND_GAP,
    y: IND_Y + (3 - s.row) * IND_GAP * 0.87,
  }))

  const many = $derived(game.bowlers.length >= 3)
</script>

<svelte:window onkeydown={onKey} onblur={pauseIfMoving} />
<svelte:document onvisibilitychange={onVisibility} />

<div class="game">
  {#if step === 'bowlers'}
    <h2>Who's bowling?</h2>
    <div class="choices">
      <div class="seg" role="group" aria-label="Number of bowlers">
        {#each [1, 2, 3, 4] as n (n)}
          <button
            aria-pressed={draftCount === n}
            aria-label={`${n} ${n === 1 ? 'bowler' : 'bowlers'}`}
            onclick={() => chooseCount(n)}>{n}</button
          >
        {/each}
      </div>
      {#each draftKinds.slice(0, draftCount) as kind, seat (seat)}
        <div class="seat" role="group" aria-label={`Seat ${seat + 1}`}>
          <span class="seat-name">Seat {seat + 1}</span>
          <div class="seg">
            <button
              aria-pressed={kind === 'person'}
              onclick={() => chooseKind(seat, 'person')}>Person</button
            >
            <button
              aria-pressed={kind === 'computer'}
              onclick={() => chooseKind(seat, 'computer')}>Computer</button
            >
          </div>
        </div>
      {/each}
      <button class="go" onclick={confirmBowlers}>Continue</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each kinds as kind, seat (seat)}
        {#if kind === 'computer'}
          <div class="seat level" role="group" aria-label={names[seat]}>
            <span class="seat-name">{names[seat]}</span>
            <div class="seg four">
              {#each DIFFICULTIES as level (level.id)}
                <button
                  aria-pressed={draftLevels[seat] === level.id}
                  onclick={() => chooseLevel(seat, level.id)}
                  >{level.label}</button
                >
              {/each}
            </div>
            <span class="blurb">
              {DIFFICULTIES.find((d) => d.id === draftLevels[seat])?.blurb}
            </span>
          </div>
        {/if}
      {/each}
      <button class="go" onclick={confirmLevels}>Continue</button>
    </div>
  {:else if step === 'aim'}
    <h2>Choose an aiming style</h2>
    <div class="choices">
      <button
        class="wide"
        class:suggested={suggestedAim === 'sweep'}
        aria-label="Sweeping"
        onclick={() => chooseAim('sweep')}
      >
        <span class="level">Sweeping</span>
        <span class="blurb"
          >Roll sets the aim swinging; press again to let go.</span
        >
      </button>
      <button
        class="wide"
        class:suggested={suggestedAim === 'step'}
        aria-label="Step by step"
        onclick={() => chooseAim('step')}
      >
        <span class="level">Step by step</span>
        <span class="blurb"
          >Set the aim half a degree at a time, then Roll.</span
        >
      </button>
    </div>
  {:else}
    <div class="topline">
      <p class="status" aria-live="polite">{status}</p>
      <button
        class="pause"
        aria-pressed={paused}
        disabled={over}
        onclick={() => (paused = !paused)}>{paused ? 'Resume' : 'Pause'}</button
      >
    </div>

    <div class="sheet" class:many role="group" aria-label="Score sheet">
      <div class="sheet-row head" aria-hidden="true">
        <span></span>
        {#each Array.from({ length: FRAMES }, (_, i) => i + 1) as f (f)}
          <span>{f}</span>
        {/each}
        <span>Total</span>
      </div>
      {#each game.bowlers as bowler, seat (seat)}
        {@const isCurrent = !over && seat === game.current}
        <div
          class="sheet-row"
          class:current={isCurrent}
          class:other={!isCurrent}
          role="group"
          aria-label={bowler.name}
        >
          <span class="who">{isCurrent ? '▶ ' : ''}{bowler.name}</span>
          {#each sheets[seat] as frame, f (f)}
            <span class="frame" role="group" aria-label={frameLabel(f, frame)}>
              <span class="marks" aria-hidden="true">
                {#each frame.marks as mark, m (m)}
                  <span class:split={mark.split}>{mark.text}</span>
                {/each}
              </span>
              <span class="frame-total" aria-hidden="true"
                >{frame.total ?? ''}</span
              >
            </span>
          {/each}
          <span class="grand">{totalOf(bowler)}</span>
        </div>
      {/each}
      <!-- Shown instead of the other rows only when the window is too short
           for three or four full ones. -->
      <p class="others" aria-hidden="true">
        {game.bowlers
          .flatMap((b, i) =>
            !over && i === game.current ? [] : [`${b.name} ${totalOf(b)}`],
          )
          .join(' · ')}
      </p>
    </div>

    <div class="lane-box">
      <svg
        class="lane"
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        role="img"
        aria-label="Bowling lane"
      >
        <rect class="surface" x="0" y="0" width={VIEW} height={VIEW} />
        <rect
          class="gutter"
          x={X(-LANE_HALF - GUTTER)}
          y="0"
          width={2 * (LANE_HALF + GUTTER)}
          height={VIEW}
        />
        <rect
          class="deck"
          x={X(-LANE_HALF)}
          y={Y(PIT_Y)}
          width={2 * LANE_HALF}
          height={PIT_Y + 10}
        />
        <line
          class="foul"
          x1={X(-LANE_HALF)}
          y1={Y(0)}
          x2={X(LANE_HALF)}
          y2={Y(0)}
        />
        {#each ARROWS as k (k)}
          {@const ax = X(k * 5 * BOARD)}
          {@const ay = Y(36 - Math.abs(k) * 3)}
          <path
            class="arrow"
            d={`M${ax} ${ay - 3} L${ax - 1.5} ${ay + 1.5} L${ax + 1.5} ${ay + 1.5} Z`}
          />
        {/each}

        {#each pins as p (p.id)}
          {#if p.state === 'standing'}
            <circle class="pin" cx={X(p.x)} cy={Y(p.y)} r={PIN_R} />
            <circle class="stripe" cx={X(p.x)} cy={Y(p.y)} r={PIN_R * 0.55} />
          {:else if p.state === 'down'}
            <ellipse
              class="pin-down"
              cx={X(p.x)}
              cy={Y(p.y)}
              rx={DOWN_R * 1.6}
              ry={PIN_R * 0.8}
              transform={`rotate(${lieAngle(p)} ${X(p.x)} ${Y(p.y)})`}
            />
          {/if}
        {/each}

        {#if showAim}
          <line
            class="aim"
            x1={X(boardX(lane.board))}
            y1={Y(0)}
            x2={X(aimEnd.x)}
            y2={Y(aimEnd.y)}
          />
        {/if}
        {#if !ball.gone && !over}
          <circle class="ball" cx={X(ball.x)} cy={Y(ball.y)} r={BALL_R} />
        {/if}

        <g class="indicator" aria-hidden="true">
          {#each indicator as s (s.id)}
            {#if shownStanding.includes(s.id)}
              <circle class="ind-up" cx={s.x} cy={s.y} r={IND_R} />
              <text class="ind-num" x={s.x} y={s.y}>{s.id}</text>
            {:else}
              <circle class="ind-down" cx={s.x} cy={s.y} r={IND_R} />
            {/if}
          {/each}
        </g>
      </svg>

      {#if paused}
        <!-- Over the lane, never beside it, so pausing moves nothing. -->
        <div class="pause-screen" role="dialog" aria-label="Paused">
          <p>Paused</p>
          <button onclick={() => (paused = false)}>Resume</button>
          <button aria-pressed={slow} onclick={() => (slow = !slow)}
            >Slow motion: {slow ? 'on' : 'off'}</button
          >
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/if}
    </div>

    <p class="caption">
      {standingText(ALL_PINS.filter((id) => shownStanding.includes(id)))}
    </p>
    <p class="caption">{readoutText}</p>

    <div class="controls">
      <button
        aria-label="Move left"
        disabled={!control || lane.phase !== 'position'}
        onclick={() => move(-1)}>◀ Move</button
      >
      <button
        aria-label="Aim left"
        disabled={!control || lane.phase !== 'position' || aim !== 'step'}
        onclick={() => aimStep(-AIM_STEP)}>Aim ◀</button
      >
      <button class="roll" disabled={!control} onclick={roll}
        >{lane.phase === 'aiming' ? 'Release' : 'Roll'}</button
      >
      <button
        aria-label="Aim right"
        disabled={!control || lane.phase !== 'position' || aim !== 'step'}
        onclick={() => aimStep(AIM_STEP)}>Aim ▶</button
      >
      <button
        aria-label="Move right"
        disabled={!control || lane.phase !== 'position'}
        onclick={() => move(1)}>Move ▶</button
      >
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree. -->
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
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  button:disabled {
    cursor: default;
    color: var(--text-muted);
    border-style: dashed;
  }

  button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 600;
  }

  .choices > button,
  .go {
    width: 100%;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .seg {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    grid-template-rows: minmax(44px, auto);
    gap: 6px;
    width: 100%;
  }

  .seg > button {
    min-width: 0;
    min-height: 0;
  }

  .seat {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
  }

  .seat-name {
    font-weight: 600;
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .wide.suggested {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .topline {
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(100%, 480px);
  }

  .status {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    /* Two lines reserved, so a long result never pushes the lane down. */
    min-height: 2.6em;
    display: flex;
    align-items: center;
  }

  .pause {
    flex: none;
    font-size: 0.875rem;
  }

  /* --- Score sheet --- */

  .sheet {
    width: min(100%, 480px);
    font-size: 0.75rem;
  }

  .sheet-row {
    display: grid;
    /* Both axes explicit, so a box with marks in it is no taller than one
       without. The tenth is half as wide again, for its three marks. */
    grid-template-columns:
      minmax(0, 5.5em) repeat(9, minmax(0, 1fr)) minmax(0, 1.5fr)
      minmax(0, 2.6em);
    grid-template-rows: 2.6em;
    border-bottom: 1px solid var(--border);
  }

  .sheet-row > * {
    min-width: 0;
    min-height: 0;
  }

  .sheet-row.head {
    grid-template-rows: 1.4em;
    color: var(--text-muted);
    text-align: center;
    border-bottom: none;
  }

  .who {
    align-self: center;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .current .who {
    font-weight: 700;
  }

  .frame {
    display: grid;
    grid-template-rows: 1fr 1fr;
    border-left: 1px solid var(--border);
    text-align: center;
  }

  .marks {
    display: flex;
    justify-content: space-evenly;
    align-items: center;
  }

  .marks .split {
    border: 1px solid var(--game-x);
    border-radius: 50%;
    padding: 0 3px;
  }

  .frame-total {
    font-weight: 600;
  }

  .grand {
    align-self: center;
    text-align: center;
    font-weight: 700;
    border-left: 1px solid var(--border);
  }

  .others {
    display: none;
    margin: 2px 0 0;
    color: var(--text-muted);
  }

  /* Too short for three or four full rows: the current bowler's row, plus one
     line of everyone else's running totals. */
  @media (max-height: 700px) {
    .many .sheet-row.other {
      display: none;
    }

    .many .others {
      display: block;
    }
  }

  /* --- Lane --- */

  .lane-box {
    position: relative;
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
  }

  .lane {
    display: block;
    width: 100%;
    height: 100%;
  }

  .surface {
    fill: var(--game-bg);
  }

  .gutter {
    fill: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
  }

  .deck {
    fill: color-mix(in srgb, var(--game-win-highlight) 22%, var(--game-bg));
    stroke: var(--game-grid);
    stroke-width: 0.4;
  }

  .foul {
    stroke: var(--game-grid);
    stroke-width: 0.8;
  }

  .arrow {
    fill: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  .pin {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 0.4;
  }

  .stripe {
    fill: none;
    stroke: var(--game-x);
    stroke-width: 0.4;
  }

  .pin-down {
    fill: color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
    stroke: var(--game-grid);
    stroke-width: 0.3;
  }

  .aim {
    stroke: var(--game-x);
    stroke-width: 0.8;
    stroke-dasharray: 2.4 2;
  }

  .ball {
    fill: var(--game-o);
    stroke: var(--game-text);
    stroke-width: 0.6;
  }

  .ind-up {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 0.6;
  }

  .ind-down {
    fill: none;
    stroke: var(--game-grid);
    stroke-width: 0.6;
    stroke-dasharray: 1 1.2;
  }

  .ind-num {
    fill: var(--game-text);
    font-size: 4.6px;
    font-weight: 600;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .pause-screen {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: color-mix(in srgb, var(--bg-page) 88%, transparent);
  }

  .pause-screen p {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
  }

  .pause-screen button {
    min-width: 180px;
  }

  .caption {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
  }

  .controls {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-template-rows: minmax(44px, auto);
    gap: 6px;
    width: min(100%, 420px);
  }

  .controls button {
    min-width: 0;
    min-height: 44px;
    padding: 4px;
    font-size: 0.875rem;
  }

  .controls .roll {
    font-weight: 700;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .back {
    min-height: 0;
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    text-decoration: underline;
  }

  .back:hover:not(:disabled) {
    background: transparent;
    color: var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
