import { describe, expect, it } from 'vitest'
import {
  ALL_PINS,
  clampAngle,
  clampBoard,
  MAX_TICKS,
  newRoll,
  runRoll,
  standingAfter,
  spot,
  stepRoll,
  type PinId,
} from './lane'

/**
 * The pin physics on fixed lines, with no wobble. These are the lines the
 * design doc's test cases use, so the mockup and the game agree on them.
 */
const STRIKE = { board: 10, angle: -5.5 }
const SPLIT = { board: 11, angle: -5 }
const GUTTER = { board: -15, angle: -6 }
const CLIP_6 = { board: 2, angle: 3.5 }
const SPARE_3_6_10 = { board: -6, angle: 5 }

function leave(standing: readonly PinId[], line: typeof STRIKE): PinId[] {
  return standingAfter(runRoll(standing, line.board, line.angle))
}

describe('the ball and pins', () => {
  it('strikes on a pocket hit from the right', () => {
    expect(leave(ALL_PINS, STRIKE)).toEqual([])
  })

  it('leaves the 7-10 split on a slightly thin hit', () => {
    expect(leave(ALL_PINS, SPLIT)).toEqual([7, 10])
  })

  it('touches no pins with a gutter ball, even running beside the 7', () => {
    const roll = runRoll(ALL_PINS, GUTTER.board, GUTTER.angle)
    expect(roll.ball.gutter).toBe(true)
    expect(standingAfter(roll)).toEqual([...ALL_PINS])
    expect(roll.pins.some((p) => p.byBall)).toBe(false)
  })

  it('counts pins knocked down by other pins', () => {
    const roll = runRoll([6, 10], CLIP_6.board, CLIP_6.angle)
    expect(standingAfter(roll)).toEqual([])
    const six = roll.pins.find((p) => p.id === 6)!
    const ten = roll.pins.find((p) => p.id === 10)!
    expect(six.byBall).toBe(true)
    // The ball never reached the 10: the 6 took it out.
    expect(ten.byBall).toBe(false)
  })

  it('clears the 3-6-10 from the left', () => {
    expect(leave([3, 6, 10], SPARE_3_6_10)).toEqual([])
  })

  it('never brings a swept-away pin back', () => {
    const roll = runRoll([7, 10], 0, 0)
    for (const p of roll.pins) {
      if (p.id !== 7 && p.id !== 10) expect(p.state).toBe('gone')
    }
  })

  it('gives the same pins for the same line every time', () => {
    const a = runRoll(ALL_PINS, 3, -1.25)
    const b = runRoll(ALL_PINS, 3, -1.25)
    expect(a).toEqual(b)
  })

  it('finishes every roll within the tick cap', () => {
    for (let board = -15; board <= 15; board += 5) {
      for (let angle = -6; angle <= 6; angle += 2) {
        const roll = runRoll(ALL_PINS, board, angle)
        expect(roll.done).toBe(true)
        expect(roll.tick).toBeLessThanOrEqual(MAX_TICKS)
      }
    }
  })

  it('steps without changing the roll it was given', () => {
    const start = newRoll(ALL_PINS, 0, 0)
    const next = stepRoll(start)
    expect(start.ball.y).toBe(0)
    expect(start.tick).toBe(0)
    expect(next.ball.y).toBeGreaterThan(0)
    expect(next.tick).toBe(1)
  })

  it('stepping tick by tick matches playing the roll out at once', () => {
    let roll = newRoll(ALL_PINS, STRIKE.board, STRIKE.angle)
    while (!roll.done) roll = stepRoll(roll)
    expect(roll).toEqual(runRoll(ALL_PINS, STRIKE.board, STRIKE.angle))
  })

  it('reaches the head pin in under half a second', () => {
    let roll = newRoll(ALL_PINS, STRIKE.board, STRIKE.angle)
    let ticks = 0
    while (standingAfter(roll).includes(1)) {
      roll = stepRoll(roll)
      ticks++
    }
    expect(ticks).toBeLessThan(60)
  })
})

describe('limits', () => {
  it('keeps the ball within 15 boards of centre', () => {
    expect(clampBoard(16)).toBe(15)
    expect(clampBoard(-20)).toBe(-15)
    expect(clampBoard(4)).toBe(4)
  })

  it('keeps the aim within 6 degrees', () => {
    expect(clampAngle(6.5)).toBe(6)
    expect(clampAngle(-7)).toBe(-6)
  })
})

describe('brushed pins', () => {
  it('leave every standing pin exactly on its spot, whatever the line', () => {
    for (let board = -15; board <= 15; board += 3) {
      for (let angle = -6; angle <= 6; angle += 0.75) {
        const roll = runRoll(ALL_PINS, board, angle)
        for (const p of roll.pins) {
          if (p.state !== 'standing') continue
          expect([p.x, p.y]).toEqual([spot(p.id).x, spot(p.id).y])
        }
      }
    }
  })
})
