<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import {
    computerControl,
    DIFFICULTIES,
    FRESH_MIND,
    type Difficulty,
    type Mind,
  } from './ai'
  import {
    CENTRE_Y,
    DEFAULT_MATCH_LENGTH,
    DT,
    GOAL_LEFT,
    GOAL_RIGHT,
    IDLE,
    isOver,
    LENGTH,
    MALLET_RADIUS,
    MATCH_LENGTHS,
    newGame,
    other,
    PUCK_RADIUS,
    shotClock,
    step as stepGame,
    WIDTH,
    type Control,
    type Game,
    type GameEvent,
    type MatchLength,
    type Side,
    type Vec,
  } from './game'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    randomMark,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import { router } from '../../lib/router.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesFrom } from './history'
  import type { Stat } from '../shared/hud/stat'

  type Colour = 'rust' | 'teal'

  // The shared setup flow speaks in X and O. Air Hockey keeps that vocabulary
  // at arm's length: Rust stands in for X and Teal for O, here and nowhere
  // else, so the toss and the colour choice run through the shared code
  // unchanged. Ends are not chosen -- Player 1 ("first") always defends the
  // bottom goal, side 0.
  const MARK: Record<Colour, Player> = { rust: 'X', teal: 'O' }
  const COLOUR_NAME: Record<Colour, string> = { rust: 'Rust', teal: 'Teal' }

  /**
   * The table is two-thirds as wide as it is long. Tiles beside it stand
   * against its edge (`--hud-row` is 0px there); above it that would be too
   * narrow for three of them and the History button, so the row runs wider.
   */
  const TILES_ACROSS =
    'min(90vw, 420px, ' +
    'calc(min(90vw, 55vh, 420px) * 2 / 3 + var(--hud-row) * 10))'

  /** Steps run at most this many times per animation frame, then time drops. */
  const MAX_CATCH_UP = 24
  /** Puck positions kept for the decorative trail. */
  const TRAIL_LENGTH = 8
  /** Ticks per half-cycle of the goal-mouth flash. */
  const FLASH_TICKS = 15

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  let matchLength = $state<MatchLength>(DEFAULT_MATCH_LENGTH)
  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Raw, not deeply proxied: the game is immutable and replaced every tick.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()
  let paused = $state(false)
  let status = $state('')
  let trail = $state.raw<Vec[]>([])

  let reduceMotion = $state(false)
  try {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    // Not every webview implements matchMedia (jsdom doesn't); assume motion.
    reduceMotion = false
  }

  // Input, read once a tick. None of it is drawn, so none of it is reactive.
  const targets: [Vec | null, Vec | null] = [null, null]
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- read per tick, never drawn
  const pointers = new Map<number, Side>()
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- read per tick, never drawn
  const keys = new Set<string>()
  let minds: [Mind, Mind] = [FRESH_MIND, FRESH_MIND]

  let table = $state<SVGSVGElement | null>(null)

  const setupStep = $derived(stepFor(setup))
  const over = $derived(isOver(game))
  const difficulty = $derived<Difficulty | null>(
    setup.mode === 'pvc' ? setup.difficulty : null,
  )

  /** The colour side 0 (Player 1, bottom) plays with. */
  const bottomColour = $derived<Colour>(
    roleOf(setup, MARK.rust) === 'first' ? 'rust' : 'teal',
  )

  function colourOf(side: Side): Colour {
    if (side === 0) return bottomColour
    return bottomColour === 'rust' ? 'teal' : 'rust'
  }

  /** The toss winner serves first; Player 1 is always side 0. */
  const firstServer = $derived<Side>(
    setup.call && setup.flip && tossWinner(setup.call, setup.flip) === 'second'
      ? 1
      : 0,
  )

  function nameOf(side: Side): string {
    if (setup.mode === 'pvc') return side === 0 ? 'You' : 'The computer'
    return side === 0 ? 'Player 1' : 'Player 2'
  }

  /** As `nameOf`, but short enough for a tile and with no article. */
  function tileName(side: Side): string {
    return setup.mode === 'pvc' && side === 1 ? 'Computer' : nameOf(side)
  }

  /** The number on each mallet, so nothing depends on colour alone. */
  function badge(side: Side): string {
    if (setup.mode === 'pvc' && side === 1) return 'C'
    return String(side + 1)
  }

  /** "You score" but "Player 1 scores". */
  function verb(side: Side, word: string): string {
    return setup.mode === 'pvc' && side === 0 ? word : `${word}s`
  }

  function serveText(side: Side): string {
    return `${nameOf(side)} ${verb(side, 'serve')} — get ready.`
  }

  const SIDES: readonly Side[] = [0, 1]

  // The number on each mallet is in "Player 1" and "Player 2" already.
  const stats = $derived<Stat[]>([
    ...SIDES.map((side) => ({
      label: `${tileName(side)} (${COLOUR_NAME[colourOf(side)]})`,
      value: game.score[side],
      pulse: true,
    })),
    { label: 'First to', value: game.target },
  ])

  const help = $derived(
    setup.mode === 'pvc'
      ? 'Drag anywhere on the table, or click it and use the arrow keys. Space pauses.'
      : 'Each player drags in their own half. With one mouse, Player 2 uses W A S D and Player 1 the arrow keys. Space pauses.',
  )

  const clock = $derived(shotClock(game))

  /** Which goal mouth is lit after a goal, and whether it shows this tick. */
  function mouthLit(side: Side): boolean {
    if (game.lastGoalInto !== side || !(game.wait > 0 || over)) return false
    if (reduceMotion || over) return true
    return Math.floor(game.tick / FLASH_TICKS) % 2 === 0
  }

  // --- Setup --------------------------------------------------------------

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(level: Difficulty) {
    setup = { ...setup, difficulty: level }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own colour, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    if (next.startingMark) startMatch()
  }

  function chooseColour(colour: Colour) {
    setup = { ...setup, startingMark: MARK[colour] }
    startMatch()
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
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

  // --- Play ---------------------------------------------------------------

  function clearInput() {
    targets[0] = null
    targets[1] = null
    pointers.clear()
    keys.clear()
  }

  function startMatch() {
    game = newGame(matchLength, firstServer)
    minds = [FRESH_MIND, FRESH_MIND]
    trail = []
    paused = false
    clearInput()
    status = serveText(firstServer)
    history.start()
    const serve = `${nameOf(firstServer)} ${verb(firstServer, 'serve')} first`
    history.add('note', serve)
  }

  function playAgain() {
    // Same mode, difficulty, colours, length and first server -- no new toss.
    startMatch()
    table?.focus()
  }

  function isHuman(side: Side): boolean {
    return side === 0 || setup.mode === 'pvp'
  }

  function keyDir(side: Side): Vec {
    const [up, down, left, right] =
      side === 0
        ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
        : ['w', 's', 'a', 'd']
    return {
      x: (keys.has(right) ? 1 : 0) - (keys.has(left) ? 1 : 0),
      y: (keys.has(down) ? 1 : 0) - (keys.has(up) ? 1 : 0),
    }
  }

  function controlFor(side: Side): Control {
    if (!isHuman(side)) {
      if (!difficulty) return IDLE
      const r = computerControl(
        game,
        side,
        difficulty,
        minds[side],
        Math.random,
      )
      minds[side] = r.mind
      return r.control
    }
    const dir = keyDir(side)
    // A key press takes over from a drag, as on the mockup.
    if (dir.x !== 0 || dir.y !== 0) targets[side] = null
    return { target: targets[side], dir }
  }

  /** Turns the rules' events into the status line. Ordinary play is silent. */
  function announce(events: readonly GameEvent[]) {
    const explained = events.some((e) => e.type === 'goal' || e.type === 'foul')
    for (const e of events) {
      switch (e.type) {
        case 'serve':
          // Whoever serves next, the inputs from the last point are void.
          targets[0] = null
          targets[1] = null
          if (!explained) status = serveText(e.side)
          break
        case 'live':
          status = 'Play!'
          break
        case 'goal': {
          const s = `${game.score[0]}–${game.score[1]}`
          const msg = `Goal! ${nameOf(e.scorer)} ${verb(e.scorer, 'score')}. ${s}.`
          status = isOver(game)
            ? msg
            : `${msg} ${nameOf(other(e.scorer))} to serve.`
          break
        }
        case 'foul':
          status =
            `Seven-second foul: ${nameOf(e.side)} held the puck too long. ` +
            `${nameOf(other(e.side))} to serve.`
          break
        case 'win': {
          const a = game.score[e.side]
          const b = game.score[other(e.side)]
          status =
            setup.mode === 'pvc' && e.side === 0
              ? `You win ${a}–${b}!`
              : `${nameOf(e.side)} wins ${a}–${b}!`
          break
        }
      }
    }
  }

  function log(events: readonly GameEvent[]) {
    const wins = (side: Side) => `${nameOf(side)} ${verb(side, 'win')}`
    for (const { side, kind, text } of changesFrom(game, events, wins)) {
      history.add(
        kind,
        text,
        side === null
          ? undefined
          : {
              name: `${tileName(side)} (${COLOUR_NAME[colourOf(side)]})`,
              side: side === 0 ? 'left' : 'right',
            },
      )
    }
  }

  function tick() {
    const result = stepGame(game, [controlFor(0), controlFor(1)])
    game = result.game
    if (result.events.length > 0) {
      announce(result.events)
      log(result.events)
    }
    if (reduceMotion || game.wait > 0) {
      if (trail.length > 0) trail = []
    } else {
      trail = [...trail, { x: game.puck.x, y: game.puck.y }].slice(
        -TRAIL_LENGTH,
      )
    }
  }

  function setPaused(value: boolean) {
    if (over || value === paused) return
    paused = value
    status = value ? 'Paused.' : 'Play on.'
    if (value) keys.clear()
  }

  // The fixed rhythm: 120 steps a second whatever the refresh rate. A slow
  // device shows fewer pictures but never a different game, and a long stall
  // drops the lost time rather than racing to catch up.
  $effect(() => {
    if (setupStep !== 'play') return
    const raf: (cb: (now: number) => void) => number =
      typeof window.requestAnimationFrame === 'function'
        ? (cb) => window.requestAnimationFrame(cb)
        : (cb) => window.setTimeout(() => cb(performance.now()), 16)
    const cancel: (handle: number) => void =
      typeof window.cancelAnimationFrame === 'function'
        ? (h) => window.cancelAnimationFrame(h)
        : (h) => window.clearTimeout(h)

    let last = 0
    let owed = 0
    let handle = 0
    const frame = (now: number) => {
      const elapsed = last ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      if (!paused && !isOver(game)) {
        owed += elapsed
        let n = 0
        while (owed >= DT && n < MAX_CATCH_UP) {
          tick()
          owed -= DT
          n += 1
        }
        if (n === MAX_CATCH_UP) owed = 0
      } else {
        owed = 0
      }
      handle = raf(frame)
    }
    handle = raf(frame)
    return () => cancel(handle)
  })

  // A real-time game that runs while nobody is looking just loses goals.
  function autoPause() {
    if (setupStep === 'play' && !over) setPaused(true)
  }

  function onVisibility() {
    if (document.hidden) autoPause()
  }

  // --- Table input ----------------------------------------------------------

  function toTable(e: PointerEvent): Vec {
    const r = table?.getBoundingClientRect()
    const w = r?.width || WIDTH
    const h = r?.height || LENGTH
    return {
      x: ((e.clientX - (r?.left ?? 0)) / w) * WIDTH,
      y: ((e.clientY - (r?.top ?? 0)) / h) * LENGTH,
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (over) return
    table?.focus()
    const p = toTable(e)
    // Against the computer every touch steers your own mallet. Two players:
    // a touch belongs to the half it started in, wherever it strays.
    const side: Side = setup.mode === 'pvc' || p.y > CENTRE_Y ? 0 : 1
    pointers.set(e.pointerId, side)
    try {
      table?.setPointerCapture(e.pointerId)
    } catch {
      // Capture is a nicety; a drag still works without it.
    }
    targets[side] = p
    e.preventDefault()
  }

  function onPointerMove(e: PointerEvent) {
    const side = pointers.get(e.pointerId)
    if (side === undefined) return
    targets[side] = toTable(e)
  }

  function onPointerUp(e: PointerEvent) {
    pointers.delete(e.pointerId)
  }

  const MOVE_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'w',
    'a',
    's',
    'd',
  ])

  function keyName(e: KeyboardEvent): string {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key
  }

  function onKeyDown(e: KeyboardEvent) {
    const k = keyName(e)
    if (k === ' ' || k === 'p') {
      setPaused(!paused)
      e.preventDefault()
      return
    }
    if (!MOVE_KEYS.has(k)) return
    // W A S D steer the top mallet only when a person holds it.
    if (k.length === 1 && setup.mode !== 'pvp') return
    keys.add(k)
    e.preventDefault()
  }

  function onKeyUp(e: KeyboardEvent) {
    keys.delete(keyName(e))
  }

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

  const COLOURS: readonly Colour[] = ['rust', 'teal']
