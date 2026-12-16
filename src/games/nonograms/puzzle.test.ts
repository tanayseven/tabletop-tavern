import { describe, expect, it } from 'vitest'
import {
  clueOf,
  DIFFICULTIES,
  generate,
  MAX_ATTEMPTS,
  parsePuzzle,
  REFERENCE_PUZZLE,
  solvableByLines,
  solveByLines,
  type Clue,
  type Puzzle,
  type Rng,
} from './puzzle'

/** A small seeded generator, so a failing case can be replayed. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** `'#'`/`'.'` per row, for comparing a whole grid at a glance. */
function picture(size: number, cells: readonly (boolean | null)[]): string[] {
  return Array.from({ length: size }, (_, r) =>
    cells
      .slice(r * size, r * size + size)
      .map((v) => (v === null ? '?' : v ? '#' : '.'))
      .join(''),
  )
}

/**
 * Counts solutions up to `limit` by trying every arrangement of each row in
 * turn and checking columns as it goes. Independent of the line reasoning
 * under test, so it can catch that reasoning claiming too much.
 */
function countSolutions(
  size: number,
  rows: readonly Clue[],
  columns: readonly Clue[],
  limit = 2,
): number {
  const options: number[][] = rows.map((clue) => {
    const list: number[] = []
    for (let mask = 0; mask < 1 << size; mask++) {
      const line = Array.from(
        { length: size },
        (_, i) => (mask & (1 << i)) !== 0,
      )
      if (clueOf(line).join(' ') === clue.join(' ')) list.push(mask)
    }
    return list
  })

  // A column is still possible if its prefix can grow into its clue.
  const prefixFits = (col: boolean[], clue: Clue, complete: boolean) => {
    const runs = clueOf(col)
    const want = clue[0] === 0 ? [] : [...clue]
    const got = runs[0] === 0 ? [] : runs
    if (complete) return got.join(' ') === want.join(' ')
    if (got.length > want.length) return false
    const open = col[col.length - 1] === true
    for (let k = 0; k < got.length; k++) {
      const last = k === got.length - 1
      if (last && open ? got[k] > want[k] : got[k] !== want[k]) return false
    }
    return true
  }

  let found = 0
  const chosen: number[] = []
  const search = (r: number) => {
    if (found >= limit) return
    if (r === size) {
      found++
      return
    }
    for (const mask of options[r]) {
      chosen[r] = mask
      let ok = true
      for (let c = 0; c < size && ok; c++) {
        const col = chosen.slice(0, r + 1).map((m) => (m & (1 << c)) !== 0)
        ok = prefixFits(col, columns[c], r === size - 1)
      }
      if (ok) search(r + 1)
    }
  }
  search(0)
  return found
}

function solutionCount(p: Puzzle): number {
  return countSolutions(p.size, p.rows, p.columns)
}

describe('clueOf', () => {
  it('lists the runs of shaded cells in order', () => {
    expect(clueOf([true, true, true, false, true])).toEqual([3, 1])
    expect(clueOf([false, true, false, true, true])).toEqual([1, 2])
  })

  it('ignores empty cells before the first run and after the last', () => {
    expect(clueOf([false, false, true, true, false])).toEqual([2])
  })

  it('gives a line with no shaded cells the clue 0', () => {
    expect(clueOf([false, false, false, false, false])).toEqual([0])
  })
})

describe('parsePuzzle', () => {
  it('reads row clues left to right and column clues top to bottom', () => {
    const p = parsePuzzle(['##.#.', '.....', '#...#', '#.#.#', '#####'])
    expect(p.rows).toEqual([[2, 1], [0], [1, 1], [1, 1, 1], [5]])
    expect(p.columns).toEqual([[1, 3], [1, 1], [2], [1, 1], [3]])
  })

  it('rejects a ragged grid', () => {
    expect(() => parsePuzzle(['##', '#'])).toThrow()
  })
})

