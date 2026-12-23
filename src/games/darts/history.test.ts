import { describe, expect, it } from 'vitest'
import { targetPoint, type TargetId } from './board'
import { newMatch, type LegsToWin, type Match } from './game'
import { changesBetween, type Change } from './history'
import {
  release,
  setAim,
  startThrowing,
  update,
  type ThrowEnv,
  type Throwing,
} from './throwing'

const NAMES = ['Player 1', 'Player 2'] as const
/** Almost exactly no scatter. */
const ENV: ThrowEnv = { rng: () => 0.25, reduced: false }

/** Plays the whole game clock forward until the next throw, logging it all. */
function throwAt(state: Throwing, target: TargetId, lines: Change[]): Throwing {
  // At clock 0 the sight hasn't swayed, so the dart goes where it is aimed.
  let next = release(setAim({ ...state, clock: 0 }, targetPoint(target)), ENV)
  while (next.phase === 'flight' || next.phase === 'review') {
    const before = next
    next = update(before, ENV)
    lines.push(...changesBetween(before, next, NAMES))
  }
  return next
}

function play(match: Match, ...targets: TargetId[]): Change[] {
  const lines: Change[] = []
  let state = startThrowing(match, ['human', 'human'])
  for (const target of targets) state = throwAt(state, target, lines)
  return lines
}

function leaving(remaining: number, legsToWin: LegsToWin = 1): Match {
  const match = newMatch({ start: 501, legsToWin })
  return {
    ...match,
    leg: { ...match.leg, remaining: [remaining, 501], visitStart: remaining },
  }
}

describe('Darts history', () => {
  it('says nothing until a visit is over, then lists its darts once', () => {
    expect(play(newMatch(), 'T20', 'T20')).toEqual([])
    expect(play(newMatch(), 'T20', 'T20', 'T19')).toEqual([
      { seat: 0, kind: 'move', text: 'T20, T20, T19: 177, 324 left' },
    ])
  })

  it('logs a bust', () => {
    expect(play(leaving(32), 'T20')).toEqual([
      { seat: 0, kind: 'move', text: 'T20: bust, back to 32' },
    ])
  })

  it('logs the winning checkout and the match', () => {
    expect(play(leaving(100), 'T20', 'D20')).toEqual([
      { seat: 0, kind: 'move', text: 'T20, D20: checked out 100' },
      { seat: null, kind: 'result', text: 'Player 1 wins the match 1–0' },
    ])
  })

  it('logs a leg and marks the next one', () => {
    expect(play(leaving(40, 2), 'D20').slice(1)).toEqual([
      {
        seat: null,
        kind: 'note',
        text: 'Player 1 wins the leg. Legs 1–0',
      },
      { seat: null, kind: 'note', text: 'Leg 2' },
    ])
  })
})
