import { describe, expect, it } from 'vitest'
import {
  chooseTarget,
  computerThrow,
  DIFFICULTIES,
  halvings,
  isOneDartFinish,
  SCATTER,
  setUpSingle,
  type Difficulty,
} from './ai'
import { hitAt, targetPoint } from './board'
import { newMatch, type Seat } from './game'
import { startThrowing, update, type Throwing } from './throwing'
import { seededRng } from '../shared/random'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

describe('choosing a target', () => {
  it('aims at double 20 on 40, at every level', () => {
    for (const level of LEVELS) expect(chooseTarget(40, level)).toBe('D20')
  })

  it('aims at the bull on 50', () => {
    for (const level of LEVELS) expect(chooseTarget(50, level)).toBe('bull')
  })

  it('aims at single 9 on 41, to leave 32', () => {
    for (const level of LEVELS) expect(chooseTarget(41, level)).toBe('S9')
  })

  it('on 97, Hard aims at treble 19 to leave 40', () => {
    expect(chooseTarget(97, 'hard')).toBe('T19')
  })

  it('on 97, Medium aims at treble 20, then sets up a double', () => {
    expect(chooseTarget(97, 'medium')).toBe('T20')
    // Treble 20 leaves 37; single 5 then leaves 32.
    expect(chooseTarget(37, 'medium')).toBe('S5')
    expect(chooseTarget(32, 'medium')).toBe('D16')
  })

  it('far from finishing, Very Easy aims at the single 20', () => {
    expect(chooseTarget(501, 'very-easy')).toBe('S20')
    expect(chooseTarget(100, 'very-easy')).toBe('S20')
  })

  it('far from finishing, the others go for treble 20', () => {
    expect(chooseTarget(501, 'easy')).toBe('T20')
    expect(chooseTarget(501, 'medium')).toBe('T20')
    expect(chooseTarget(501, 'hard')).toBe('T20')
  })

  it('avoids treble 20 when it would leave exactly 1', () => {
    expect(chooseTarget(61, 'medium')).toBe('T19')
    expect(chooseTarget(61, 'hard')).toBe('T19')
    expect(chooseTarget(61, 'easy')).toBe('S20')
  })

  it('never picks a target that busts if it lands where aimed', () => {
    for (const level of LEVELS) {
      for (let remaining = 2; remaining <= 501; remaining++) {
        const hit = hitAt(targetPoint(chooseTarget(remaining, level)))
        const after = remaining - hit.value
        const bust = after < 0 || after === 1 || (after === 0 && !hit.double)
        expect(bust, `${level} on ${remaining}`).toBe(false)
      }
    }
  })

  it('prefers the double that halves most often', () => {
    expect(halvings(32)).toBe(5)
    expect(halvings(40)).toBe(3)
    expect(halvings(7)).toBe(0)
    // 60 can only leave 40 with a single 20.
    expect(setUpSingle(60)).toBe('S20')
    // 33 could leave 32 (single 1) or 16 (single 17): 32 halves more.
    expect(setUpSingle(33)).toBe('S1')
  })

  it('knows the one-dart finishes', () => {
    expect(isOneDartFinish(2)).toBe(true)
    expect(isOneDartFinish(40)).toBe(true)
    expect(isOneDartFinish(50)).toBe(true)
    expect(isOneDartFinish(42)).toBe(false)
    expect(isOneDartFinish(3)).toBe(false)
  })
})

describe('the computer throws', () => {
  it('groups more tightly at each level than the level below', () => {
    const spreads = LEVELS.map((level) => {
      const rng = seededRng(7)
      let total = 0
      for (let i = 0; i < 400; i++) {
        const p = computerThrow('T20', level, rng)
        const aim = targetPoint('T20')
        total += Math.hypot(p.x - aim.x, p.y - aim.y)
      }
      return total / 400
    })
    for (let i = 1; i < spreads.length; i++) {
      expect(spreads[i]).toBeLessThan(spreads[i - 1])
    }
    expect(SCATTER.hard).toBeLessThan(SCATTER['very-easy'])
  })

  it('throws the same darts for the same random numbers', () => {
    expect(computerThrow('D16', 'medium', seededRng(3))).toEqual(
      computerThrow('D16', 'medium', seededRng(3)),
    )
  })

  it('offers all four difficulties', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })
})

/** Runs a computer-vs-computer match to the end, checking every dart. */
function playOut(a: Difficulty, b: Difficulty, seed: number) {
  const rng = seededRng(seed)
  let state: Throwing = startThrowing(newMatch({ start: 501, legsToWin: 2 }), [
    a,
    b,
  ])
  let steps = 0
  let darts = 0
  let lastDart: Throwing['last'] = null
  while (state.phase !== 'over' && steps < 2_000_000) {
    state = update(state, { rng, reduced: true })
    steps++
    if (state.last && state.last !== lastDart) {
      lastDart = state.last
      darts++
      const { seat, outcome, dart } = state.last
      const left = state.match.leg.remaining[seat as Seat]
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left).not.toBe(1)
      if (outcome === 'leg' || outcome === 'match') {
        expect(left).toBe(0)
        expect(dart.hit.double).toBe(true)
      }
    }
  }
  return { state, darts }
}

describe('games between difficulties', () => {
  it.each(LEVELS.flatMap((a) => LEVELS.map((b) => [a, b] as const)))(
    '%s against %s always ends legally',
    (a, b) => {
      for (const seed of [1, 2]) {
        const { state, darts } = playOut(a, b, seed)
        expect(state.phase).toBe('over')
        expect(state.match.winner).not.toBeNull()
        expect(Math.max(...state.match.legsWon)).toBe(2)
        expect(darts).toBeGreaterThan(0)
      }
    },
  )

  it('Hard beats Very Easy far more often than not', () => {
    let hardWins = 0
    for (let seed = 1; seed <= 10; seed++) {
      if (playOut('hard', 'very-easy', seed).state.match.winner === 0)
        hardWins++
    }
    expect(hardWins).toBeGreaterThanOrEqual(8)
  })
})
