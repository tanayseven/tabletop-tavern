import { describe, expect, it } from 'vitest'
import {
  candidates,
  chooseWords,
  DIFFICULTIES,
  generate,
  isFair,
  isPalindrome,
  lineCells,
  occurrences,
  optionFor,
  parsePuzzle,
  related,
  segment,
  type Direction,
  type Puzzle,
  type PuzzleDifficulty,
} from './puzzle'
import { BLOCKED, THEME_NAMES, THEMES } from './words'
import { seededRng } from '../shared/random'

const LEVELS: PuzzleDifficulty[] = ['easy', 'medium', 'hard']

/** Puzzles per difficulty in the many-puzzles checks. */
const RUNS = 120

function many(difficulty: PuzzleDifficulty): Puzzle[] {
  return Array.from({ length: RUNS }, (_, i) =>
    generate(difficulty, 'surprise', seededRng(1000 + i)),
  )
}

const PUZZLES = Object.fromEntries(
  LEVELS.map((level) => [level, many(level)]),
) as Record<PuzzleDifficulty, Puzzle[]>

function directionsUsed(puzzles: Puzzle[]): Set<Direction> {
  return new Set(puzzles.flatMap((p) => p.placements.map((x) => x.direction)))
}

describe('difficulties', () => {
  it('Easy is 8 by 8 with 6 words', () => {
    const p = generate('easy', 'Fruit', seededRng(1))
    expect(p.size).toBe(8)
    expect(p.letters).toHaveLength(64)
    expect(p.placements).toHaveLength(6)
  })

  it('Medium is 10 by 10 with 8 words', () => {
    const p = generate('medium', 'Fruit', seededRng(1))
    expect(p.size).toBe(10)
    expect(p.letters).toHaveLength(100)
    expect(p.placements).toHaveLength(8)
  })

  it('Hard is 11 by 11 with 10 words', () => {
    const p = generate('hard', 'Fruit', seededRng(1))
    expect(p.size).toBe(11)
    expect(p.letters).toHaveLength(121)
    expect(p.placements).toHaveLength(10)
  })

  it('has exactly three levels, and no Very Easy', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(['easy', 'medium', 'hard'])
  })
})

describe('generate', () => {
  it('hides every Easy word left to right or top to bottom', () => {
    expect([...directionsUsed(PUZZLES.easy)].sort()).toEqual(['E', 'S'])
  })

  it('uses only the four forward directions on Medium', () => {
    expect([...directionsUsed(PUZZLES.medium)].sort()).toEqual([
      'E',
      'NE',
      'S',
      'SE',
    ])
  })

  it('may use all eight directions on Hard', () => {
    expect(directionsUsed(PUZZLES.hard).size).toBe(8)
  })

  it('makes the same puzzle from the same puzzle number', () => {
    for (const level of LEVELS) {
      const a = generate(level, 'surprise', seededRng(77))
      const b = generate(level, 'surprise', seededRng(77))
      expect(a).toEqual(b)
    }
    expect(generate('hard', 'Birds', seededRng(1))).not.toEqual(
      generate('hard', 'Birds', seededRng(2)),
    )
  })

  it('keeps the chosen theme, and picks one for "Surprise me"', () => {
    expect(generate('easy', 'At sea', seededRng(3)).theme).toBe('At sea')
    const themes = new Set(PUZZLES.easy.map((p) => p.theme))
    expect(themes.size).toBeGreaterThan(5)
    for (const t of themes) expect(THEME_NAMES).toContain(t)
  })

  it.each(LEVELS)(
    'hides every listed word exactly once across many %s puzzles',
    (level) => {
      for (const p of PUZZLES[level]) {
        for (const { word, cells } of p.placements) {
          const found = occurrences(p.letters, p.size, word)
          expect(found).toEqual([cells])
        }
      }
    },
  )

  it.each(LEVELS)('lists %s words of the right lengths', (level) => {
    const { minLength, maxLength } = optionFor(level)
    for (const p of PUZZLES[level]) {
      for (const { word } of p.placements) {
        expect(word.length).toBeGreaterThanOrEqual(minLength)
        expect(word.length).toBeLessThanOrEqual(maxLength)
        expect(word).toMatch(/^[A-Z]+$/)
      }
    }
  })

  it.each(LEVELS)(
    'never lists a %s word inside another, nor a palindrome',
    (level) => {
      for (const p of PUZZLES[level]) {
        const words = p.placements.map((x) => x.word)
        for (const w of words) expect(isPalindrome(w)).toBe(false)
        for (let i = 0; i < words.length; i++) {
          for (let j = i + 1; j < words.length; j++) {
            expect(related(words[i], words[j])).toBe(false)
          }
        }
      }
    },
  )

  it('lists the words alphabetically', () => {
    for (const p of PUZZLES.medium) {
      const words = p.placements.map((x) => x.word)
      expect(words).toEqual([...words].sort())
    }
  })

  it('draws Hard filler only from the hidden words', () => {
    for (const p of PUZZLES.hard) {
      const own = new Set(p.placements.flatMap((x) => [...x.word]))
      for (const letter of p.letters) expect(own.has(letter)).toBe(true)
    }
  })

  it('fills every cell with one capital letter', () => {
    for (const level of LEVELS) {
      for (const p of PUZZLES[level]) {
        for (const letter of p.letters) expect(letter).toMatch(/^[A-Z]$/)
      }
    }
  })

  it.each(LEVELS)(
    'never lays two %s words along the same line on top of each other',
    (level) => {
      const axis = (d: Direction) =>
        ({ E: 0, W: 0, S: 1, N: 1, SE: 2, NW: 2, NE: 3, SW: 3 })[d]
      for (const p of PUZZLES[level]) {
        const ps = p.placements
        for (let i = 0; i < ps.length; i++) {
          for (let j = i + 1; j < ps.length; j++) {
            const shared = ps[i].cells.filter((k) => ps[j].cells.includes(k))
            expect(shared.length).toBeLessThanOrEqual(1)
            if (shared.length === 1) {
              expect(axis(ps[i].direction)).not.toBe(axis(ps[j].direction))
            }
          }
        }
      }
    },
  )

  it('never lets the filler spell a blocked word', () => {
    for (const level of LEVELS) {
      for (const p of PUZZLES[level]) {
        for (const bad of BLOCKED) {
          expect(occurrences(p.letters, p.size, bad)).toEqual([])
        }
      }
    }
  })

  it('can make every theme at every difficulty', () => {
    for (const theme of THEME_NAMES) {
      for (const level of LEVELS) {
        expect(() => generate(level, theme, seededRng(5))).not.toThrow()
      }
    }
  })
})

