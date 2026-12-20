import { describe, expect, it } from 'vitest'
import {
  callPocket,
  canPlace,
  canShoot,
  groupOf,
  groupsText,
  mustCall,
  newRack,
  placeCue,
  placeProblem,
  reportText,
  resolve,
  STALEMATE_SHOTS,
  statusText,
  turnText,
  type Game,
} from './game'
import {
  BACK_CORNER_SLOTS,
  BALL_DIAMETER,
  BALL_RADIUS,
  EIGHT_SLOT,
  FOOT_SPOT,
  HEAD_STRING,
  rackSlots,
  runToRest,
  step,
  strike,
  unit,
} from './table'
import { dropped, layout, park, shoot, SOLIDS } from './testing'
import { seededRng } from '../shared/random'

const NAMES = ['Player 1', 'Player 2'] as const
const R = BALL_RADIUS

/** The opening rack with the cue ball moved to `x` on the head spot's line. */
function breakFrom(x: number, breaker: 0 | 1 = 0): Game {
  return placeCue(newRack(breaker, seededRng(1)), x, 87.5)
}

/** Breaks from `x`, aiming `off` inches to the side of the foot spot. */
function breakShot(x: number, off: number, power: number) {
  return shoot(breakFrom(x), [25 + off, 25], power)
}

describe('the rack', () => {
  it('puts the 8 in the middle of the third row', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const slot = rackSlots()[EIGHT_SLOT]
      const eight = newRack(0, seededRng(seed)).balls[8]
      expect(eight).toMatchObject({ x: slot.x, y: slot.y, down: false })
    }
  })

  it('puts one solid and one stripe in the back corners', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const game = newRack(0, seededRng(seed))
      const corners = BACK_CORNER_SLOTS.map((i) => rackSlots()[i])
      const groups = corners.map((c) => {
        const ball = game.balls.find((b) => b.x === c.x && b.y === c.y)!
        return groupOf(ball.id)
      })
      expect(groups.sort()).toEqual(['solids', 'stripes'])
    }
  })

  it('has its apex on the foot spot and every ball on the table', () => {
    const game = newRack(0, seededRng(3))
    expect(game.balls).toHaveLength(16)
    expect(game.balls.every((b) => !b.down)).toBe(true)
    expect(
      game.balls.some((b) => b.x === FOOT_SPOT.x && b.y === FOOT_SPOT.y),
    ).toBe(true)
  })

  it('lets the chosen breaker break', () => {
    const game = newRack(1)
    expect(game).toMatchObject({ turn: 1, breaker: 1, isBreak: true })
    expect(turnText(game, NAMES)).toMatch(/^Player 2 to break/)
  })
})

