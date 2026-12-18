<!--
  Darts' online screen. The match comes from the host's view; the aim and the
  sight's sway are local, and a throw sends where the sight was at release.
  The host decides where the dart lands, and every screen flies that dart in.
-->
<script lang="ts">
  import { onDestroy } from 'svelte'
  import type { OnlineProps } from '../../lib/net/protocol'
  import {
    clampAim,
    hitAt,
    targetName,
    targetPoint,
    type Point,
    type TargetId,
    TARGETS,
  } from './board'
  import DartboardFace from './DartboardFace.svelte'
  import { HALF } from './drawing'
  import type { Seat } from './game'
  import { nextThrower, type OnlineState } from './net'
  import { statusLine, visitLine } from './text'
  import {
    FLIGHT_STEPS,
    STEP_MS,
    SWAY_LOOP,
    swayAt,
    type Throwing,
  } from './throwing'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  const NUDGE = 2
  const NUDGE_SHIFT = 10
  const FLIGHT_MS = FLIGHT_STEPS * STEP_MS
  const SEATS: readonly Seat[] = [0, 1]

  const room = $derived(view)
  const over = $derived(room.match.winner !== null)
  const mover = $derived(nextThrower(room))

  let aim = $state<Point>(targetPoint('T20'))
  let chosen = $state<TargetId | ''>('')
  let clock = $state(0)
  let reduced = $state(false)
  let boardEl = $state<HTMLButtonElement | null>(null)

  /** The dart in the air, between a new throw arriving and it landing. */
  let flight = $state<{ at: Point; left: number } | null>(null)
  // Joining mid-match shouldn't replay a dart thrown before you arrived.
  // svelte-ignore state_referenced_locally
  let lastSeen = view.seq

  const myTurn = $derived(
    you !== null && mover === you && !over && flight === null,
  )

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const names = $derived<readonly [string, string]>([
    players[0]?.name ?? 'Player 1',
    players[1]?.name ?? 'Player 2',
  ])

  /** The view dressed as the local game's state, so its wording is reused. */
  const asLocal = $derived<Throwing>({
    match: room.match,
    throwers: [
      players[0]?.kind === 'computer' ? 'medium' : 'human',
      players[1]?.kind === 'computer' ? 'medium' : 'human',
    ],
    phase: flight
      ? 'flight'
      : over
        ? 'over'
        : room.match.leg.visitOver
          ? 'review'
          : 'aim',
    clock: 0,
    aims: [aim, aim],
    target: null,
    flight: null,
    wait: 0,
    last: room.last,
  })

  const statusText = $derived(statusLine(asLocal, names))
  const visitText = $derived(visitLine(asLocal))
  const turnText = $derived.by(() => {
    if (over || mover === null) return ''
    if (mover === you) return 'Your turn. Aim, then throw.'
    const waiting = players[mover] && !players[mover].connected
    return waiting
      ? `Waiting for ${nameOf(mover)} to reconnect…`
      : `${nameOf(mover)}'s turn.`
  })

  // While the dart is in the air it isn't drawn on the board yet.
  const darts = $derived(
    flight ? room.match.leg.darts.slice(0, -1) : room.match.leg.darts,
  )
  const sight = $derived<Point | null>(
    myTurn
      ? reduced
        ? aim
        : { x: aim.x + swayAt(clock).x, y: aim.y + swayAt(clock).y }
      : null,
  )

  // A new dart from the host: fly it in, then show it where it landed. The
  // frame lives outside the effect, so a later view (someone reconnecting,
  // say) doesn't cut a flight short and leave it hanging.
  let flightFrame = 0
  $effect(() => {
    const seq = room.seq
    const last = room.last
    if (seq === lastSeen) return
    lastSeen = seq
    cancelAnimationFrame(flightFrame)
    if (!last || reduced) {
      flight = null
      return
    }
    const at = last.dart.at
    const began = performance.now()
    const tick = (now: number) => {
      const left = 1 - (now - began) / FLIGHT_MS
      if (left <= 0) {
        flight = null
        return
      }
      flight = { at, left }
      flightFrame = requestAnimationFrame(tick)
    }
    flight = { at, left: 1 }
    flightFrame = requestAnimationFrame(tick)
  })
  onDestroy(() => cancelAnimationFrame(flightFrame))

  // The sight sways only while it's your throw, as at one device.
  $effect(() => {
    if (!myTurn || reduced) return
    let frame = 0
    let carry = 0
    let last: number | null = null
    const tick = (now: number) => {
      carry += last === null ? 0 : Math.min(now - last, 8 * STEP_MS)
      last = now
      const steps = Math.floor(carry / STEP_MS)
      if (steps > 0) {
        carry -= steps * STEP_MS
        clock = (clock + steps) % SWAY_LOOP
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  })

  $effect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduced = query.matches
    const onChange = () => (reduced = query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  })

  function throwNow() {
    if (!myTurn) return
    // With reduced motion the sight stands still, so the throw takes the sway
    // from a random moment of its loop, as a local throw does.
    const t = reduced ? Math.floor(Math.random() * SWAY_LOOP) : clock
    act({ type: 'throw', x: aim.x, y: aim.y, t })
  }

  function moveAim(point: Point) {
    if (!myTurn) return
    aim = clampAim(point)
    chosen = ''
  }

  function aimAt(event: MouseEvent) {
    // Enter and Space arrive as a click with no pointer detail: the throw.
    if (event.detail === 0) {
      throwNow()
      return
    }
    if (!boardEl) return
    const rect = boardEl.getBoundingClientRect()
    if (!rect.width) return
    const scale = rect.width / 2 / HALF
    moveAim({
      x: (event.clientX - rect.left - rect.width / 2) / scale,
      y: -(event.clientY - rect.top - rect.height / 2) / scale,
    })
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
    moveAim({ x: aim.x + delta[0], y: aim.y + delta[1] })
  }

  function pickTarget(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value
    if (!value || !myTurn) return
    aim = targetPoint(value as TargetId)
    chosen = value as TargetId
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <div class="scoreboard">
    {#each SEATS as seat (seat)}
      {@const throwing = !over && mover === seat}
      <div class="seat" class:throwing>
        <span class="seat-name">{nameOf(seat)}</span>
        <span class="seat-score">{room.match.leg.remaining[seat]}</span>
        <span class="seat-legs">Legs {room.match.legsWon[seat]}</span>
        <span class="seat-turn">{throwing ? 'Throwing' : ''}</span>
      </div>
    {/each}
  </div>

  <button
    bind:this={boardEl}
    class="board"
    aria-label={`Dartboard. Aim: ${hitAt(aim).label}. Tap or click to move the aim, arrow keys to nudge it, Enter or Space to throw.`}
    aria-disabled={!myTurn}
    onclick={aimAt}
    onkeydown={nudge}
  >
    <DartboardFace {darts} {flight} {sight} aimPoint={myTurn ? aim : null} />
  </button>

  <p class="line turn" aria-live="polite">{turnText}</p>
  <p class="line">{visitText}</p>

  <!-- The aim row and the end-of-match row share one reserved slot, so the
       board never moves (see CLAUDE.md's layout traps). -->
  <div class="slot">
    <div
      class="aim-row"
      class:hidden={over || you === null}
      inert={over || you === null}
    >
      <select
        aria-label="Aim at"
        value={chosen}
        disabled={!myTurn}
        onchange={pickTarget}
      >
        <option value="">Choose a target…</option>
        {#each TARGETS as id (id)}
          <option value={id}>{targetName(id)}</option>
        {/each}
      </select>
      <button class="primary" disabled={!myTurn} onclick={throwNow}
        >Throw</button
      >
    </div>
    <div
      class="choices endgame"
      class:hidden={!over || you === null}
      inert={!over || you === null}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  </div>
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: 1.05rem;
    text-align: center;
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
    /* As locally, plus the online screen's own header line and the room's
       Back to lobby link. */
    width: min(90vw, 55vh, calc(100vh - 460px), 420px);
    min-width: 240px;
    aspect-ratio: 1;
    flex: none;
    cursor: crosshair;
    touch-action: manipulation;
  }

  .board[aria-disabled='true'] {
    cursor: default;
  }

  .board:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .line {
    margin: 0;
    min-height: 1.3em;
    font-size: 1rem;
    color: var(--text-muted);
    text-align: center;
  }

  .line.turn {
    color: var(--game-text);
    font-weight: 600;
  }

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

  .aim-row button,
  .aim-row select,
  .choices button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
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

  .aim-row button:hover:not(:disabled),
  .choices button:hover {
    background: var(--btn-hover);
  }

  .aim-row button:active:not(:disabled),
  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .aim-row button:disabled,
  .aim-row select:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .choices {
    display: flex;
    justify-content: center;
  }

  .choices button {
    min-width: 160px;
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .aim-row button,
    .aim-row select,
    .choices button {
      transition: none;
    }
  }
</style>