describe('the theme lists', () => {
  it('has eleven themes of roughly twenty words', () => {
    expect(THEME_NAMES).toHaveLength(11)
    for (const theme of THEME_NAMES) {
      expect(THEMES[theme].length).toBeGreaterThanOrEqual(18)
      expect(new Set(THEMES[theme]).size).toBe(THEMES[theme].length)
      for (const w of THEMES[theme]) expect(w).toMatch(/^[A-Z]+$/)
    }
  })

  it('offers enough unrelated words for every difficulty', () => {
    for (const theme of THEME_NAMES) {
      for (const level of LEVELS) {
        expect(candidates(theme, level).length).toBeGreaterThanOrEqual(
          optionFor(level).count + 2,
        )
        expect(chooseWords(theme, level, seededRng(9))).not.toBeNull()
      }
    }
  })
})

describe('segment', () => {
  it('runs along a row, a column or an exact diagonal, either way', () => {
    expect(segment(8, 0, 3)).toEqual([0, 1, 2, 3])
    expect(segment(8, 3, 0)).toEqual([3, 2, 1, 0])
    expect(segment(8, 1, 25)).toEqual([1, 9, 17, 25])
    expect(segment(8, 0, 27)).toEqual([0, 9, 18, 27])
    expect(segment(8, 56, 35)).toEqual([56, 49, 42, 35])
  })

  it('refuses anything that is not a straight line', () => {
    expect(segment(8, 0, 10)).toBeNull()
    expect(segment(8, 0, 17)).toBeNull()
  })

  it('needs two different cells', () => {
    expect(segment(8, 5, 5)).toBeNull()
  })
})

describe('lineCells', () => {
  it('stops at the edge of the grid', () => {
    expect(lineCells(5, 0, 3, 'E', 3)).toBeNull()
    expect(lineCells(5, 0, 2, 'E', 3)).toEqual([2, 3, 4])
    expect(lineCells(5, 4, 0, 'NE', 3)).toEqual([20, 16, 12])
  })
})

describe('isFair', () => {
  it('rejects a grid where a listed word reads twice', () => {
    const p = parsePuzzle(
      ['OVENX', 'QJZUM', 'GYCQJ', 'XZUMG', 'QJXZU'],
      ['OVEN'],
    )
    expect(isFair(p.letters, p.size, p.placements)).toBe(true)

    const twice = [...p.letters]
    // NEVO, written right to left in the bottom row, is a second OVEN.
    ;['N', 'E', 'V', 'O'].forEach((ch, i) => (twice[20 + i] = ch))
    expect(isFair(twice, p.size, p.placements)).toBe(false)
  })

  it('rejects a grid whose filler spells a blocked word', () => {
    const p = parsePuzzle(
      ['OVENX', 'QJZUM', 'GYCQJ', 'XZUMG', 'QJXZU'],
      ['OVEN'],
    )
    const rude = [...p.letters]
    ;[...BLOCKED[0]].forEach((ch, i) => (rude[5 + i * 5] = ch))
    expect(isFair(rude, p.size, p.placements)).toBe(false)
  })
})

describe('parsePuzzle', () => {
  it('finds each word and the way it reads', () => {
    const p = parsePuzzle(
      ['SQJXT', 'ZTUSQ', 'JXOZU', 'QRJRX', 'FUZJM'],
      ['STORM', 'FROST'],
    )
    expect(p.placements.map((x) => [x.word, x.direction])).toEqual([
      ['FROST', 'NE'],
      ['STORM', 'SE'],
    ])
  })

  it('refuses a word that is missing or appears twice', () => {
    expect(() => parsePuzzle(['AB', 'CD'], ['XY'])).toThrow()
    expect(() => parsePuzzle(['AB', 'AB'], ['AB'])).toThrow()
  })
})