describe('the break', () => {
  it('only lets the cue ball go behind the head string', () => {
    const game = newRack(0, seededRng(1))
    expect(game.inHand).toBe('kitchen')
    expect(placeProblem(game, 25, HEAD_STRING - 5)).toBe('kitchen')
    expect(placeCue(game, 25, HEAD_STRING - 5)).toBe(game)
    expect(placeCue(game, 12, 90).balls[0]).toMatchObject({ x: 12, y: 90 })
  })

  it('a legal break that drops a ball: the breaker shoots again, table open', () => {
    const { game, shot } = breakShot(10, -0.5, 100)
    const ids = dropped(shot)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).not.toContain(0)
    expect(ids).not.toContain(8)
    expect(game).toMatchObject({ isBreak: false, turn: 0, groups: null })
    expect(game.report?.foul).toBeNull()
    expect(reportText(game, NAMES)).toMatch(/shoots again/)
  })

  it('a legal break that drops nothing: the turn passes, table open', () => {
    const { game, shot } = breakShot(10, -2.5, 70)
    expect(shot.drops).toHaveLength(0)
    expect(shot.cushioned.length).toBeGreaterThanOrEqual(4)
    expect(game).toMatchObject({
      isBreak: false,
      turn: 1,
      groups: null,
      inHand: null,
    })
  })

  it('a break that drops nothing and reaches too few cushions is racked again', () => {
    const { game, shot } = breakShot(10, -3, 40)
    expect(shot.drops).toHaveLength(0)
    expect(shot.cushioned.length).toBeLessThan(4)
    expect(game.report?.kind).toBe('illegal-break')
    expect(game).toMatchObject({ isBreak: true, turn: 1, breaker: 1 })
    expect(game.balls.every((b) => !b.down)).toBe(true)
  })

  it('a scratch on the break is a foul, with the cue ball behind the head string', () => {
    const { game, shot } = breakShot(10, -3, 100)
    const ids = dropped(shot)
    expect(ids).toContain(0)
    const objects = ids.filter((id) => id !== 0)
    expect(objects.length).toBeGreaterThan(0)
    for (const id of objects) expect(game.balls[id].down).toBe(true)
    expect(game).toMatchObject({
      turn: 1,
      inHand: 'kitchen',
      kitchenRule: true,
      groups: null,
    })
    expect(game.balls[0].down).toBe(false)
    expect(game.balls[0].y).toBeGreaterThanOrEqual(HEAD_STRING)
  })

  it('puts the 8 back on the foot spot when it drops on the break', () => {
    const { game, shot } = breakShot(18, -1.5, 100)
    expect(dropped(shot)).toEqual([8])
    expect(game.over).toBeNull()
    expect(game.balls[8]).toMatchObject({ x: FOOT_SPOT.x, down: false })
    expect(game).toMatchObject({ turn: 0, groups: null })
    expect(game.report?.eightRespotted).toBe(true)
  })

  it('after a break scratch, hitting a ball behind the head string first is a foul', () => {
    const before = layout({
      cue: [25, 92],
      balls: {
        3: [25, 80],
        12: [25, 40],
        6: [10, 20],
        14: [40, 30],
        8: [40, 12],
        ...park([1, 4, 7, 9, 10, 15]),
      },
      turn: 1,
      inHand: 'kitchen',
      kitchenRule: true,
    })
    const { game } = shoot(before, [25, 80], 30)
    expect(game.report?.foul).toBe('behind-head-string')
    expect(game).toMatchObject({ turn: 0, inHand: 'anywhere' })
  })
})

describe('the open table and choosing groups', () => {
  it('hitting the 8 first on an open table is a foul', () => {
    const before = layout({
      cue: [25, 70],
      balls: {
        8: [25, 50],
        2: [10, 20],
        12: [40, 20],
        6: [15, 85],
        ...park([1, 4, 7, 9, 10, 15]),
      },
    })
    const { game } = shoot(before, [25, 50], 25)
    expect(game.report?.foul).toBe('eight-first-on-open-table')
    expect(game.over).toBeNull()
    expect(game.balls[8].down).toBe(false)
    expect(game.turn).toBe(1)
  })

  it('dropping a solid on an open table gives the shooter solids', () => {
    const before = layout({
      cue: [30, 20],
      balls: {
        3: [44, 6],
        12: [40, 60],
        5: [10, 80],
        14: [8, 40],
        8: [44, 88],
        ...park([1, 4, 7, 9, 10, 15]),
      },
    })
    const { game, shot } = shoot(before, [44, 6], 35)
    expect(dropped(shot)).toEqual([3])
    expect(game.groups).toEqual(['solids', 'stripes'])
    expect(game.turn).toBe(0)
  })

  it('the first ball to drop decides the groups, not the first ball hit', () => {
    const before = layout({
      cue: [25, 63],
      balls: {
        3: [25 - R - 0.01, 38],
        11: [25 + R + 0.01, 38],
        12: [40, 90],
        8: [10, 88],
        ...park([1, 4, 7, 9, 10, 15]),
      },
    })
    const { game, shot } = shoot(before, [24.7, 38], 70)
    expect(shot.drops.length).toBeGreaterThanOrEqual(2)
    const first = shot.drops[0].id
    expect(groupOf(first)).not.toBe(groupOf(shot.firstHit!))
    expect(game.groups?.[0]).toBe(groupOf(first))
    expect(game.turn).toBe(0)
  })

  it('a foul on an open table leaves it open', () => {
    const before = layout({
      cue: [24, 32],
      balls: { 3: [31, 6], 13: [25, 50], 8: [44, 88], ...park([1, 4, 7, 9]) },
    })
    const { game, shot } = shoot(before, [32.207, 6.325], 70)
    expect(dropped(shot).sort()).toEqual([0, 3])
    expect(game.groups).toBeNull()
    expect(game).toMatchObject({ turn: 1, inHand: 'anywhere' })
    expect(game.balls[3].down).toBe(true)
  })
})

