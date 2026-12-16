<script lang="ts">
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { DIFFICULTIES, makePlanner } from './ai'
  import {
    advance,
    aimDirection,
    angleTo,
    BASE_HALF,
    BASE_Y,
    canPlace,
    CENTRE,
    clampAim,
    FRAME,
    isIdle,
    MAX_AIM,
    MAX_POWER,
    MIN_POWER,
    newMatch,
    nextBoard,
    POCKET_RADIUS,
    POCKETS,
    radiusOf,
    runToRest,
    SIZE,
    strike,
    STRIKER_RADIUS,
    X_MAX,
    X_MIN,
    type Colour,
    type Game,
    type Seat,
    type Shot,
  } from './game'
  import { aimWords, matchText, piecesText, statusText } from './text'

  /** Before the computer starts thinking, and how long it shows its aim. */
  const COMPUTER_PAUSE_MS = 250
  const COMPUTER_AIM_MS = 700
  /** Trial strokes the computer plays out between screen updates. */
  const TRIALS_PER_SLICE = 6
  /** After a stall (a hidden tab) catch up at most this much at once. */
  const MAX_CATCH_UP_S = 0.1

  // The shared setup flow speaks in marks. Here the mark the toss winner picks
  // is a colour: X stands for White, which breaks first.
  const MARK_OF: Record<Colour, Player> = { W: 'X', B: 'O' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw: a game is immutable and replaced every frame, so deep reactivity
  // would only add proxies to the movement and the computer's trial strokes.
  let game = $state.raw<Game>(newMatch())
  let shot = $state<Shot>({ x: CENTRE, angle: 0, power: 50 })
  let instant = $state(prefersReducedMotion())
  /** The computer is choosing its shot, or showing its aim before striking. */
  let thinking = $state(false)
  /** The computer has chosen, and its aim is on show before it strikes. */
  let showingAim = $state(false)

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const moving = $derived(game.stroke !== null)
  const computerTurn = $derived(setup.mode === 'pvc' && game.turn === 1)
  const canAct = $derived(
    step === 'play' && isIdle(game) && !computerTurn && !thinking,
  )
  const placeOk = $derived(canPlace(game, shot.x))
  const boardOver = $derived(game.boardOver !== null)

  /** Player 1 always sits at the bottom, Player 2 or the computer at the top. */
  function nameOf(seat: Seat): string {
    return roleLabel(setup.mode, seat === 0 ? 'first' : 'second')
  }

  const status = $derived(
    statusText(game, nameOf, {
      thinking: thinking && !showingAim,
      blocked: canAct && !placeOk,
    }),
  )
  const matchLine = $derived(matchText(game, nameOf))
  const piecesLine = $derived(piecesText(game, nameOf))

  const boardLabel = $derived(
    `Carrom board. ${piecesLine}. Striker on the ${
      game.turn === 0 ? 'bottom' : 'top'
    } baseline, aim ${aimWords(shot.angle)}.`,
  )

  /** The striker waiting on the baseline, and its aim line. */
  const ghost = $derived.by(() => {
    if (step !== 'play' || !isIdle(game)) return null
    const y = BASE_Y[game.turn]
    const [dx, dy] = aimDirection(game.turn, shot.angle)
    const length = 40 + shot.power * 2.5
    return {
      x: shot.x,
      y,
      from: [shot.x + dx * STRIKER_RADIUS, y + dy * STRIKER_RADIUS],
      to: [shot.x + dx * length, y + dy * length],
    }
  })

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  /** Who breaks the first board: whichever seat holds White. */
  function firstBreaker(s: Setup): Seat {
    return roleOf(s, MARK_OF.W) === 'first' ? 0 : 1
  }

  function startMatch(s: Setup) {
    game = newMatch(firstBreaker(s))
    shot = { x: CENTRE, angle: 0, power: 50 }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer always takes White when it wins the toss, so the side
    // screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: MARK_OF.W }
    }

    setup = next
    pendingToss = null
    if (next.startingMark) startMatch(next)
  }

  function chooseColour(colour: Colour) {
    setup = { ...setup, startingMark: MARK_OF[colour] }
    startMatch(setup)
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
    setup = previous
  }

  function play(chosen: Shot) {
    const struck = strike(game, chosen)
    if (struck === game) return
    game = instant ? runToRest(struck) : struck
  }

  function strikeNow() {
    if (!canAct) return
    play({ ...shot })
  }

  function onNextBoard() {
    if (game.matchOver) startMatch(setup)
    else game = nextBoard(game)
    shot = { x: CENTRE, angle: 0, power: shot.power }
  }

  // --- Pointer: drag the striker along its baseline, or aim anywhere else ---

  let svg = $state<SVGSVGElement | null>(null)
  let dragging = $state<'aim' | 'place' | null>(null)

  function boardPoint(e: PointerEvent): [number, number] | null {
    const rect = svg?.getBoundingClientRect()
    if (!rect || !rect.width) return null
    return [
      ((e.clientX - rect.left) / rect.width) * SIZE,
      ((e.clientY - rect.top) / rect.height) * SIZE,
    ]
  }

  function pointerAt(e: PointerEvent) {
    const p = boardPoint(e)
    if (!p || !canAct || !dragging) return
    const [bx, by] = p
    if (dragging === 'place') {
      shot.x = Math.round(Math.max(X_MIN, Math.min(X_MAX, bx)))
    } else {
      // A point behind the striker leaves the aim at the nearest allowed angle.
      const a = clampAim(angleTo(game.turn, shot.x, bx, by))
      shot.angle = Math.round(a * 10) / 10
    }
  }

  function onPointerDown(e: PointerEvent) {
    const p = boardPoint(e)
    if (!p || !canAct) return
    const [bx, by] = p
    const onStriker =
      Math.hypot(bx - shot.x, by - BASE_Y[game.turn]) < STRIKER_RADIUS * 2
    dragging = onStriker ? 'place' : 'aim'
    svg?.setPointerCapture?.(e.pointerId)
    pointerAt(e)
  }

  function onPointerUp() {
    dragging = null
  }

  // --- Movement: fixed frames, whatever the refresh rate ---

  $effect(() => {
    if (!moving) return
    let raf = 0
    let last: number | null = null
    let carry = 0
    const tick = (t: number) => {
      const dt = last === null ? 0 : Math.min(MAX_CATCH_UP_S, (t - last) / 1000)
      last = t
      carry += dt
      let next = game
      while (carry >= FRAME && next.stroke) {
        carry -= FRAME
        next = advance(next)
      }
      if (next !== game) game = next
      if (next.stroke) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  })

  // --- The computer's turn, thought out a few trial strokes at a time ---

  const awaitingComputer = $derived(
    step === 'play' && isIdle(game) && computerTurn,
  )

  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return
    const snapshot = game
    const planner = makePlanner(snapshot, setup.difficulty, Math.random)
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    const later = (fn: () => void, ms: number) => {
      timer = setTimeout(() => {
        if (!cancelled && game === snapshot) fn()
      }, ms)
    }
    const work = () => {
      if (!planner.next(TRIALS_PER_SLICE)) return later(work, 0)
      const chosen = planner.shot!
      shot = { ...chosen }
      showingAim = true
      later(() => {
        thinking = false
        showingAim = false
        play(chosen)
      }, COMPUTER_AIM_MS)
    }
    thinking = true
    later(work, COMPUTER_PAUSE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
      thinking = false
      showingAim = false
    }
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const colourChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )

  const SEATS: readonly Seat[] = [0, 1]

  const ARROWS = POCKETS.map(([px, py]) => {
    const ex = px < CENTRE ? 1 : -1
    const ey = py < CENTRE ? 1 : -1
    return {
      x1: px + ex * 60,
      y1: py + ey * 60,
      x2: px + ex * 230,
      y2: py + ey * 230,
    }
  })
