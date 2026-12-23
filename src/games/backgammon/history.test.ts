import { describe, expect, it } from 'vitest'
import {
  gameAt,
  move,
  newGame,
  openingRoll,
  playSteps,
  positionOf,
  rollDice,
  startPosition,
  undo,
  type PlayedStep,
  type Side,
} from './game'
import { changesBetween } from './history'

const steps = (_: Side, played: readonly PlayedStep[]) =>
  played.map((s) => `${s.from}/${s.to}${s.hit ? '*' : ''}`).join(' ')

const between = (a: Parameters<typeof undo>[0], b: typeof a) =>
  changesBetween(a, b, steps)

describe('Backgammon history', () => {
  it('logs a tied opening roll and the one that settles it', () => {
    const start = newGame()
    expect(between(start, openingRoll(start, 4, 4))).toEqual([
      { side: null, kind: 'note', text: 'Opening roll: both rolled 4' },
    ])
    expect(between(start, openingRoll(start, 2, 5))).toEqual([
      {
        side: null,
        kind: 'note',
        text: 'Opening roll: Light 2, Dark 5. Dark starts',
      },
    ])
  })

  it('logs each step, an undo, and only the new step at the end of a turn', () => {
    const start = gameAt(startPosition(), 'light', [3, 1])
    const one = move(start, 8, 5)
    expect(between(start, one)).toEqual([
      { side: 'light', kind: 'move', text: '8/5' },
    ])
    expect(between(one, undo(one))).toEqual([
      { side: 'light', kind: 'undo', text: 'Took back 8/5' },
    ])
    const two = move(one, 6, 5)
    expect(between(one, two)).toEqual([
      { side: 'light', kind: 'move', text: '6/5' },
    ])
    expect(between(two, rollDice(two, [6, 2]))).toEqual([
      { side: 'dark', kind: 'move', text: 'Rolled 6-2' },
    ])
  })

  it('logs a whole computer turn as one move', () => {
    const start = gameAt(startPosition(), 'dark', [3, 1])
    const played = playSteps(start, [
      { from: 8, to: 5, die: 3 },
      { from: 6, to: 5, die: 1 },
    ])
    expect(between(start, played)[0].text).toBe('8/5 6/5')
  })

  it('logs a roll that can’t be played', () => {
    // Light on the bar against a closed board.
    const position = positionOf(
      { 25: 1, 1: 14 },
      { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 5 },
    )
    const blocked = {
      ...newGame(position),
      phase: 'roll',
      turn: 'light',
    } as const
    expect(between(blocked, rollDice(blocked, [6, 5]))).toEqual([
      { side: 'light', kind: 'move', text: 'Rolled 6-5, no legal move' },
    ])
  })

  it('logs the result after the winning step', () => {
    const start = gameAt(positionOf({ 1: 1 }, { 1: 15 }), 'light', [2, 1])
    const done = move(start, 1, 0)
    expect(between(start, done).map((c) => c.text)).toEqual([
      '1/0',
      'Light wins a gammon, 2 points',
    ])
  })
})
