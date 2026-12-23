<script lang="ts" module>
  import type { AimStyle as Aim } from './setup'

  /**
   * The aiming style is remembered for the rest of the session, across Back
   * to Menu, so it lives at module level rather than in one mounted game.
   */
  let rememberedAim: Aim | null = null
</script>

<script lang="ts">
  import PlayersIcon from '../shared/PlayersIcon.svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import { computerLine, DIFFICULTIES, type Difficulty } from './ai'
  import { FRAMES, MAX_BOWLERS } from './game'
  import { ALL_PINS, boardX, DT, rackPins, standingAfter } from './lane'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesBetween } from './history'
  import type { Stat } from '../shared/hud/stat'
  import LaneView from './LaneView.svelte'
  import ScoreSheet from './ScoreSheet.svelte'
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
  import { readout, releasedText, standingList, statusText } from './text'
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
  const history = createHistory()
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

  // The totals are on the sheet right above, so they aren't repeated here.
  const stats = $derived<Stat[]>([
    { label: 'Frame', value: `${game.frame + 1}/${FRAMES}` },
    { label: 'Ball', value: game.ball + 1 },
    { label: 'Pins standing', value: shownStanding.length },
  ])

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
    history.start()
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
    // The log scrolls with some of the same keys, and plays none of them.
    if (target?.closest?.('[role="log"]')) return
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

  function log(before: Lane, after: Lane) {
    for (const { bowler, kind, text } of changesBetween(before, after)) {
      // Bowling alone there is only one voice, so it needs no name.
      const speaker =
        bowler === null || names.length === 1
          ? undefined
          : ({
              name: names[bowler],
              side: bowler === 0 ? 'left' : 'right',
            } as const)
      history.add(kind, text, speaker)
    }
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
          const before = next
          next = tick(before, rng)
          log(before, next)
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

  const pins = $derived(lane.roll ? lane.roll.pins : rackPins(game.standing))

  const ball = $derived(
    lane.roll ? lane.roll.ball : { x: boardX(lane.board), y: 0, gone: false },
  )

  const showAim = $derived(
    !lane.roll &&
      (lane.phase === 'position' ||
        lane.phase === 'aiming' ||
        lane.phase === 'computer'),
  )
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
            onclick={() => chooseCount(n)}
            ><PlayersIcon people={n} compact stacked />{n}</button
          >
        {/each}
      </div>
      {#each draftKinds.slice(0, draftCount) as kind, seat (seat)}
        <div class="seat" role="group" aria-label={`Seat ${seat + 1}`}>
          <span class="seat-name">Seat {seat + 1}</span>
          <div class="seg">
            <button
              aria-pressed={kind === 'person'}
              onclick={() => chooseKind(seat, 'person')}
              ><PlayersIcon people={1} />Person</button
            >
            <button
              aria-pressed={kind === 'computer'}
              onclick={() => chooseKind(seat, 'computer')}
              ><PlayersIcon computers={1} />Computer</button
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
    <HudLayout {stats} {history}>
      {#snippet above()}
        <div class="topline">
          <p class="status" aria-live="polite">{status}</p>
          <button
            class="pause"
            aria-pressed={paused}
            disabled={over}
            onclick={() => (paused = !paused)}
            >{paused ? 'Resume' : 'Pause'}</button
          >
        </div>

        <ScoreSheet
          bowlers={game.bowlers}
          current={over ? null : game.current}
        />
      {/snippet}

      {#snippet surface()}
        <LaneView
          {pins}
          ball={!ball.gone && !over ? ball : null}
          aim={showAim ? { board: lane.board, angle: lane.angle } : null}
          indicated={shownStanding}
        >
          {#if paused}
            <!-- Over the lane, never beside it, so pausing moves nothing. -->
            <div class="pause-screen" role="dialog" aria-label="Paused">
              <p>Paused</p>
              <button onclick={() => (paused = false)}>Resume</button>
              <button aria-pressed={slow} onclick={() => (slow = !slow)}
                >Slow motion: {slow ? 'on' : 'off'}</button
              >
              <button onclick={() => router.navigate('/menu')}
                >Back to Menu</button
              >
            </div>
          {/if}
        </LaneView>
      {/snippet}

      {#snippet below()}
        <p class="caption">
          {standingList(ALL_PINS.filter((id) => shownStanding.includes(id)))}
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
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  .game {
    --hud-gap: 8px;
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

  /* At the smallest windows the rows close up, to make room for the tiles. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 3px;
    }

    .choices.row button {
      min-height: 34px;
      padding: 4px 12px;
      font-size: 1rem;
    }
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
