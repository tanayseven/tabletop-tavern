import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { scoreSheet } from './game'
import {
  aimBy,
  canControl,
  COMPUTER_TICKS,
  moveBall,
  newLane,
  planned,
  pressRoll,
  RESULT_TICKS,
  runUntil,
  SWEEP_TICKS,
  tick,
  type Lane,
} from './turn'
import { statusText } from './text'

/** No wobble: `rng() * 2 - 1` is 0. */
const still: Rng = () => 0.5

const solo = () => newLane(['Bowler 1'], [false])

function lineUp(lane: Lane, board: number, angle: number): Lane {
  let next = lane
  for (let i = 0; i < Math.abs(board); i++)
    next = moveBall(next, Math.sign(board))
  for (let i = 0; i < Math.abs(angle) * 2; i++)
    next = aimBy(next, 0.5 * Math.sign(angle), 'step')
  return next
}

const until = (phase: Lane['phase']) => (lane: Lane) => lane.phase === phase

describe('lining up and aiming', () => {
  it('moves the ball one board at a time', () => {
    let lane = solo()
    for (let i = 0; i < 3; i++) lane = moveBall(lane, 1)
    expect(lane.board).toBe(3)
  })

  it('stops the ball at 15 boards either side', () => {
    let lane = lineUp(solo(), 15, 0)
    expect(lane.board).toBe(15)
    lane = moveBall(lane, 1)
    expect(lane.board).toBe(15)
    expect(moveBall(lane, -1).board).toBe(14)
  })

  it('steps the aim by half a degree, stopping at 6', () => {
    let lane = lineUp(solo(), 0, 6)
    expect(lane.angle).toBe(6)
    lane = aimBy(lane, 0.5, 'step')
    expect(lane.angle).toBe(6)
    expect(aimBy(lane, -0.5, 'step').angle).toBe(5.5)
  })

  it('ignores the aim buttons in the sweeping style', () => {
    expect(aimBy(solo(), 0.5, 'sweep').angle).toBe(0)
  })

  it('sweeps on the first press and releases on the second', () => {
    let lane = pressRoll(lineUp(solo(), 10, 0), 'sweep', still)
    expect(lane.phase).toBe('aiming')
    // Once the swing starts the ball can't be moved.
    expect(moveBall(lane, 1)).toBe(lane)

    lane = runUntil(lane, still, (l) => l.ticks === SWEEP_TICKS / 4)
    expect(lane.angle).toBeCloseTo(6)
    lane = runUntil(lane, still, (l) => l.ticks === (3 * SWEEP_TICKS) / 4)
    expect(lane.angle).toBeCloseTo(-6)

    const angle = lane.angle
    lane = pressRoll(lane, 'sweep', still)
    expect(lane.phase).toBe('rolling')
    // Released along the line as it stood (the wobble is off here).
    expect(lane.roll!.ball.vx).toBeLessThan(0)
    expect(lane.angle).toBe(angle)
  })

  it('releases on one press in the step-by-step style', () => {
    expect(pressRoll(solo(), 'step', still).phase).toBe('rolling')
  })

  it('does nothing with the controls while the ball is rolling', () => {
    const lane = pressRoll(solo(), 'step', still)
    expect(canControl(lane)).toBe(false)
    expect(moveBall(lane, 1)).toBe(lane)
    expect(aimBy(lane, 0.5, 'step')).toBe(lane)
    expect(pressRoll(lane, 'step', still)).toBe(lane)
  })
})

describe('a ball, start to finish', () => {
  it('strikes from the pocket, then passes to the next frame', () => {
    let lane = pressRoll(lineUp(solo(), 10, -5.5), 'step', still)
    lane = runUntil(lane, still, until('result'))
    expect(lane.last).toMatchObject({ strike: true, count: 10 })
    expect(statusText(lane, 'step')).toBe('Bowler 1: Strike! All ten pins.')
    expect(scoreSheet(lane.game.bowlers[0])[0].marks[0].text).toBe('X')

    lane = runUntil(lane, still, until('position'))
    expect(statusText(lane, 'step')).toBe(
      'Bowler 1: frame 2, ball 1. Line up, aim, then Roll.',
    )
  })

  it('reports a split, then sweeps the fallen pins away', () => {
    let lane = pressRoll(lineUp(solo(), 11, -5), 'step', still)
    lane = runUntil(lane, still, until('result'))
    expect(statusText(lane, 'step')).toBe(
      'Bowler 1: 8 pins. Standing: 7, 10 (split).',
    )

    lane = runUntil(lane, still, until('position'))
    expect(lane.game.standing).toEqual([7, 10])
    expect(lane.roll).toBeNull()
    expect(lane.board).toBe(0)
    expect(lane.angle).toBe(0)
    expect(statusText(lane, 'step')).toMatch(/frame 1, ball 2/)
  })

  it('reports a gutter ball', () => {
    let lane = pressRoll(lineUp(solo(), -15, -6), 'step', still)
    lane = runUntil(lane, still, until('result'))
    expect(statusText(lane, 'step')).toBe('Bowler 1: Gutter ball. No pins.')
  })

  it('shows the result for a while before the next ball', () => {
    let lane = pressRoll(lineUp(solo(), -15, -6), 'step', still)
    lane = runUntil(lane, still, until('result'))
    for (let i = 0; i < RESULT_TICKS - 1; i++) lane = tick(lane, still)
    expect(lane.phase).toBe('result')
    expect(tick(lane, still).phase).toBe('position')
  })

  it('hands the turn on after a strike in a two-bowler game', () => {
    let lane = newLane(['Bowler 1', 'Bowler 2'], [false, false])
    lane = pressRoll(lineUp(lane, 10, -5.5), 'step', still)
    lane = runUntil(lane, still, until('position'))
    expect(statusText(lane, 'step')).toMatch(/^Bowler 2: frame 1, ball 1\./)
  })
})

describe('computer bowlers', () => {
  it('waits to be planned, then shows its line before it rolls', () => {
    let lane = newLane(['Bowler 1', 'Computer 2'], [false, true])
    lane = pressRoll(lineUp(lane, 10, -5.5), 'step', still)
    lane = runUntil(lane, still, (l) => l.phase === 'thinking')
    expect(canControl(lane)).toBe(false)
    expect(statusText(lane, 'step')).toBe(
      'Computer 2 is lining up (frame 1, ball 1).',
    )
    // Thinking waits for the component; ticking alone never moves it on.
    expect(tick(lane, still)).toBe(lane)

    lane = planned(lane, { board: 10, angle: -5.5 })
    expect(lane.phase).toBe('computer')
    expect(lane.board).toBe(10)
    for (let i = 0; i < COMPUTER_TICKS - 1; i++) lane = tick(lane, still)
    expect(lane.phase).toBe('computer')
    expect(tick(lane, still).phase).toBe('rolling')
  })

  it('starts an all-computer game thinking', () => {
    expect(newLane(['Computer 1'], [true]).phase).toBe('thinking')
  })
})

describe('game end', () => {
  it('finishes with the final score', () => {
    let lane = solo()
    while (lane.phase !== 'over') {
      lane = pressRoll(lineUp(lane, -15, -6), 'step', still)
      lane = runUntil(
        lane,
        still,
        (l) => l.phase === 'position' || l.phase === 'over',
      )
    }
    expect(statusText(lane, 'step')).toBe('Game over. Final score 0.')
    expect(canControl(lane)).toBe(false)
  })
})
