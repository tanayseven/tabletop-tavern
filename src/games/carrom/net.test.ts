import { describe, expect, it } from 'vitest'
import { LINED_UP, parked, QUEEN_ON_SPOT } from './fixtures'
import {
  advance,
  angleTo,
  BASE_Y,
  CENTRE,
  gameOf,
  MATCH_BOARDS,
  newMatch,
  onBoard,
  runToRest,
  strike,
  type Game,
} from './game'
import { carrom, replayStart, SHOTS_KEPT, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99
const steady = () => 0.5

const BREAK = { type: 'shot', x: CENTRE, angle: 0, power: 85 }

/** Player 0 won the toss and took White, so breaks. */
function started(colour: 'W' | 'B' = 'W'): OnlineState {
  const state = carrom.init(2, rng0, {})
  return carrom.apply(state, 0, { type: 'colour', colour }, rng0)!
}

function withGame(game: Game): OnlineState {
  return { ...started(), game }
}

/** A board one white coin from the end: White on seat 0, the queen covered. */
function lastWhite(): Game {
  return gameOf({
    pieces: [['W', ...LINED_UP], ...parked(0, 5)],
    queen: { state: 'covered', by: 0 },
    turn: 0,
  })
}

/** The design doc's straight shot: from x 200 at the lined-up coin, into the top-left pocket. */
const POT_LAST = {
  type: 'shot',
  x: 200,
  angle: Math.round(angleTo(0, 200, LINED_UP[0], LINED_UP[1]) * 10) / 10,
  power: 30,
}

describe('online Carrom', () => {
  it('lets only the toss winner pick a colour, and White breaks', () => {
    const state = carrom.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(carrom.toAct(state)).toEqual([1])
    expect(carrom.apply(state, 0, { type: 'colour', colour: 'W' }, rng0)).toBe(
      null,
    )
    expect(carrom.apply(state, 1, BREAK, rng0)).toBeNull()

    const black = carrom.apply(state, 1, { type: 'colour', colour: 'B' }, rng0)!
    expect(black.started).toBe(true)
    expect(black.game.colour).toEqual(['W', 'B'])
    expect(carrom.toAct(black)).toEqual([0])
    expect(
      carrom.apply(black, 1, { type: 'colour', colour: 'W' }, rng0),
    ).toBeNull()
  })

  it('plays a stroke out to rest and records it for replay', () => {
    const state = started()
    const next = carrom.apply(state, 0, BREAK, rng0)!
    expect(next.seq).toBe(1)
    expect(next.game.stroke).toBeNull()
    expect(next.game.strokes).toBe(1)
    expect(next.game.breakDone).toBe(true)
    expect(next.shots).toEqual([
      {
        seq: 1,
        player: 0,
        shot: { x: CENTRE, angle: 0, power: 85 },
        pieces: state.game.pieces,
      },
    ])
    expect(next.game).toEqual(
      runToRest(strike(state.game, { x: CENTRE, angle: 0, power: 85 })),
    )
  })

  it('replays a record frame by frame to the same position', () => {
    const state = started()
    const next = carrom.apply(state, 0, BREAK, rng0)!
    let game = replayStart(next.game, next.shots[0])
    expect(game.stroke).not.toBeNull()
    while (game.stroke) game = advance(game)
    expect(game.pieces).toEqual(next.game.pieces)
  })

  it('refuses strokes out of turn', () => {
    const state = started()
    expect(carrom.apply(state, 1, BREAK, rng0)).toBeNull()
    expect(carrom.apply(state, 2, BREAK, rng0)).toBeNull()
  })

  it('rejects malformed and out-of-range strokes', () => {
    const state = started()
    for (const action of [
      null,
      'shot',
      42,
      { type: 'shot' },
      { type: 'shot', x: CENTRE, angle: 0 },
      { type: 'shot', x: '370', angle: 0, power: 50 },
      { type: 'shot', x: NaN, angle: 0, power: 50 },
      { type: 'shot', x: CENTRE, angle: Infinity, power: 50 },
      { type: 'shot', x: 100, angle: 0, power: 50 },
      { type: 'shot', x: 600, angle: 0, power: 50 },
      { type: 'shot', x: CENTRE, angle: 86, power: 50 },
      { type: 'shot', x: CENTRE, angle: -90, power: 50 },
      { type: 'shot', x: CENTRE, angle: 0, power: 0 },
      { type: 'shot', x: CENTRE, angle: 0, power: 101 },
      { type: 'colour', colour: 'W' },
      { type: 'colour', colour: 'red' },
      { type: 'next' },
      { type: 'jump' },
    ]) {
      expect(
        carrom.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('refuses a striker placed on a coin', () => {
    const state = withGame(
      gameOf({
        pieces: [['W', 300, BASE_Y[0]], ...parked(8, 9), QUEEN_ON_SPOT],
      }),
    )
    expect(
      carrom.apply(
        state,
        0,
        { type: 'shot', x: 300, angle: 0, power: 50 },
        rng0,
      ),
    ).toBeNull()
  })

  it('passes the turn after a stroke that pockets nothing', () => {
    const state = withGame(
      gameOf({ pieces: [...parked(9, 9), QUEEN_ON_SPOT], turn: 0 }),
    )
    const next = carrom.apply(
      state,
      0,
      { type: 'shot', x: 200, angle: 0, power: 1 },
      rng0,
    )!
    expect(next.game.turn).toBe(1)
    expect(carrom.toAct(next)).toEqual([1])
  })

  it('scores a won board and waits for either player to go on', () => {
    const state = withGame(lastWhite())
    const won = carrom.apply(state, 0, POT_LAST, rng0)!
    expect(onBoard(won.game, 'W')).toBe(0)
    expect(won.game.boardOver).toEqual({ winner: 0, points: 8 })
    expect(won.game.scores).toEqual([8, 0])
    expect(carrom.toAct(won)).toEqual([0, 1])
    expect(carrom.apply(won, 1, POT_LAST, rng0)).toBeNull()
    expect(carrom.computer!.choose(won, 1, 'hard', rng0)).toBeNull()

    const next = carrom.apply(won, 1, { type: 'next' }, rng0)!
    expect(next.game.boardNo).toBe(2)
    expect(next.game.scores).toEqual([8, 0])
    expect(next.game.turn).toBe(1)
    expect(next.shots).toEqual([])
    expect(next.seq).toBe(won.seq)
  })

  it('ends the match, and Play Again starts a fresh one', () => {
    const state = withGame({
      ...lastWhite(),
      boardNo: MATCH_BOARDS,
      scores: [20, 3],
    })
    const won = carrom.apply(state, 0, POT_LAST, rng0)!
    expect(won.game.matchOver).toEqual({ winner: 0, afterEight: false })
    const again = carrom.apply(won, 0, { type: 'next' }, rng0)!
    expect(again.game).toEqual(newMatch(won.game.firstBreaker))
  })

  it('has the computer pick White and take strokes the host accepts', () => {
    const fresh = carrom.init(2, rng1, {})
    const colour = carrom.computer!.choose(fresh, 1, 'easy', steady)
    expect(colour).toEqual({ type: 'colour', colour: 'W' })
    let state = carrom.apply(fresh, 1, colour, steady)!
    expect(carrom.toAct(state)).toEqual([1])

    for (const level of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      const action = carrom.computer!.choose(state, 1, level, steady)
      expect(action).toMatchObject({ type: 'shot' })
      expect(carrom.apply(state, 1, action, steady), level).not.toBeNull()
    }
    // A few strokes in a row, whoever is due.
    for (let i = 0; i < 6; i++) {
      const due = carrom.toAct(state)[0]
      const action = carrom.computer!.choose(state, due, 'medium', steady)
      state = carrom.apply(state, due, action, steady)!
      expect(state).not.toBeNull()
    }
  })

  it('keeps only the latest strokes for replay', () => {
    let state = withGame(
      gameOf({ pieces: [...parked(9, 9), QUEEN_ON_SPOT], turn: 0 }),
    )
    for (let i = 0; i < SHOTS_KEPT + 3; i++) {
      const due = carrom.toAct(state)[0]
      state = carrom.apply(
        state,
        due,
        { type: 'shot', x: 200, angle: 0, power: 1 },
        rng0,
      )!
    }
    expect(state.seq).toBe(SHOTS_KEPT + 3)
    expect(state.shots).toHaveLength(SHOTS_KEPT)
    expect(state.shots[0].seq).toBe(4)
  })

  it('shows watchers the whole board, as JSON', () => {
    const state = carrom.apply(started(), 0, BREAK, rng0)!
    const view = carrom.view(state, null)
    expect(view).toEqual(carrom.view(state, 0))
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
