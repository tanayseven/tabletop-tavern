<!--
  Eight-ball's online screen. The host's view is the truth; this screen only
  keeps the shot being lined up (aim, power, where the cue ball goes, the
  pocket called) until Shoot sends it. Each shot the host plays arrives as a
  record of the table it started from, which this screen replays with the
  game's own movement before showing the host's result.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import {
    callPocket,
    canShoot,
    mustCall,
    placeCue,
    placeProblem,
    statusText,
    groupsText,
    type Game,
  } from './game'
  import { isOver, type PoolState, type ShotRecord } from './net'
  import PoolTable, { RAIL } from './PoolTable.svelte'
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

  let { view, you, players, act }: OnlineProps<PoolState> = $props()

  const MAX_TICKS_PER_FRAME = 12
  const NUDGE = 0.5
  const POCKET_GLYPHS = ['↖', '↗', '←', '→', '↙', '↘']

  // --- The shot being lined up ---------------------------------------------

  let aim = $state<Vec>({ x: 0, y: -1 })
  let power = $state(50)
  /** Where this player has put the cue ball, with ball in hand. */
  let place = $state<Vec | null>(null)
  let call = $state<number | null>(null)
  let placing = $state(false)
  /** Shoot was pressed; wait for the host before allowing another. */
  let sent = $state(false)
  let note = $state('')

  /** Changes whenever the position to play from does. */
  const positionKey = $derived(`${view.seq}|${isOver(view) ? 1 : 0}`)
  let lastKey = ''
  $effect.pre(() => {
    if (positionKey === lastKey) return
    lastKey = positionKey
    place = null
    call = null
    sent = false
    note = ''
    placing = view.game.inHand !== null && view.game.turn === you
  })

  /** The host's table with this player's placement and call laid over it. */
  const draft = $derived.by<Game>(() => {
    let g = view.game
    if (place) g = placeCue(g, place.x, place.y)
    if (call !== null) g = callPocket(g, call)
    return g
  })

  // --- Replaying shots -----------------------------------------------------

  /** The newest shot already shown; history from before mounting isn't replayed. */
  // svelte-ignore state_referenced_locally
  let lastSeen = view.seq
  let queue: ShotRecord[] = []
  let shot: Shot | null = null
  let frame = 0
  let lastTime: number | null = null
  let accumulated = 0
  let rolling = $state(false)
  let movingBalls = $state.raw<readonly Ball[]>([])
  let drops = $state.raw<readonly Drop[]>([])

  function reducedMotion(): boolean {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  $effect(() => {
    const fresh = view.shots.filter((s) => s.seq > lastSeen)
    if (!fresh.length) return
    lastSeen = fresh[fresh.length - 1].seq
    if (reducedMotion()) return
    queue.push(...fresh)
    if (!shot) next()
  })

  function next() {
    const record = queue.shift()
    if (!record) {
      shot = null
      rolling = false
      drops = []
      return
    }
    shot = strike(record.balls, record.aim, record.power)
    movingBalls = record.balls
    drops = []
    rolling = true
    lastTime = null
    accumulated = 0
    frame = requestAnimationFrame(tick)
  }

  function tick(time: number) {
    frame = 0
    if (!shot) return
    const dt = lastTime === null ? 0 : Math.min(0.1, (time - lastTime) / 1000)
    lastTime = time
    accumulated += dt
    for (let n = 0; n < MAX_TICKS_PER_FRAME && accumulated >= TICK; n++) {
      accumulated -= TICK
      if (!step(shot)) {
        next()
        return
      }
    }
    if (shot.drops.length !== drops.length) drops = [...shot.drops]
    movingBalls = restingBalls(shot)
    frame = requestAnimationFrame(tick)
  }

  $effect(() => () => {
    if (frame) cancelAnimationFrame(frame)
  })

  // --- Who's who -----------------------------------------------------------

  const names = $derived<[string, string]>([
    players[0]?.name ?? 'Player 1',
    players[1]?.name ?? 'Player 2',
  ])
  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const over = $derived(isOver(view))
  const turn = $derived(view.game.turn)
  const myTurn = $derived(you !== null && you === turn && !over)
  const canAct = $derived(myTurn && !rolling && !sent)
  const inHand = $derived(canAct && view.game.inHand !== null)
  const calling = $derived(canAct && mustCall(draft))
  const shootable = $derived(canAct && canShoot(draft))

  const balls = $derived(rolling ? movingBalls : draft.balls)
  const cue = $derived(balls[0])
  const showAim = $derived(!rolling && !over && !cue.down)

  const turnText = $derived.by(() => {
    if (rolling) return 'Balls rolling…'
    if (over) {
      const winner = view.game.over!.winner
      return winner === you ? 'You win!' : `${nameOf(winner)} wins!`
    }
    if (myTurn) return sent ? 'Shot sent…' : 'Your turn'
    return `${nameOf(turn)}'s turn`
  })
  const status = $derived(rolling ? '' : note || statusText(draft, names))
  const groups = $derived(groupsText(view.game, names, true))

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived(
    !over && players[turn] && !players[turn].connected ? players[turn] : null,
  )

  const aimDegrees = $derived(
    Math.round(((Math.atan2(aim.x, -aim.y) / DEGREE + 360) % 360) * 10) / 10,
  )
  const tableLabel = $derived(
    `Pool table. Aim ${aimDegrees} degrees, power ${Math.round(power)}.` +
      (placing && inHand ? ' Placing the cue ball.' : ''),
  )

  // --- Controls ------------------------------------------------------------

  function shoot() {
    if (!shootable) return
    sent = true
    act({ type: 'shot', place, call, aim, power })
  }

  function turnAim(degrees: number) {
    if (!canAct) return
    aim = rotate(aim, degrees * DEGREE)
  }

  function setPower(value: number) {
    if (!canAct) return
    power = Math.max(1, Math.min(100, Math.round(value)))
  }

  function tryPlace(x: number, y: number) {
    if (!inHand) return
    const problem = placeProblem(view.game, x, y)
    if (problem === null) {
      place = { x, y }
      note = ''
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
    call = pocket
  }

  let svg = $state<SVGSVGElement | null>(null)
  let dragging = false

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
    if (!canAct) return
    const p = tablePoint(event)
    if (!p) return
    if (placing && inHand) {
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
    if (dragging && !(placing && inHand)) pointAt(event)
  }

  function onKeyDown(event: KeyboardEvent) {
    const fine = event.shiftKey
    const move = fine ? 0.1 : NUDGE
    const placingNow = placing && inHand
    const actions: Record<string, () => void> = {
      ArrowLeft: () =>
        placingNow ? nudge(-move, 0) : turnAim(fine ? -0.1 : -1),
      ArrowRight: () => (placingNow ? nudge(move, 0) : turnAim(fine ? 0.1 : 1)),
      ArrowUp: () =>
        placingNow ? nudge(0, -move) : setPower(power + (fine ? 1 : 5)),
      ArrowDown: () =>
        placingNow ? nudge(0, move) : setPower(power - (fine ? 1 : 5)),
      ' ': shoot,
      Enter: shoot,
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }
</script>

<div class="game">
  <p class="turn" aria-live="polite">{turnText}</p>
  <p class="status" aria-live="polite">{status}</p>
  <p class="groups">{groups}</p>

  <PoolTable
    bind:svg
    {balls}
    {drops}
    {aim}
    showAim={showAim && canAct}
    called={draft.called}
    placing={placing && inHand}
    label={tableLabel}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={() => (dragging = false)}
    onpointercancel={() => (dragging = false)}
    onkeydown={onKeyDown}
  />

  <div class="controls">
    <div class="row">
      <button
        aria-label="Turn aim left"
        disabled={!canAct}
        onclick={() => turnAim(-1)}>↺</button
      >
      <button
        aria-label="Turn aim right"
        disabled={!canAct}
        onclick={() => turnAim(1)}>↻</button
      >
      <label class="power">
        <input
          type="range"
          aria-label="Power"
          min="1"
          max="100"
          value={Math.round(power)}
          disabled={!canAct}
          oninput={(e) => setPower(Number(e.currentTarget.value))}
        />
        <span class="power-value" aria-hidden="true">{Math.round(power)}</span>
      </label>
      <button class="shoot" disabled={!shootable} onclick={shoot}>Shoot</button>
    </div>
    <div class="row">
      <button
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

  <p class="score">
    {nameOf(0)}: {view.wins[0]} · {nameOf(1)}: {view.wins[1]}
  </p>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- The pocket buttons and Play Again share one slot, both always rendered
       and only hidden, so the column never moves under the table. -->
  <div class="slot">
    <div class="row pockets" class:hidden={over} inert={over}>
      <span class="call-label" aria-hidden="true">Call the 8:</span>
      {#each POCKETS as pocket, i (i)}
        <button
          aria-label={`Call the ${pocket.name} pocket for the 8`}
          aria-pressed={draft.called === i}
          disabled={!calling}
          onclick={() => choosePocket(i)}>{POCKET_GLYPHS[i]}</button
        >
      {/each}
    </div>
    <div
      class="row endgame"
      class:hidden={!over || you === null || rolling}
      inert={!over || you === null || rolling}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  </div>
</div>

<style>
  .game {
    --table-width: min(90vw, 37.5vh, 420px, calc((100vh - 330px) * 57 / 107));

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    width: 100%;
    color: var(--game-text);
  }

  .turn {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
  }

  /* Three lines reserved, so a long message never pushes the table. */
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

  .groups,
  .score,
  .hint {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.25;
    color: var(--text-muted);
    text-align: center;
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

  .row button:active:not(:disabled),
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

  .endgame button {
    min-width: 160px;
    height: auto;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .row button:hover:not(:disabled) {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .row button {
      transition: none;
    }
  }
</style>
