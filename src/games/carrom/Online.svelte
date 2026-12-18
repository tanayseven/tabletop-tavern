<!--
  Carrom's online screen. The host's view is the truth; this screen keeps only
  the stroke being lined up (position, aim, power) until Strike sends it. Each
  stroke the host plays arrives as a record of the pieces it started from,
  which this screen replays with the game's own movement before showing the
  host's result.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import CarromBoard from './CarromBoard.svelte'
  import ShotControls from './ShotControls.svelte'
  import {
    advance,
    canPlace,
    CENTRE,
    FRAME,
    isIdle,
    type Colour,
    type Game,
    type Seat,
    type Shot,
  } from './game'
  import {
    isBoardOver,
    replayStart,
    type OnlineState,
    type ShotRecord,
  } from './net'
  import { aimWords, matchText, piecesText, statusText } from './text'

  let { view, you, players, act }: OnlineProps<OnlineState> = $props()

  /** After a stall (a hidden tab) catch up at most this much at once. */
  const MAX_CATCH_UP_S = 0.1

  let shot = $state<Shot>({ x: CENTRE, angle: 0, power: 50 })
  /** Strike was pressed; wait for the host before allowing another. */
  let sent = $state(false)

  /** Changes whenever the position to play from does. */
  const positionKey = $derived(
    `${view.started ? 1 : 0}|${view.seq}|${view.game.boardNo}|${view.game.strokes}`,
  )
  let lastKey = ''
  $effect.pre(() => {
    if (positionKey === lastKey) return
    lastKey = positionKey
    sent = false
  })

  // --- Replaying strokes ---------------------------------------------------

  /** The newest stroke already shown; history from before mounting isn't replayed. */
  // svelte-ignore state_referenced_locally
  let lastSeen = view.seq
  let queue: ShotRecord[] = []
  let replay = $state.raw<Game | null>(null)
  let frame = 0
  let lastTime: number | null = null
  let carry = 0

  function reducedMotion(): boolean {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  $effect(() => {
    const fresh = view.shots.filter((s) => s.seq > lastSeen)
    if (!fresh.length) {
      // A new match or board drops the records; stop any stale replay.
      if (view.shots.length === 0 && replay) stop()
      return
    }
    lastSeen = fresh[fresh.length - 1].seq
    if (reducedMotion()) return
    queue.push(...fresh)
    if (!replay) next()
  })

  function stop() {
    queue = []
    replay = null
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }

  function next() {
    const record = queue.shift()
    if (!record) {
      replay = null
      return
    }
    replay = replayStart(view.game, record)
    lastTime = null
    carry = 0
    frame = requestAnimationFrame(tick)
  }

  function tick(time: number) {
    frame = 0
    if (!replay) return
    const dt =
      lastTime === null ? 0 : Math.min(MAX_CATCH_UP_S, (time - lastTime) / 1000)
    lastTime = time
    carry += dt
    let g = replay
    while (carry >= FRAME && g.stroke) {
      carry -= FRAME
      g = advance(g)
    }
    if (!g.stroke) {
      next()
      return
    }
    replay = g
    frame = requestAnimationFrame(tick)
  }

  $effect(() => () => {
    if (frame) cancelAnimationFrame(frame)
  })

  // --- Who's who -----------------------------------------------------------

  const nameOf = (seat: Seat) =>
    seat === you ? 'You' : (players[seat]?.name ?? `Player ${seat + 1}`)

  const rolling = $derived(replay !== null)
  const game = $derived(replay ?? view.game)
  const over = $derived(isBoardOver(view))
  const myTurn = $derived(
    you !== null && view.started && isIdle(view.game) && view.game.turn === you,
  )
  const canAct = $derived(myTurn && !rolling && !sent)
  const placeOk = $derived(canPlace(view.game, shot.x))
  const choosing = $derived(!view.started)

  const turnText = $derived.by(() => {
    if (choosing) {
      return view.tossWinner === you
        ? 'You won the toss: pick your colour'
        : `${nameOf(view.tossWinner)} won the toss and is picking a colour`
    }
    if (rolling) return 'Pieces moving…'
    if (over) return view.game.matchOver ? 'Match over' : 'Board over'
    if (myTurn) return sent ? 'Stroke sent…' : 'Your turn'
    return `${nameOf(view.game.turn)}'s turn`
  })

  const status = $derived(
    choosing
      ? 'White breaks the first board.'
      : statusText(game, nameOf, {
          thinking: false,
          blocked: canAct && !placeOk,
        }),
  )
  const matchLine = $derived(matchText(view.game, nameOf))
  const piecesLine = $derived(view.started ? piecesText(view.game, nameOf) : '')

  const boardLabel = $derived(
    `Carrom board. ${piecesLine}. Striker on the ${
      view.game.turn === 0 ? 'bottom' : 'top'
    } baseline, aim ${aimWords(shot.angle)}.`,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived.by(() => {
    if (over) return null
    const due = choosing ? view.tossWinner : view.game.turn
    const p = players[due]
    return p && !p.connected ? p : null
  })

  // --- Actions -------------------------------------------------------------

  function strikeNow() {
    if (!canAct || !placeOk) return
    sent = true
    act({ type: 'shot', ...shot })
  }

  function chooseColour(colour: Colour) {
    act({ type: 'colour', colour })
  }

  function goOn() {
    act({ type: 'next' })
    shot = { x: CENTRE, angle: 0, power: shot.power }
  }
</script>

<div class="game">
  <p class="turn" aria-live="polite">{turnText}</p>

  <CarromBoard
    {game}
    bind:shot
    {canAct}
    {placeOk}
    showAim={canAct}
    label={boardLabel}
  />

  <p class="status" aria-live="polite">{rolling ? '' : status}</p>

  <div class="score">
    <p class="match">{matchLine}</p>
    <p>{piecesLine}</p>
  </div>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- The colour choice, the shot controls and the end-of-board row share one
       grid cell, so the board never moves when one replaces another. -->
  <div class="dock">
    <div
      class="choices row"
      class:hidden={!choosing || view.tossWinner !== you}
      inert={!choosing || view.tossWinner !== you}
    >
      <button onclick={() => chooseColour('W')}>White (breaks)</button>
      <button onclick={() => chooseColour('B')}>Black</button>
    </div>

    <div
      class="controls"
      class:hidden={choosing || over}
      inert={choosing || over}
    >
      <ShotControls bind:shot {canAct} {placeOk} onstrike={strikeNow} />
    </div>

    <div
      class="choices row"
      class:hidden={!over || you === null || rolling}
      inert={!over || you === null || rolling}
    >
      <button onclick={goOn}>
        {view.game.matchOver ? 'Play Again' : 'Next board'}
      </button>
    </div>
  </div>
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    --board-size: min(90vw, 50vh, 420px);
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  .turn {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  /* Fixed heights below the board: the column is centred, so anything that
     grows here would shunt the board upwards. */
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

  .hint {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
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

  .controls {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .choices {
    display: flex;
    justify-content: center;
    gap: 12px;
  }

  .choices button {
    flex: 1;
    padding: 6px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