</script>

<svelte:window onblur={autoPause} />
<svelte:document onvisibilitychange={onVisibility} />

<div class="game">
  {#if setupStep === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
    </div>
    <div class="length" role="group" aria-label="First to">
      <span class="length-label" aria-hidden="true">First to</span>
      {#each MATCH_LENGTHS as n (n)}
        <button
          aria-pressed={matchLength === n}
          aria-label={`First to ${n} goals`}
          onclick={() => (matchLength = n)}>{n}</button
        >
      {/each}
    </div>
  {:else if setupStep === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if setupStep === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} serves first.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if setupStep === 'mark'}
    <h2>{colourChooserLabel}, pick your mallet</h2>
    <div class="choices row">
      {#each COLOURS as colour (colour)}
        <button class="swatch {colour}" onclick={() => chooseColour(colour)}>
          {COLOUR_NAME[colour]}
        </button>
      {/each}
    </div>
  {:else}
    <HudLayout {stats} {history} boardWidth={TILES_ACROSS}>
      {#snippet above()}
        <div class="bar">
          <p class="status" aria-live="polite">{status}</p>
          <button
            class="pause"
            aria-pressed={paused}
            disabled={over}
            onclick={() => setPaused(!paused)}
            >{paused ? 'Resume' : 'Pause'}</button
          >
        </div>
      {/snippet}

      {#snippet surface()}
        <!-- The table is one live control surface, steered by pointer and held
         keys, so it is an `application` that takes focus itself rather than
         a set of buttons. Svelte counts that role as non-interactive. -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <svg
          bind:this={table}
          class="table"
          class:paused
          viewBox={`0 0 ${WIDTH} ${LENGTH}`}
          role="application"
          aria-label="Air hockey table"
          aria-describedby="air-hockey-help"
          tabindex="0"
          onpointerdown={onPointerDown}
          onpointermove={onPointerMove}
          onpointerup={onPointerUp}
          onpointercancel={onPointerUp}
          onkeydown={onKeyDown}
          onkeyup={onKeyUp}
          onblur={() => keys.clear()}
        >
          <rect class="surface" x="0" y="0" width={WIDTH} height={LENGTH} />
          <line class="centre" x1="0" y1={CENTRE_Y} x2={WIDTH} y2={CENTRE_Y} />
          <circle class="centre" cx={WIDTH / 2} cy={CENTRE_Y} r="24" />

          {#each SIDES as side (side)}
            {@const y = side === 0 ? LENGTH - 5 : 0}
            {@const railY = side === 0 ? LENGTH - 1.5 : 1.5}
            <rect
              class="mouth"
              class:lit={mouthLit(side)}
              x={GOAL_LEFT}
              {y}
              width={GOAL_RIGHT - GOAL_LEFT}
              height="5"
            />
            <line
              class="end-rail"
              x1="0"
              y1={railY}
              x2={GOAL_LEFT}
              y2={railY}
            />
            <line
              class="end-rail"
              x1={GOAL_RIGHT}
              y1={railY}
              x2={WIDTH}
              y2={railY}
            />
          {/each}

          {#if clock}
            <text
              class="clock"
              x="170"
              y={clock.side === 0 ? CENTRE_Y + 16 : CENTRE_Y - 16}
              >{clock.seconds} s</text
            >
          {/if}

          {#each trail as t, i (i)}
            <circle
              class="trail"
              cx={t.x}
              cy={t.y}
              r={PUCK_RADIUS * (0.3 + (0.5 * (i + 1)) / trail.length)}
            />
          {/each}

          {#each SIDES as side (side)}
            {@const m = game.mallets[side]}
            <g
              class="mallet side-{side} {colourOf(side)}"
              data-x={m.x}
              data-y={m.y}
            >
              <circle cx={m.x} cy={m.y} r={MALLET_RADIUS} />
              <text x={m.x} y={m.y + 1}>{badge(side)}</text>
            </g>
          {/each}

          <circle
            class="puck"
            cx={game.puck.x}
            cy={game.puck.y}
            r={PUCK_RADIUS}
          />
          <circle
            class="puck-ring"
            cx={game.puck.x}
            cy={game.puck.y}
            r={PUCK_RADIUS * 0.5}
          />
        </svg>
      {/snippet}

      {#snippet below()}
        <p class="help" id="air-hockey-help">{help}</p>

        <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the table never moves when the result appears. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={playAgain}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if setupStep !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  .game {
    --hud-gap: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    color: var(--game-text);
  }

  /* "First to 7" needs less of a narrow row than two names with colours. */
  .game :global(.bar > .hud > :last-child) {
    flex-grow: 0;
    flex-basis: 56px;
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

  .choices button,
  .length button,
  .pause {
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

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .length button:hover,
  .pause:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .length button:active,
  .length button[aria-pressed='true'],
  .pause:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .length {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .length-label {
    font-size: var(--fs-note);
    color: var(--text-muted);
  }

  .length button {
    min-width: 56px;
    min-height: 44px;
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

  /* The colour word carries the meaning; the ring only echoes it. */
  .swatch {
    font-weight: 600;
  }

  .swatch.rust {
    box-shadow: inset 0 0 0 4px var(--game-x);
  }

  .swatch.teal {
    box-shadow: inset 0 0 0 4px var(--game-o);
  }

  .bar {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: min(90vw, 420px);
  }

  .status {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    /* Two lines reserved, so a long foul message never moves the table. */
    min-height: 2.6em;
    display: flex;
    align-items: center;
  }

  .pause {
    flex: none;
    min-width: 96px;
    font-size: 1rem;
  }

  .pause:disabled {
    cursor: default;
    opacity: 1;
    color: var(--text-muted);
  }

  /* The shared board rule, applied to the table's length; its width is
     two-thirds of that. Fixed in both axes, so nothing drawn on it can
     resize it. */
  .table {
    display: block;
    height: min(90vw, 55vh, 420px);
    width: calc(min(90vw, 55vh, 420px) * 2 / 3);
    min-width: 0;
    min-height: 0;
    flex: none;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
    outline-offset: 3px;
  }

  .table:focus-visible {
    outline: 3px solid var(--focus-ring);
  }

  .surface {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 3;
  }

  /* While paused the surface takes a little of the grid colour, mixed rather
     than faded so it reads the same in both palettes. */
  .table.paused .surface {
    fill: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .centre {
    fill: none;
    stroke: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    stroke-width: 2;
    stroke-dasharray: 6 5;
  }

  circle.centre {
    stroke-dasharray: none;
  }

  .mouth {
    fill: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
  }

  .mouth.lit {
    fill: var(--game-win-highlight);
  }

  .end-rail {
    stroke: var(--game-grid);
    stroke-width: 3;
  }

  .clock {
    fill: var(--game-text);
    font-size: 14px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: middle;
  }

  .trail {
    fill: color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
  }

  .mallet circle {
    stroke: var(--game-grid);
    stroke-width: 2;
  }

  .mallet.rust circle {
    fill: var(--game-x);
  }

  .mallet.teal circle {
    fill: var(--game-o);
  }

  .mallet text {
    fill: var(--game-bg);
    font-size: 13px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: middle;
  }

  .puck {
    fill: var(--game-text);
  }

  .puck-ring {
    fill: none;
    stroke: var(--game-bg);
    stroke-width: 1.5;
  }

  .help {
    margin: 0;
    max-width: min(90vw, 420px);
    font-size: 0.8125rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* At the smallest windows the rows close up, to make room for the tiles. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 8px;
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

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .length button,
    .pause {
      transition: none;
    }
  }
</style>
