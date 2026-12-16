import { describe, expect, it } from 'vitest'
import {
  codeCount,
  DIFFICULTIES,
  isValidCode,
  marks,
  PRESETS,
  randomCode,
  score,
  type Rng,
} from './code'

/** A small seeded generator, so a code can be dealt twice and compared. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('presets', () => {
  it('match the doc', () => {
    expect(PRESETS.easy).toEqual({
      pegs: 4,
      colours: 6,
      repeats: false,
      guesses: 10,
    })
    expect(PRESETS.medium).toEqual({
      pegs: 4,
      colours: 6,
      repeats: true,
      guesses: 10,
    })
    expect(PRESETS.hard).toEqual({
      pegs: 5,
      colours: 8,
      repeats: true,
      guesses: 12,
    })
  })

  it('allow 360, 1,296 and 32,768 codes', () => {
    expect(codeCount(PRESETS.easy)).toBe(360)
    expect(codeCount(PRESETS.medium)).toBe(1296)
    expect(codeCount(PRESETS.hard)).toBe(32768)
  })

  it('offers Easy, Medium and Hard, each describing its code', () => {
    expect(DIFFICULTIES.map((d) => d.label)).toEqual(['Easy', 'Medium', 'Hard'])
    expect(DIFFICULTIES[0].blurb).toMatch(/4 pegs, 6 colours, no repeats/)
  })
})

describe('randomCode', () => {
  it('never repeats a colour on Easy', () => {
    const rng = seeded(1)
    for (let n = 0; n < 2000; n++) {
      const code = randomCode(PRESETS.easy, rng)
      expect(new Set(code).size).toBe(4)
      expect(isValidCode(PRESETS.easy, code)).toBe(true)
    }
  })

  it('may repeat a colour on Medium', () => {
    const rng = seeded(2)
    const codes = Array.from({ length: 500 }, () =>
      randomCode(PRESETS.medium, rng),
    )
    expect(codes.some((code) => new Set(code).size < code.length)).toBe(true)
  })

  it('can deal four of the same colour on Medium', () => {
    expect(randomCode(PRESETS.medium, () => 0)).toEqual([1, 1, 1, 1])
    expect(randomCode(PRESETS.medium, () => 0.999)).toEqual([6, 6, 6, 6])
  })

  it('uses five slots and eight colours on Hard', () => {
    expect(randomCode(PRESETS.hard, () => 0.999)).toEqual([8, 8, 8, 8, 8])
  })

  it('gives the same code for the same seed and difficulty', () => {
    for (const preset of Object.values(PRESETS)) {
      expect(randomCode(preset, seeded(42))).toEqual(
        randomCode(preset, seeded(42)),
      )
    }
  })

  it.each(Object.entries(PRESETS))(
    'on %s puts every colour in every slot and none outside its range',
    (_, preset) => {
      const rng = seeded(7)
      const seen = Array.from({ length: preset.pegs }, () => new Set<number>())
      for (let n = 0; n < 5000; n++) {
        const code = randomCode(preset, rng)
        expect(isValidCode(preset, code)).toBe(true)
        code.forEach((c, slot) => seen[slot].add(c))
      }
      for (const colours of seen) expect(colours.size).toBe(preset.colours)
    },
  )
})

describe('isValidCode', () => {
  it('rejects the wrong length, out-of-range colours and Easy repeats', () => {
    expect(isValidCode(PRESETS.medium, [1, 2, 3])).toBe(false)
    expect(isValidCode(PRESETS.medium, [1, 2, 3, 7])).toBe(false)
    expect(isValidCode(PRESETS.medium, [0, 2, 3, 4])).toBe(false)
    expect(isValidCode(PRESETS.easy, [1, 1, 2, 3])).toBe(false)
    expect(isValidCode(PRESETS.medium, [1, 1, 2, 3])).toBe(true)
  })
})

describe('score', () => {
  it('every peg right: four in the right place', () => {
    expect(score([1, 2, 3, 4], [1, 2, 3, 4])).toEqual({ right: 4, wrong: 0 })
  })

  it('right colours all misplaced: four in the wrong place', () => {
    expect(score([1, 2, 3, 4], [4, 3, 2, 1])).toEqual({ right: 0, wrong: 4 })
  })

  it('no colour in the code: no marks', () => {
    expect(score([1, 2, 3, 4], [5, 6, 5, 6])).toEqual({ right: 0, wrong: 0 })
  })

  it('counts extra copies in the guess once', () => {
    expect(score([1, 2, 3, 4], [1, 1, 1, 1])).toEqual({ right: 1, wrong: 0 })
  })

  it('counts repeated colours in the code when all are misplaced', () => {
    expect(score([1, 1, 2, 2], [2, 2, 1, 1])).toEqual({ right: 0, wrong: 4 })
  })

  it('counts right place before wrong place', () => {
    expect(score([1, 1, 2, 3], [1, 2, 1, 1])).toEqual({ right: 1, wrong: 2 })
  })

  it('scores five-peg codes the same way', () => {
    expect(score([8, 1, 8, 2, 3], [8, 8, 8, 8, 8])).toEqual({
      right: 2,
      wrong: 0,
    })
    expect(score([8, 1, 8, 2, 3], [1, 8, 3, 8, 2])).toEqual({
      right: 0,
      wrong: 5,
    })
  })

  it('never totals more than the code length, and only the code scores all right', () => {
    const rng = seeded(9)
    const preset = PRESETS.medium
    for (let n = 0; n < 3000; n++) {
      const code = randomCode(preset, rng)
      const guess = randomCode(preset, rng)
      const { right, wrong } = score(code, guess)
      expect(right).toBeGreaterThanOrEqual(0)
      expect(wrong).toBeGreaterThanOrEqual(0)
      expect(right + wrong).toBeLessThanOrEqual(4)
      expect(right === 4).toBe(code.join() === guess.join())
    }
  })
})

describe('marks', () => {
  it('orders solid, then rings, then dots -- never by slot', () => {
    // Code 1 2 3 4, guess 3 2 5 6: slot 2 is right, slot 1 is a misplaced 3.
    // The marks still start with the solid one.
    const feedback = score([1, 2, 3, 4], [3, 2, 5, 6])
    expect(feedback).toEqual({ right: 1, wrong: 1 })
    expect(marks(feedback, 4)).toEqual(['right', 'wrong', 'none', 'none'])
  })

  it('draws one mark per peg', () => {
    expect(marks({ right: 0, wrong: 0 }, 5)).toEqual(Array(5).fill('none'))
    expect(marks({ right: 5, wrong: 0 }, 5)).toEqual(Array(5).fill('right'))
  })
})