describe('solveByLines', () => {
  it('finishes the reference puzzle by reasoning alone', () => {
    const p = REFERENCE_PUZZLE
    const known = solveByLines(p.size, p.rows, p.columns)
    expect(known).not.toBeNull()
    expect(picture(p.size, known!)).toEqual([
      '..#..',
      '.###.',
      '#####',
      '.#.#.',
      '.###.',
    ])
    expect(solutionCount(p)).toBe(1)
  })

  it('settles a "3 1" clue on five cells the only way it fits', () => {
    const known = solveByLines(
      5,
      [[3, 1], [0], [0], [0], [0]],
      [[1], [1], [1], [0], [1]],
    )
    expect(picture(5, known!)[0]).toBe('###.#')
  })

  it('leaves a puzzle with two solutions unfinished', () => {
    // A 2x2 diagonal: either diagonal fits every clue.
    const p = parsePuzzle(['#.', '.#'])
    expect(solutionCount(p)).toBe(2)
    expect(solvableByLines(p)).toBe(false)
  })

  it('reports clues that contradict each other', () => {
    expect(solveByLines(2, [[2], [2]], [[0], [0]])).toBeNull()
  })
})

describe('generate', () => {
  it('gives grids of 5 by 5, 8 by 8 and 10 by 10', () => {
    expect(generate('easy', seeded(1)).size).toBe(5)
    expect(generate('medium', seeded(1)).size).toBe(8)
    expect(generate('hard', seeded(1)).size).toBe(10)
    expect(DIFFICULTIES.map((d) => d.size)).toEqual([5, 8, 10])
  })

  it('always gives one solution, reachable one line at a time', () => {
    for (const { id } of DIFFICULTIES) {
      for (let seed = 1; seed <= 25; seed++) {
        const p = generate(id, seeded(seed))
        expect(solvableByLines(p), `${id} seed ${seed}`).toBe(true)
        expect(solutionCount(p), `${id} seed ${seed}`).toBe(1)
      }
    }
  })

  it('reads its clues off its own solution', () => {
    const p = generate('medium', seeded(7))
    const again = parsePuzzle(picture(p.size, p.solution))
    expect(again.rows).toEqual(p.rows)
    expect(again.columns).toEqual(p.columns)
  })

  it('shades a little over half of each grid on average', () => {
    let shaded = 0
    let cells = 0
    for (let seed = 1; seed <= 40; seed++) {
      const p = generate('hard', seeded(seed))
      shaded += p.solution.filter(Boolean).length
      cells += p.solution.length
    }
    expect(shaded / cells).toBeGreaterThan(0.5)
    expect(shaded / cells).toBeLessThan(0.7)
  })

  it('appears in well under a second, even at Hard', () => {
    const started = performance.now()
    for (let seed = 1; seed <= 20; seed++) generate('hard', seeded(seed))
    // Twenty puzzles in a fraction of the budget one is allowed.
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('never repeats the puzzle it is told to avoid', () => {
    // Generate once, counting the rng calls it took...
    let used = 0
    const counting = seeded(3)
    const first = generate('easy', () => (used++, counting()))

    // ...then replay exactly those calls, so the next grid it builds is the
    // same one, followed by fresh numbers.
    let calls = 0
    const replay = seeded(3)
    const fresh = seeded(99)
    const sticky: Rng = () => (calls++ < used ? replay() : fresh())
    const second = generate('easy', sticky, first)
    expect(calls).toBeGreaterThan(used)
    expect(second.solution).not.toEqual(first.solution)
  })

  it('gives two different puzzles in a row at the same difficulty', () => {
    const rng = seeded(11)
    const a = generate('easy', rng)
    const b = generate('easy', rng, a)
    expect(b.solution).not.toEqual(a.solution)
  })

  it('still returns a solvable puzzle if every attempt fails', () => {
    // An rng stuck on the diagonal: every row and column reads "1", which
    // 120 grids fit, so line reasoning settles nothing and the generator
    // must fall back.
    let i = 0
    const diagonal: Rng = () => {
      const cell = i++ % 25
      return Math.floor(cell / 5) === cell % 5 ? 0 : 0.99
    }
    const p = generate('easy', diagonal)
    expect(i).toBe(MAX_ATTEMPTS * 25)
    expect(solvableByLines(p)).toBe(true)
  })
})
