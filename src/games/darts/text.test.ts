import { describe, expect, it } from 'vitest'
import { targetPoint } from './board'
import { newMatch, type Match } from './game'
import { aimLine, statusLine, visitLine, type Names } from './text'
import {
  release,
  REVIEW_STEPS,
  setAim,
  startThrowing,
  update,
  type ThrowEnv,
  type Throwing,
} from './throwing'

const NAMES: Names = ['Player 1', 'Player 2']
/** Reduced motion and rng 0.25: no flight, no scatter, sway 10 units right. */
const ENV: ThrowEnv = { rng: () => 0.25, reduced: true }

function hotSeat(match: Match = newMatch()): Throwing {
  return startThrowing(match, ['human', 'human'])
}

/** Throws at a target, allowing for the fixed 10-unit sway to the right. */
function throwAt(state: Throwing, id: Parameters<typeof targetPoint>[0]) {
  const p = targetPoint(id)
  return release(setAim(state, { x: p.x - 10, y: p.y }), ENV)
}

function onScore(remaining: number, legsToWin: 1 | 2 = 1): Match {
  const match = newMatch({ start: 501, legsToWin })
  return {
    ...match,
    leg: { ...match.leg, remaining: [remaining, 501], visitStart: remaining },
  }
}

describe('the status line', () => {
  it('names the thrower, their score and the darts left', () => {
    expect(statusLine(hotSeat(), NAMES)).toBe(
      'Player 1 to throw — 501 left, 3 darts to throw.',
    )
  })

  it('names what was hit after each dart', () => {
    const state = throwAt(hotSeat(), 'T20')
    expect(statusLine(state, NAMES)).toBe(
      'Treble 20, 60. Player 1 to throw — 441 left, 2 darts to throw.',
    )
  })

  it('gives the visit total at the end of a visit', () => {
    let state = hotSeat()
    for (let i = 0; i < 3; i++) state = throwAt(state, 'T20')
    expect(statusLine(state, NAMES)).toBe(
      'Treble 20, 60. Player 1 scored 180 this visit, 321 left. Player 2 throws next.',
    )
  })

  it('says bust and what the score goes back to', () => {
    const state = throwAt(hotSeat(onScore(30)), 'T20')
    expect(statusLine(state, NAMES)).toBe(
      'Treble 20, 60: bust! Player 1 goes back to 30. Player 2 throws next.',
    )
  })

  it('names the leg winner, the legs score and the next first thrower', () => {
    const state = throwAt(hotSeat(onScore(40, 2)), 'D20')
    expect(statusLine(state, NAMES)).toBe(
      'Double 20, 40: Player 1 checks out and wins the leg. Legs 1–0. Player 2 throws first in the next leg.',
    )
  })

  it('names the match winner', () => {
    const state = throwAt(hotSeat(onScore(50)), 'bull')
    expect(statusLine(state, NAMES)).toBe(
      'Bull, 50: Player 1 wins the match 1–0!',
    )
  })

  it('says when the computer is throwing, and when the game is paused', () => {
    const state = startThrowing(newMatch(), ['human', 'hard'])
    let cpu = state
    for (let i = 0; i < 3; i++) cpu = throwAt(cpu, 'T20')
    for (let i = 0; i < REVIEW_STEPS; i++) cpu = update(cpu, ENV)
    expect(statusLine(cpu, ['Player', 'Computer'])).toBe(
      'Computer is throwing — 501 left, 3 darts to throw.',
    )
    expect(aimLine(cpu, ['Player', 'Computer'])).toBe(
      'Computer aims at Treble 20.',
    )
    expect(statusLine(state, NAMES, true)).toMatch(/^Paused/)
  })
})

describe('the visit and aim lines', () => {
  it('lists this visit’s darts', () => {
    let state = hotSeat()
    expect(visitLine(state)).toBe('This visit: no darts yet')
    state = throwAt(state, 'T20')
    state = throwAt(state, 'outer-bull')
    expect(visitLine(state)).toBe('This visit: T20 (60), 25 (25)')
  })

  it('names the area under the aim point', () => {
    expect(aimLine(hotSeat(), NAMES)).toBe('Aim: Treble 20.')
    expect(aimLine(setAim(hotSeat(), { x: 0, y: 0 }), NAMES)).toBe('Aim: Bull.')
  })
})
