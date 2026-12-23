import { describe, expect, it } from 'vitest'
import { newRack, type Game, type Report } from './game'
import { shotChanges } from './history'

const NAMES = ['Player 1', 'Player 2'] as const
const REPORT: Report = {
  kind: 'shot',
  shooter: 0,
  potted: [],
  foul: null,
  kept: false,
  took: null,
  eightRespotted: false,
  cushioned: 4,
}
const after = (report: Partial<Report>, rest: Partial<Game> = {}) =>
  shotChanges(
    { ...newRack(0, () => 0), report: { ...REPORT, ...report }, ...rest },
    NAMES,
  )
const text = (report: Partial<Report>) => after(report)[0].text

describe('8-Ball Pool history', () => {
  it('has nothing to say before the break', () => {
    expect(shotChanges(newRack(0), NAMES)).toEqual([])
  })

  it('logs the break', () => {
    expect(text({ kind: 'break' })).toBe('Break: nothing dropped')
    expect(text({ kind: 'break', potted: [3, 12] })).toBe(
      'Break: dropped the 3, the 12',
    )
    expect(
      text({
        kind: 'break',
        potted: [8, 0],
        foul: 'scratch',
        eightRespotted: true,
      }),
    ).toBe('Break: dropped the 8, the 8 re-spotted. Foul: scratch')
    expect(text({ kind: 'illegal-break' })).toBe('Illegal break, racked again')
  })

  it('logs what dropped, for the shooter', () => {
    expect(after({ shooter: 1, potted: [9] })).toEqual([
      { seat: 1, kind: 'move', text: 'Dropped the 9' },
    ])
    expect(text({})).toBe('Nothing dropped')
    expect(text({ potted: [3], took: 'solids' })).toBe(
      'Dropped the 3, takes solids',
    )
  })

  it('never says nothing dropped when the cue ball did', () => {
    expect(text({ potted: [0], foul: 'scratch' })).toBe(
      'Foul: the cue ball dropped (scratch)',
    )
    expect(text({ potted: [4, 0], foul: 'scratch' })).toBe(
      'Dropped the 4. Foul: the cue ball dropped (scratch)',
    )
  })

  it('adds a stalemate and the result', () => {
    expect(after({ kind: 'stalemate' })[1]).toEqual({
      seat: null,
      kind: 'note',
      text: 'Stalemate: 60 shots without a drop, racked again',
    })
    const over = {
      winner: 0,
      reason: 'called-pocket',
      foul: null,
      pocket: 0,
      called: 0,
    } as const
    expect(after({ potted: [8] }, { over })).toEqual([
      { seat: 0, kind: 'move', text: 'Dropped the 8' },
      {
        seat: null,
        kind: 'result',
        text: 'Player 1 wins: the 8 dropped in the called top left pocket',
      },
    ])
  })
})
