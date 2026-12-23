import { describe, expect, it } from 'vitest'
import { seededRng } from '../shared/random'
import { EVEN, at, replay } from './fixtures'
import {
  acceptScore,
  attempt,
  isRefusal,
  newGame,
  pass,
  resign,
  resume,
  toggleDead,
  type Game,
} from './game'
import { changesBetween, type Change } from './history'

const texts = (changes: Change[]) => changes.map((c) => c.text)

function place(before: Game, point: string): Change[] {
  const after = attempt(before, at(point))
  if (isRefusal(after)) throw new Error(`${point} refused: ${after}`)
  return changesBetween(before, after)
}

describe('go history', () => {
  it('names the point, and the stones it took', () => {
    expect(place(newGame(9), 'E5')).toEqual([
      { side: 'black', kind: 'move', text: 'E5' },
    ])
    // White's stone on A1 has one liberty left, on A2.
    expect(place(replay('B1 A1'), 'A2')).toEqual([
      { side: 'black', kind: 'move', text: 'A2, takes 1' },
    ])
  })

  it('logs passes, and the marking after two of them', () => {
    const rng = seededRng(1)
    const once = pass(newGame(9), rng)
    expect(changesBetween(newGame(9), once)).toEqual([
      { side: 'black', kind: 'move', text: 'Passed' },
    ])
    expect(changesBetween(once, pass(once, rng))).toEqual([
      { side: 'white', kind: 'move', text: 'Passed' },
      { side: null, kind: 'note', text: 'Both passed. Marking dead stones' },
    ])
  })

  it('logs resuming and the count, but not marking a chain', () => {
    const marking = replay(`${EVEN} pass pass`)
    const marked = toggleDead(marking, at('D1'))
    expect(marked).not.toBe(marking)
    expect(changesBetween(marking, marked)).toEqual([])
    expect(texts(changesBetween(marking, resume(marking)))).toEqual([
      'Play resumes',
    ])
    const [end] = changesBetween(marking, acceptScore(marking))
    expect(end.kind).toBe('result')
    expect(end.text).toMatch(
      /^(Black|White) wins by [\d.]+: Black [\d.]+, White [\d.]+$/,
    )
  })

  it('logs who resigned and who won', () => {
    const before = newGame(9)
    expect(changesBetween(before, resign(before))).toEqual([
      { side: 'black', kind: 'move', text: 'Resigned' },
      { side: null, kind: 'result', text: 'White wins by resignation' },
    ])
  })
})
