import { describe, expect, it } from 'vitest'
import { HOLES } from './course'
import { currentPlayer, PICKUP_SCORE } from './game'
import { miniGolf, MAX_WAIT, replayStart, type OnlineState } from './net'
import { rollFrame, simulate } from './physics'

const rng0 = () => 0
const UP = -Math.PI / 2

/** The softest straight-up stroke that holes out from the first tee. */
function holingPower(): number {
  const hole = HOLES[0]
  for (let p = 0; p <= 1; p += 0.005) {
    if (simulate(hole, hole.tee, UP, p, 0).outcome === 'holed') return p
  }
  throw new Error('no holing power on hole 1')
}
const ACE = holingPower()
/** Straight into the side wall, softly: never holes. */
const MISS = { type: 'shot', angle: 0, power: 0.1, wait: 0 }

function start(players = 2, course = 'quick'): OnlineState {
  // rng0 draws the order 1, 0 for two players.
  return miniGolf.init(players, rng0, { course })
}

function shoot(
  state: OnlineState,
  action: unknown = { type: 'shot', angle: UP, power: ACE, wait: 0 },
): OnlineState {
  const player = currentPlayer(state.game)
  const next = miniGolf.apply(state, player, action, rng0)
  if (!next) throw new Error(`player ${player} couldn't shoot`)
  return next
}

describe('online Mini Golf', () => {
  it('seats one to four and offers the course as an option', () => {
    expect(miniGolf.seats).toEqual({ min: 1, max: 4 })
    expect(miniGolf.options?.[0].choices.map((c) => c.id)).toEqual([
      'full',
      'quick',
    ])
    expect(start(2, 'quick').game.holes).toEqual([0, 1, 2])
    expect(start(2, 'full').game.holes).toHaveLength(9)
    expect(start(3).game.order).toHaveLength(3)
  })

  it('lets only the player to play strike', () => {
    const state = start()
    const up = currentPlayer(state.game)
    expect(miniGolf.toAct(state)).toEqual([up])
    expect(miniGolf.apply(state, 1 - up, MISS, rng0)).toBeNull()
    expect(miniGolf.apply(state, up, MISS, rng0)).not.toBeNull()
  })

  it('rejects malformed and out-of-range strokes', () => {
    const state = start()
    const up = currentPlayer(state.game)
    for (const action of [
      null,
      'shot',
      42,
      { type: 'putt', angle: 0, power: 0.5, wait: 0 },
      { type: 'shot' },
      { type: 'shot', angle: 0, power: 0.5 },
      { type: 'shot', angle: '0', power: 0.5, wait: 0 },
      { type: 'shot', angle: NaN, power: 0.5, wait: 0 },
      { type: 'shot', angle: Infinity, power: 0.5, wait: 0 },
      { type: 'shot', angle: 1e9, power: 0.5, wait: 0 },
      { type: 'shot', angle: 0, power: -0.1, wait: 0 },
      { type: 'shot', angle: 0, power: 1.5, wait: 0 },
      { type: 'shot', angle: 0, power: NaN, wait: 0 },
      { type: 'shot', angle: 0, power: 0.5, wait: -1 },
      { type: 'shot', angle: 0, power: 0.5, wait: 1.5 },
      { type: 'shot', angle: 0, power: 0.5, wait: MAX_WAIT + 1 },
      { type: 'again' },
    ]) {
      expect(
        miniGolf.apply(state, up, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('plays a stroke to rest and records it for replay', () => {
    const state = start()
    const up = currentPlayer(state.game)
    const next = shoot(state, MISS)
    expect(next.seq).toBe(1)
    expect(next.game.phase).toBe('aim')
    expect(next.game.strokes).toBe(1)
    // Still the same player's ball until it drops.
    expect(currentPlayer(next.game)).toBe(up)
    const [shot] = next.shots
    expect(shot).toMatchObject({
      seq: 1,
      player: up,
      holeId: 0,
      from: HOLES[0].tee,
      frame: 0,
      stroke: 1,
    })

    // Replaying the record with the same physics ends where the host's ball
    // came to rest.
    const frame = replayStart(shot)
    let f = frame.frame
    let ball = frame.ball
    for (let i = 0; i < 10_000; i++) {
      const r = rollFrame(HOLES[shot.holeId], ball, f++)
      ball = r.ball
      if (r.outcome) break
    }
    expect(ball.x).toBeCloseTo(next.game.ball.x, 0)
    expect(ball.y).toBeCloseTo(next.game.ball.y, 0)
  })

  it('places the gates by how long the player waited', () => {
    const state = start()
    const next = shoot(state, { ...MISS, wait: 240 })
    expect(next.shots[0].frame).toBe(240)
    expect(next.game.frame).toBeGreaterThan(240)
  })

  it('scores a holed ball and passes the turn', () => {
    const state = start()
    const first = currentPlayer(state.game)
    const next = shoot(state)
    expect(next.shots[0].events).toContainEqual(
      expect.objectContaining({ kind: 'holed', player: first, score: 1 }),
    )
    expect(next.game.scores[first][0]).toBe(1)
    expect(currentPlayer(next.game)).not.toBe(first)
  })

  it('picks up after six strokes', () => {
    let state = start(1)
    for (let i = 0; i < 6; i++) state = shoot(state, MISS)
    expect(state.game.scores[0][0]).toBe(PICKUP_SCORE)
    expect(state.game.hole).toBe(1)
  })

  it('keeps only the latest strokes', () => {
    let state = start(1)
    for (let i = 0; i < 12 && state.game.phase !== 'over'; i++) {
      state = shoot(state, MISS)
    }
    expect(state.shots.length).toBeLessThanOrEqual(8)
    expect(state.shots.at(-1)!.seq).toBe(state.seq)
  })

  it('ends the round, then lets anyone seated start another', () => {
    // Pick up on every hole of a one-player quick round.
    let state = start(1)
    while (state.game.phase !== 'over') state = shoot(state, MISS)
    expect(state.game.scores[0]).toEqual([7, 7, 7])
    expect(miniGolf.toAct(state)).toEqual([0])
    expect(miniGolf.apply(state, 0, MISS, rng0)).toBeNull()

    const again = miniGolf.apply(state, 0, { type: 'again' }, rng0)!
    expect(again.game.phase).toBe('aim')
    expect(again.game.hole).toBe(0)
    expect(again.game.scores[0]).toEqual([null, null, null])
    expect(again.shots).toEqual([])
    expect(again.seq).toBe(state.seq)
  })

  it('has every computer level play a stroke the host accepts', () => {
    for (const level of miniGolf.computer!.difficulties) {
      const state = start()
      const up = currentPlayer(state.game)
      const action = miniGolf.computer!.choose(state, up, level.id, rng0)
      expect(action, level.id).toMatchObject({ type: 'shot' })
      expect(miniGolf.apply(state, up, action, rng0), level.id).not.toBeNull()
    }
  })

  it('has the computer wait while the round is over', () => {
    let state = start(1)
    while (state.game.phase !== 'over') state = shoot(state, MISS)
    expect(miniGolf.computer!.choose(state, 0, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher everything, as plain data', () => {
    const state = shoot(start())
    const view = miniGolf.view(state, null)
    expect(view).toEqual(miniGolf.view(state, 0))
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