</script>

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} chooses a colour.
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
  {:else if step === 'mark'}
    <h2>{colourChooserLabel}, pick your colour</h2>
    <div class="choices">
      <button
        class="wide"
        aria-label="White"
        aria-describedby="blurb-white"
        onclick={() => chooseColour('W')}
      >
        <span class="level">White</span>
        <span class="blurb" id="blurb-white">Breaks first</span>
      </button>
      <button class="wide" onclick={() => chooseColour('B')}>
        <span class="level">Black</span>
      </button>
    </div>
  {:else}
    <!-- The board is drawn in board millimetres, so the SVG scales crisply to
         whatever size the layout gives it, at any pixel density. -->
    <svg
      bind:this={svg}
      class="board"
      class:aiming={canAct}
      viewBox="0 0 {SIZE} {SIZE}"
      role="img"
      aria-label={boardLabel}
      onpointerdown={onPointerDown}
      onpointermove={pointerAt}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
    >
      <rect class="felt" x="0" y="0" width={SIZE} height={SIZE} />
      <rect class="line" x="2" y="2" width={SIZE - 4} height={SIZE - 4} />
      {#each SEATS as seat (seat)}
        <g class="baseline" class:current={!boardOver && game.turn === seat}>
          {#each [-BASE_HALF, BASE_HALF] as dy (dy)}
            <line
              x1={X_MIN}
              x2={X_MAX}
              y1={BASE_Y[seat] + dy}
              y2={BASE_Y[seat] + dy}
            />
          {/each}
          {#each [X_MIN, X_MAX] as x (x)}
            <circle cx={x} cy={BASE_Y[seat]} r={BASE_HALF} />
          {/each}
        </g>
      {/each}
      <circle class="line" cx={CENTRE} cy={CENTRE} r="85" />
      {#each ARROWS as a, i (i)}
        <line class="line" x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} />
      {/each}
      {#each POCKETS as [px, py], i (i)}
        <circle class="pocket" cx={px} cy={py} r={POCKET_RADIUS} />
      {/each}

      {#each game.pieces as p (p.id)}
        {@const r = radiusOf(p.kind)}
        {#if p.kind === 'W'}
          <circle class="coin-white" cx={p.x} cy={p.y} r={r - 2} />
          <circle class="dot" cx={p.x} cy={p.y} r={r * 0.22} />
        {:else if p.kind === 'B'}
          <circle class="coin-black" cx={p.x} cy={p.y} {r} />
        {:else if p.kind === 'Q'}
          <circle class="queen" cx={p.x} cy={p.y} {r} />
          <text class="queen-mark" x={p.x} y={p.y} font-size={r * 1.2}>Q</text>
        {:else}
          <circle class="striker" cx={p.x} cy={p.y} {r} />
          <circle class="hole" cx={p.x} cy={p.y} r={r * 0.35} />
        {/if}
      {/each}

      {#if ghost}
        <circle
          class="striker"
          class:blocked={!placeOk}
          cx={ghost.x}
          cy={ghost.y}
          r={STRIKER_RADIUS}
        />
        <circle
          class="hole"
          cx={ghost.x}
          cy={ghost.y}
          r={STRIKER_RADIUS * 0.35}
        />
        {#if !computerTurn || showingAim}
          <line
            class="aim"
            x1={ghost.from[0]}
            y1={ghost.from[1]}
            x2={ghost.to[0]}
            y2={ghost.to[1]}
          />
        {/if}
      {/if}
    </svg>

    <p class="status" aria-live="polite">{status}</p>

    <div class="score">
      <p class="match">{matchLine}</p>
      <p>{piecesLine}</p>
    </div>

    <!-- The shot controls and the end-of-board row share one grid cell, so
         the row's space is always reserved and the board never moves when it
         appears. Only one of them is ever visible; the other is inert. -->
    <div class="dock">
      <div class="controls" class:hidden={boardOver} inert={boardOver}>
        <div class="row">
          <label>
            <span>Position</span>
            <input
              type="range"
              min={X_MIN}
              max={X_MAX}
              step="1"
              bind:value={shot.x}
              disabled={!canAct}
            />
          </label>
          <label>
            <span>Aim</span>
            <input
              type="range"
              min={-MAX_AIM}
              max={MAX_AIM}
              step="0.1"
              bind:value={shot.angle}
              aria-valuetext={aimWords(shot.angle)}
              disabled={!canAct}
            />
          </label>
        </div>
        <div class="row">
          <label>
            <span>Power</span>
            <input
              type="range"
              min={MIN_POWER}
              max={MAX_POWER}
              step="1"
              bind:value={shot.power}
              disabled={!canAct}
            />
          </label>
          <button
            class="strike"
            disabled={!canAct || !placeOk}
            onclick={strikeNow}>Strike</button
          >
          <label class="check">
            <input type="checkbox" bind:checked={instant} />
            <span>Instant result</span>
          </label>
        </div>
      </div>

      <div
        class="choices row endgame"
        class:hidden={!boardOver}
        inert={!boardOver}
      >
        <button onclick={onNextBoard}>
          {game.matchOver ? 'Play Again' : 'Next board'}
        </button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens. The pre-game screens stay on the
     shell tokens; the board takes the --game-* set through local roles. */
  .game {
    /* The board's own roles, all mixed from the game palette so they follow
       the theme: the coins swap shades with the board, and their shapes carry
       the meaning. */
    --felt: color-mix(in srgb, var(--game-bg) 82%, var(--game-win-highlight));
    --coin-white: var(--game-bg);
    --coin-black: var(--game-text);
    --queen: var(--game-x);
    --striker: var(--game-o);
    --aim: var(--game-win-highlight);
    --pocket: var(--game-grid);
    --board-line: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));

    display: flex;
    flex-direction: column;
    align-items: center;
    --board-size: min(90vw, 55vh, 420px);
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

  /* The shared sizing rule, so there is one number to reason about across
     every board in the app. */
  .board {
    display: block;
    flex: none;
    width: var(--board-size);
    height: var(--board-size);
    touch-action: none;
  }

  .board.aiming {
    cursor: crosshair;
  }

  .felt {
    fill: var(--felt);
  }

  .line,
  .baseline line,
  .baseline circle {
    fill: none;
    stroke: var(--board-line);
    stroke-width: 2;
  }

  .baseline.current line,
  .baseline.current circle {
    stroke: var(--game-grid);
    stroke-width: 3;
  }

  .pocket {
    fill: var(--pocket);
  }

  /* White: an open ring with a dot. Black: a solid disc. Queen: a Q. Striker:
     a hole in the middle. No piece relies on colour alone. */
  .coin-white {
    fill: var(--coin-white);
    stroke: var(--coin-black);
    stroke-width: 4;
  }

  .dot,
  .coin-black {
    fill: var(--coin-black);
  }

  .queen {
    fill: var(--queen);
  }

  .queen-mark {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
  }

  .striker {
    fill: var(--striker);
  }

  .striker.blocked {
    fill: color-mix(in srgb, var(--striker) 40%, var(--felt));
    stroke: var(--game-x);
    stroke-width: 3;
    stroke-dasharray: 6 4;
  }

  .hole {
    fill: var(--felt);
  }

  .aim {
    stroke: var(--aim);
    stroke-width: 4;
    stroke-dasharray: 10 7;
    stroke-linecap: round;
  }

  /* Fixed heights below the board: the column is centred, so anything that
     grows here would shunt the board upwards mid-board. */
  .status {
    margin: 0;
    width: var(--board-size);
    height: calc(3 * 1.3em);
    overflow-y: auto;
    font-size: 0.875rem;
    line-height: 1.3;
    text-align: center;
  }

  .score {
    width: var(--board-size);
    height: calc(2 * 1.3em);
    font-size: 0.75rem;
    line-height: 1.3;
    color: var(--text-muted);
    text-align: center;
  }

  .score p {
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .score .match {
    font-weight: 600;
  }

  .dock {
    display: grid;
    grid-template-columns: min(90vw, 420px);
    grid-template-rows: auto;
  }

  .dock > * {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
  }

  .hidden {
    visibility: hidden;
  }

  .controls {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
  }

  .row label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: 0.875rem;
  }

  .row label input[type='range'] {
    flex: 1;
    min-width: 0;
    accent-color: var(--game-win-highlight);
  }

  .row label.check {
    flex: none;
    font-size: 0.75rem;
  }

  .strike {
    flex: none;
    padding: 4px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  .strike:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .strike:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .endgame {
    align-self: center;
    max-width: none;
  }

  .endgame button {
    width: auto;
    flex: 1;
    padding: 6px 12px;
    font-size: 1rem;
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

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
