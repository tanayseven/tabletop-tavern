<!--
  Bowling's online screen. Everything comes from the host's view; the only
  state kept here is the line the bowler is lining up and the roll being
  replayed. A new shot is replayed with the lane's own physics from the
  record the host sent, and the host's result is shown once it has finished.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { Game } from './game'
  import {
    boardX,
    DT,
    newRoll,
    rackPins,
    standingAfter,
    stepRoll,
    type Roll,
  } from './lane'
  import LaneView from './LaneView.svelte'
  import type { OnlineState, ShotRecord } from './net'
  import ScoreSheet from './ScoreSheet.svelte'
  import { defaultAim, type AimStyle } from './setup'
  import {
    ballLabel,
    readout,
    releasedText,
    standingText,
    statusText,
  } from './text'
  import { AIM_STEP, aimBy, moveBall, pressRoll, tick, type Lane } from './turn'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  /** How long a replayed roll's last frame stays up before the next. */
  const HOLD_MS = 700
  const MAX_FRAME_S = 0.25
  const MAX_TICKS_PER_FRAME = 60

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  let style = $state<AimStyle>(defaultAim(reducedMotion))

  // --- Replaying shots ---

  /** The newest shot already shown: history isn't replayed on joining. */
  let lastSeen = untrack(() => view.seq)
  let queue: ShotRecord[] = []
  /** What the screen draws: held back while shots are still replaying. */
  let shown = $state.raw<OnlineState>(untrack(() => view))
  let replay = $state.raw<{ shot: ShotRecord; roll: Roll } | null>(null)
  /** Sent a roll, waiting for the host to answer it. */
  let pending = $state(false)

  $effect(() => {
    const latest = view
    untrack(() => {
      pending = false
      const fresh = latest.shots.filter((s) => s.seq > lastSeen)
      lastSeen = Math.max(lastSeen, latest.seq)
      queue.push(...fresh)
      if (!replay) next()
    })
  })

  /** Replays the next queued shot, or catches the screen up with the host. */
  function next() {
    const shot = queue.shift()
    if (!shot) {
      replay = null
      shown = view
      return
    }
    let roll = newRoll(shot.standing, shot.board, shot.angle)
    if (reducedMotion) while (!roll.done) roll = stepRoll(roll)
    replay = { shot, roll }
  }

  const schedule = (fn: (now: number) => void) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(fn)
      : (setTimeout(() => fn(performance.now()), 16) as unknown as number)
  const cancel = (h: number) =>
    typeof cancelAnimationFrame === 'function'
      ? cancelAnimationFrame(h)
      : clearTimeout(h)

  /** The shot being replayed; the loop restarts only when this changes. */
  const replaying = $derived(replay?.shot.seq ?? null)

  // Fixed ticks of 1/120 s, as at one device, so the replay rolls at the same
  // speed on any screen.
  $effect(() => {
    if (replaying === null) return
    let handle = 0
    let hold: ReturnType<typeof setTimeout> | null = null
    let last: number | null = null
    let acc = 0
    const frame = (now: number) => {
      const current = untrack(() => replay)
      if (!current) return
      if (last !== null) {
        acc += Math.min(MAX_FRAME_S, (now - last) / 1000)
        let roll = current.roll
        for (let n = 0; acc >= DT && n < MAX_TICKS_PER_FRAME && !roll.done; n++)
          roll = stepRoll(roll)
        acc %= DT
        if (roll !== current.roll) replay = { ...current, roll }
        if (roll.done) {
          hold = setTimeout(next, HOLD_MS)
          return
        }
      }
      last = now
      handle = schedule(frame)
    }
    if (untrack(() => replay!.roll.done)) hold = setTimeout(next, HOLD_MS)
    else handle = schedule(frame)
    return () => {
      cancel(handle)
      if (hold) clearTimeout(hold)
    }
  })

  // --- Who's who ---

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  /** The game with each bowler called by their name in the room. */
  const named = $derived<Game>({
    ...shown.game,
    bowlers: shown.game.bowlers.map((b, i) => ({
      ...b,
      name: players[i]?.name ?? b.name,
    })),
  })

  const game = $derived(shown.game)
  const over = $derived(game.over)
  const myTurn = $derived(you !== null && !over && game.current === you)

  // --- Lining up ---

  /** The bowler's line while they set it up; only its board and angle matter. */
  let aim = $state.raw<Lane>(blankAim())

  function blankAim(): Lane {
    return {
      game: untrack(() => shown.game),
      computer: [],
      phase: 'position',
      board: 0,
      angle: 0,
      ticks: 0,
      roll: null,
      last: null,
    }
  }

  // Every new ball starts back at the centre, aimed straight.
  const ballKey = $derived(`${shown.seq}:${game.frame}:${game.ball}:${over}`)
  $effect(() => {
    void ballKey
    untrack(() => (aim = blankAim()))
  })

  const control = $derived(myTurn && !replay && !pending)
  const sweeping = $derived(aim.phase === 'aiming')

  // The sweep swings the aim at the local game's pace until Release.
  $effect(() => {
    if (!sweeping) return
    let handle = 0
    let last: number | null = null
    let acc = 0
    const frame = (now: number) => {
      if (last !== null) {
        acc += Math.min(MAX_FRAME_S, (now - last) / 1000)
        let next = aim
        for (let n = 0; acc >= DT && n < MAX_TICKS_PER_FRAME; n++) {
          next = tick(next, Math.random)
          acc -= DT
        }
        if (next !== aim) aim = next
      }
      last = now
      handle = schedule(frame)
    }
    handle = schedule(frame)
    return () => cancel(handle)
  })

  function move(by: number) {
    if (control) aim = moveBall(aim, by)
  }

  function aimStep(by: number) {
    if (control) aim = aimBy(aim, by, style)
  }

  function roll() {
    if (!control) return
    if (style === 'sweep' && aim.phase === 'position') {
      aim = pressRoll(aim, style, Math.random)
      return
    }
    pending = true
    act({ type: 'roll', board: aim.board, angle: aim.angle })
  }

  function onKey(e: KeyboardEvent) {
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

  // --- Words ---

  /** The local game's words for a result or the final score. */
  function said(phase: 'result' | 'over'): string {
    return statusText({ ...aim, game: named, phase, last: shown.last }, style)
  }

  const status = $derived.by(() => {
    if (replay) return `${nameOf(replay.shot.player)}: rolling.`
    if (over) return said('over')
    const ball = ballLabel(game.frame, game.ball)
    if (myTurn) {
      if (sweeping) return 'Your turn: aiming. Press Release to let go.'
      return style === 'step'
        ? `Your turn: ${ball}. Line up, aim, then Roll.`
        : `Your turn: ${ball}. Line up, then press Roll to start aiming.`
    }
    return `${nameOf(game.current)}'s turn (${ball}).`
  })

  const lastText = $derived(
    shown.last && !replay && !over ? `Last ball: ${said('result')}` : '',
  )

  // --- Drawing ---

  const pins = $derived(replay ? replay.roll.pins : rackPins(game.standing))
  const ball = $derived(
    replay
      ? replay.roll.ball.gone
        ? null
        : replay.roll.ball
      : over
        ? null
        : { x: boardX(myTurn ? aim.board : 0), y: 0 },
  )
  const indicated = $derived(
    replay ? standingAfter(replay.roll) : over ? [] : game.standing,
  )
  const readoutText = $derived(
    replay
      ? releasedText(replay.shot.board)
      : myTurn
        ? readout(aim.board, aim.angle)
        : '',
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[game.current] && !players[game.current].connected
      ? players[game.current]
      : null,
  )
</script>

<svelte:window onkeydown={onKey} />

<div class="game">
  <p class="status" aria-live="polite">{status}</p>

  <ScoreSheet bowlers={named.bowlers} current={over ? null : game.current} />

  <LaneView
    {pins}
    {ball}
    aim={myTurn && !replay ? { board: aim.board, angle: aim.angle } : null}
    {indicated}
  />

  <p class="caption">
    {standingText([...indicated].sort((a, b) => a - b))}
  </p>
  <p class="caption">{readoutText}</p>
  <p class="caption" aria-live="polite">{lastText}</p>

  <div class="seg" role="group" aria-label="Aiming style">
    <button
      aria-pressed={style === 'sweep'}
      disabled={sweeping}
      onclick={() => (style = 'sweep')}>Sweeping</button
    >
    <button
      aria-pressed={style === 'step'}
      disabled={sweeping}
      onclick={() => (style = 'step')}>Step by step</button
    >
  </div>

  <div class="controls">
    <button
      aria-label="Move left"
      disabled={!control || aim.phase !== 'position'}
      onclick={() => move(-1)}>◀ Move</button
    >
    <button
      aria-label="Aim left"
      disabled={!control || aim.phase !== 'position' || style !== 'step'}
      onclick={() => aimStep(-AIM_STEP)}>Aim ◀</button
    >
    <button class="roll" disabled={!control} onclick={roll}
      >{sweeping ? 'Release' : 'Roll'}</button
    >
    <button
      aria-label="Aim right"
      disabled={!control || aim.phase !== 'position' || style !== 'step'}
      onclick={() => aimStep(AIM_STEP)}>Aim ▶</button
    >
    <button
      aria-label="Move right"
      disabled={!control || aim.phase !== 'position'}
      onclick={() => move(1)}>Move ▶</button
    >
  </div>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so the end of the game doesn't shift
       the lane (see CLAUDE.md's layout traps). -->
  <div
    class="choices endgame"
    class:hidden={!over || you === null || !!replay}
    inert={!over || you === null || !!replay}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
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

  .status {
    margin: 0;
    width: min(100%, 480px);
    font-size: 1rem;
    text-align: center;
    /* Two lines reserved, so a long result never pushes the lane down. */
    min-height: 2.6em;
  }

  .caption,
  .hint {
    margin: 0;
    min-height: 1.3em;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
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

  .seg {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: minmax(36px, auto);
    gap: 6px;
    width: min(100%, 420px);
  }

  .seg button {
    min-width: 0;
    min-height: 0;
    padding: 4px;
    font-size: 0.875rem;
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

  .choices {
    display: flex;
    justify-content: center;
  }

  .choices button {
    min-width: 160px;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
