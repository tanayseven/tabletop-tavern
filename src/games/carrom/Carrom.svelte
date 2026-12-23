<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { DIFFICULTIES, makePlanner } from './ai'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { boardText, strokeChanges } from './history'
  import type { Stat } from '../shared/hud/stat'
  import CarromBoard from './CarromBoard.svelte'
  import ShotControls from './ShotControls.svelte'
  import {
    advance,
    canPlace,
    CENTRE,
    FRAME,
    isIdle,
    MATCH_BOARDS,
    newMatch,
    nextBoard,
    onBoard,
    runToRest,
    strike,
    type Colour,
    type Game,
    type Seat,
    type Shot,
  } from './game'
  import { aimWords, piecesText, queenText, seatName, statusText } from './text'

  /** Before the computer starts thinking, and how long it shows its aim. */
  const COMPUTER_PAUSE_MS = 250
  const COMPUTER_AIM_MS = 700
  /** Trial strokes the computer plays out between screen updates. */
  const TRIALS_PER_SLICE = 6
  /** After a stall (a hidden tab) catch up at most this much at once. */
  const MAX_CATCH_UP_S = 0.1

  /**
   * Above the board, the tiles and the History button take the window's width
   * rather than the board's, to fit each name with its colour. Beside it
   * `--hud-row` is 0px, and they stand against the board itself.
   */
  const TILES_ACROSS =
    'min(90vw, 420px, calc(min(90vw, 55vh, 420px) + var(--hud-row) * 3))'

  // The shared setup flow speaks in marks. Here the mark the toss winner picks
  // is a colour: X stands for White, which breaks first.
  const MARK_OF: Record<Colour, Player> = { W: 'X', B: 'O' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw: a game is immutable and replaced every frame, so deep reactivity
  // would only add proxies to the movement and the computer's trial strokes.
  let game = $state.raw<Game>(newMatch())
  const history = createHistory()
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
  const piecesLine = $derived(piecesText(game, nameOf))

  const queenLine = $derived(queenText(game, nameOf))
  const stats = $derived<Stat[]>([
    ...([0, 1] as const).map((seat) => ({
      label: seatName(game, seat, nameOf),
      value: game.scores[seat],
      unit: 'pts',
      detail: `${onBoard(game, game.colour[seat])} left`,
      active: !boardOver && game.turn === seat,
      pulse: true,
    })),
    {
      label: 'Board',
      // A ninth board only ever settles a match level after eight.
      value:
        game.boardNo > MATCH_BOARDS
          ? game.boardNo
          : `${game.boardNo}/${MATCH_BOARDS}`,
    },
  ])

  const boardLabel = $derived(
    `Carrom board. ${piecesLine}. Striker on the ${
      game.turn === 0 ? 'bottom' : 'top'
    } baseline, aim ${aimWords(shot.angle)}.`,
  )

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
    history.start()
    shot = { x: CENTRE, angle: 0, power: 50 }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer always takes White when it wins the toss, so the side
    // screen is skipped for it.
    const next = withToss(setup, c, flip, () => MARK_OF.W)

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
    if (instant) settle(runToRest(struck))
    else game = struck
  }

  /** Every stroke ends here, once, when its last piece has stopped. */
  function settle(next: Game) {
    game = next
    for (const { seat, kind, text } of strokeChanges(next, nameOf)) {
      history.add(
        kind,
        text,
        seat === null
          ? undefined
          : {
              name: seatName(next, seat, nameOf),
              side: seat === 0 ? 'left' : 'right',
            },
      )
    }
  }

  function strikeNow() {
    if (!canAct) return
    play({ ...shot })
  }

  function onNextBoard() {
    if (game.matchOver) startMatch(setup)
    else {
      game = nextBoard(game)
      history.add('note', boardText(game))
    }
    shot = { x: CENTRE, angle: 0, power: shot.power }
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
      if (next.stroke) {
        game = next
        raf = requestAnimationFrame(tick)
      } else settle(next)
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
</script>

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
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
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} chooses a colour.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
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
    <HudLayout {stats} {history} boardWidth={TILES_ACROSS}>
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>
      {/snippet}

      {#snippet surface()}
        <CarromBoard
          {game}
          bind:shot
          {canAct}
          {placeOk}
          showAim={!computerTurn || showingAim}
          label={boardLabel}
        />
      {/snippet}

      {#snippet below()}
        <p class="queen">{queenLine}</p>

        <!-- The shot controls and the end-of-board row share one grid cell, so
         the row's space is always reserved and the board never moves when it
         appears. Only one of them is ever visible; the other is inert. -->
        <div class="dock">
          <div class="controls" class:hidden={boardOver} inert={boardOver}>
            <ShotControls bind:shot {canAct} {placeOk} onstrike={strikeNow}>
              {#snippet extra()}
                <label class="check">
                  <input type="checkbox" bind:checked={instant} />
                  <span>Instant result</span>
                </label>
              {/snippet}
            </ShotControls>
          </div>

          <div
            class="choices row endgame"
            class:hidden={!boardOver}
            inert={!boardOver}
          >
            <button onclick={onNextBoard}>
              {game.matchOver ? 'Play Again' : 'Next board'}
            </button>
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens. The pre-game screens stay on the
     shell tokens; the board takes the --game-* set through local roles. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    --board-size: min(90vw, 55vh, 420px);
    --hud-gap: 6px;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  /* "Board 1/8" needs less of a narrow row than two names with colours. */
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

  /* Fixed heights around the board: the column is centred, so anything that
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

  .queen {
    margin: 0;
    width: var(--board-size);
    font-size: 0.75rem;
    line-height: 1.3;
    min-height: 1.3em;
    color: var(--text-muted);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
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

  .check {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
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

  /* At the smallest windows the rows close up, to make room for the tiles. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 3px;
    }

    .status {
      height: calc(3 * 1.15em);
      font-size: 0.8125rem;
      line-height: 1.15;
    }

    .queen {
      min-height: 0;
      line-height: 1.1;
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
    .choices button {
      transition: none;
    }
  }
</style>