describe('legal shots and fouls', () => {
  it('hitting the other group first is a foul', () => {
    const before = layout({
      cue: [25, 70],
      balls: {
        10: [25, 50],
        2: [10, 20],
        5: [40, 30],
        13: [12, 88],
        8: [44, 88],
      },
      groups: SOLIDS,
    })
    const { game } = shoot(before, [25, 50], 30)
    expect(game.report?.foul).toBe('wrong-group-first')
    expect(game).toMatchObject({ turn: 1, inHand: 'anywhere' })
    expect(reportText(game, NAMES)).toMatch(/Player 2 has ball in hand/)
  })

  it('hitting nothing is a foul', () => {
    const before = layout({
      cue: [25, 70],
      balls: { 2: [10, 20], 10: [40, 20], 5: [40, 45], 8: [44, 88] },
      groups: SOLIDS,
    })
    const { game } = shoot(before, [0, 70], 20)
    expect(game.report?.foul).toBe('no-hit')
    expect(game.turn).toBe(1)
  })

  it('nothing dropped and no cushion after the hit is a foul', () => {
    const before = layout({
      cue: [25, 60],
      balls: { 3: [25, 50], 10: [40, 20], 5: [8, 85], 8: [44, 88] },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [25, 50], 3)
    expect(shot.drops).toHaveLength(0)
    expect(shot.firstHit).toBe(3)
    expect(game.report?.foul).toBe('no-cushion')
    expect(game.turn).toBe(1)
  })

  it('a scratch is a foul even when the shooter’s own ball drops', () => {
    const before = layout({
      cue: [24, 32],
      balls: { 3: [31, 6], 13: [25, 50], 6: [10, 90], 8: [44, 88] },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [32.207, 6.325], 70)
    expect(dropped(shot).sort()).toEqual([0, 3])
    expect(game.report?.foul).toBe('scratch')
    expect(game.balls[3].down).toBe(true)
    expect(game).toMatchObject({ turn: 1, inHand: 'anywhere' })
    expect(game.balls[0].down).toBe(false)
  })

  it('dropping only the other group’s ball ends the turn', () => {
    const before = layout({
      cue: [28, 22],
      balls: {
        3: [36, 14],
        12: [44, 6],
        5: [10, 80],
        14: [8, 40],
        8: [44, 88],
      },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [36, 14], 40)
    expect(dropped(shot)).toEqual([12])
    expect(game.report?.foul).toBeNull()
    expect(game).toMatchObject({ turn: 1, inHand: null })
  })

  it('dropping one of your own keeps the turn', () => {
    const before = layout({
      cue: [30, 20],
      balls: {
        3: [44, 6],
        12: [40, 60],
        5: [10, 80],
        14: [8, 40],
        8: [44, 88],
      },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [44, 6], 35)
    expect(dropped(shot)).toEqual([3])
    expect(game.report).toMatchObject({ foul: null, kept: true })
    expect(game.turn).toBe(0)
  })

  it('ball in hand goes anywhere free, and nowhere else', () => {
    const game = layout({
      cue: [25, 87.5],
      balls: {
        3: [30, 30],
        5: [12, 70],
        12: [40, 75],
        14: [20, 20],
        8: [44, 88],
      },
      groups: SOLIDS,
      inHand: 'anywhere',
    })
    expect(canPlace(game, 25, 10)).toBe(true)
    expect(canPlace(game, 25, 50)).toBe(true)
    expect(placeProblem(game, 30, 30.5)).toBe('ball')
    expect(placeProblem(game, 1.2, 1.2)).toBe('pocket')
    expect(placeProblem(game, -3, 40)).toBe('table')
    expect(placeCue(game, 25, 10).balls[0]).toMatchObject({ x: 25, y: 10 })
    // Without ball in hand, the cue ball stays where it is.
    const noHand = { ...game, inHand: null }
    expect(placeCue(noHand, 25, 10)).toBe(noHand)
  })
})

describe('the 8 and the end of the rack', () => {
  const onTheEight = () =>
    layout({
      cue: [30, 20],
      balls: { 8: [44, 6], 12: [40, 60], 14: [8, 40] },
      groups: SOLIDS,
    })

  it('on the 8, Shoot waits for a called pocket', () => {
    const game = onTheEight()
    expect(mustCall(game)).toBe(true)
    expect(canShoot(game)).toBe(false)
    expect(statusText(game, NAMES)).toMatch(
      /Player 1 is on the 8: call a pocket/,
    )
    const called = callPocket(game, 1)
    expect(canShoot(called)).toBe(true)
    expect(statusText(called, NAMES)).toMatch(
      /8 is called for the top right pocket/,
    )
  })

  it('only the shooter on the 8 may call', () => {
    const game = layout({
      cue: [30, 20],
      balls: { 3: [44, 6], 8: [20, 20] },
      groups: SOLIDS,
    })
    expect(callPocket(game, 1)).toBe(game)
  })

  it('the 8 in the called pocket wins', () => {
    const { game } = shoot(callPocket(onTheEight(), 1), [44, 6], 35)
    expect(game.over).toMatchObject({ winner: 0, reason: 'called-pocket' })
    expect(reportText(game, NAMES)).toMatch(/^Player 1 wins/)
  })

  it('the 8 in a pocket that wasn’t called loses', () => {
    const { game } = shoot(callPocket(onTheEight(), 0), [44, 6], 35)
    expect(game.over).toMatchObject({ winner: 1, reason: 'wrong-pocket' })
    expect(reportText(game, NAMES)).toMatch(/not the called top left/)
  })

  it('the 8 dropping before the shooter’s group is cleared loses', () => {
    const before = layout({
      cue: [28, 22],
      balls: { 3: [36, 14], 8: [44, 6], 5: [10, 80], 14: [8, 40] },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [36, 14], 40)
    expect(dropped(shot)).toContain(8)
    expect(game.over).toMatchObject({
      winner: 1,
      reason: 'before-group-cleared',
    })
  })

  it('dropping the 8 with a scratch loses', () => {
    const before = layout({
      cue: [24, 32],
      balls: { 8: [31, 6], 13: [25, 50], 10: [10, 90] },
      groups: SOLIDS,
      called: 2,
    })
    const { game, shot } = shoot(before, [32.207, 6.325], 70)
    expect(dropped(shot).sort()).toEqual([0, 8])
    expect(game.over).toMatchObject({ winner: 1, reason: 'foul' })
  })

  it('a scratch on the 8 that doesn’t drop it is only a foul', () => {
    const before = layout({
      cue: [14, 61],
      balls: { 8: [33, 75], 13: [25, 50], 10: [40, 15] },
      groups: SOLIDS,
      called: 1,
    })
    const { game, shot } = shoot(before, [34.186, 73.39], 50)
    expect(dropped(shot)).toEqual([0])
    expect(game.over).toBeNull()
    expect(game).toMatchObject({ turn: 1, inHand: 'anywhere' })
  })

  it('dropping your last ball and the 8 on the same shot loses', () => {
    const before = layout({
      cue: [25, 63],
      balls: { 3: [25 - R - 0.01, 38], 8: [25 + R + 0.01, 38], 12: [40, 90] },
      groups: SOLIDS,
    })
    const { game, shot } = shoot(before, [25, 38], 60)
    expect(dropped(shot).sort()).toEqual([3, 8])
    expect(game.over).toMatchObject({
      winner: 1,
      reason: 'before-group-cleared',
    })
  })

  it('the 8 on an open table after the break loses', () => {
    const before = layout({
      cue: [30, 20],
      balls: { 8: [44, 6], 3: [10, 80], 12: [40, 60] },
    })
    // Hitting the 8 first is a foul on an open table, so the rack ends on it.
    const { game } = shoot(before, [44, 6], 35)
    expect(game.over?.winner).toBe(1)
  })

  it(`${STALEMATE_SHOTS} shots in a row without a drop is a stalemate`, () => {
    const before = layout({
      cue: [25, 70],
      balls: {
        3: [25, 50],
        10: [40, 20],
        5: [8, 85],
        12: [12, 30],
        8: [44, 88],
      },
      groups: SOLIDS,
      dry: STALEMATE_SHOTS - 1,
      breaker: 1,
    })
    const { game, shot } = shoot(before, [25, 50], 30)
    expect(shot.drops).toHaveLength(0)
    expect(game.report?.kind).toBe('stalemate')
    expect(game).toMatchObject({ isBreak: true, turn: 1, breaker: 1 })
    expect(reportText(game, NAMES)).toMatch(/Player 2 breaks again/)
  })

  it('counts shots without a drop, and resets on a drop', () => {
    const before = layout({
      cue: [30, 20],
      balls: {
        3: [44, 6],
        12: [40, 60],
        5: [10, 80],
        14: [8, 40],
        8: [44, 88],
      },
      groups: SOLIDS,
      dry: 10,
    })
    expect(shoot(before, [44, 6], 35).game.dry).toBe(0)
    expect(shoot(before, [10, 80], 30).game.dry).toBe(11)
  })
})

describe('the physics', () => {
  it('ends the same shot from the same position the same way', () => {
    const a = runToRest(strike(breakFrom(14).balls, unit(11, -62.5), 90))
    const b = runToRest(strike(breakFrom(14).balls, unit(11, -62.5), 90))
    expect(a.balls).toEqual(b.balls)
    expect(a.drops).toEqual(b.drops)
  })

  it('pausing mid-shot and carrying on reaches the same result', () => {
    const straight = runToRest(strike(breakFrom(14).balls, unit(0, -1), 80))
    const paused = strike(breakFrom(14).balls, unit(0, -1), 80)
    // Step a few frames, "pause" (do nothing), then carry on.
    for (let i = 0; i < 17; i++) step(paused)
    runToRest(paused)
    expect(paused.balls).toEqual(straight.balls)
  })

  it('a full hit stops the cue ball almost dead', () => {
    const balls = layout({
      cue: [25, 70],
      balls: { 3: [25, 50] },
    }).balls
    const shot = strike(balls, unit(0, -1), 40)
    // Run until the hit, then look at the speeds just after it.
    while (shot.firstHit === null) step(shot)
    const [cue, three] = [shot.balls[0], shot.balls[3]]
    const cueSpeed = Math.hypot(cue.vx, cue.vy)
    const threeSpeed = Math.hypot(three.vx, three.vy)
    expect(cueSpeed).toBeLessThan(threeSpeed * 0.1)
  })

  it('leaves no two balls overlapping when everything stops', () => {
    for (const [x, off] of [
      [10, -0.5],
      [18, -1.5],
      [30, 1],
      [25, 0],
    ]) {
      const shot = runToRest(
        strike(breakFrom(x).balls, unit(25 + off - x, 25 - 87.5), 100),
      )
      const live = shot.balls.filter((b) => !b.down)
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const d = Math.hypot(live[i].x - live[j].x, live[i].y - live[j].y)
          expect(d).toBeGreaterThan(BALL_DIAMETER - 0.05)
        }
      }
    }
  })
})

describe('the words', () => {
  it('shows each side’s group and what it has left', () => {
    const game = layout({
      cue: [25, 70],
      balls: { 3: [25, 50], 5: [10, 10], 10: [40, 20] },
      groups: SOLIDS,
    })
    expect(groupsText(game, NAMES)).toBe(
      'Player 1: solids (1–7), 2 left · Player 2: stripes (9–15), 1 left',
    )
    expect(groupsText(game, NAMES, true)).toBe('P1 solids 2 · P2 stripes 1')
    expect(groupsText(newRack(0), NAMES)).toMatch(/open/)
  })

  it('names the foul and who has ball in hand', () => {
    const before = layout({
      cue: [25, 70],
      balls: { 2: [10, 20], 10: [40, 20], 8: [44, 88] },
      groups: SOLIDS,
    })
    const after = resolve(
      before,
      runToRest(strike(before.balls, unit(-1, 0), 20)),
    )
    expect(reportText(after, NAMES)).toBe(
      'Foul: the cue ball hit nothing. Player 2 has ball in hand.',
    )
    expect(turnText(after, NAMES)).toMatch(/^Player 2 to shoot. Ball in hand/)
  })
})
