import { describe, expect, it } from 'vitest'
import { ladderShape, snakeShape } from './drawing'
import {
  isValidSeed,
  jumpTarget,
  layoutFor,
  layoutProblems,
  NAMED_LAYOUTS,
  newSeed,
  randomLayout,
  RANDOM_LIMITS,
  squarePosition,
  type Layout,
} from './layouts'

/** A layout as the doc writes it: "4 to 25, ..." pairs, sorted by start. */
function pairs(layout: Layout) {
  return {
    ladders: layout.ladders.map((j) => [j.from, j.to]),
    snakes: layout.snakes.map((j) => [j.from, j.to]),
  }
}

describe('squarePosition', () => {
  it('puts square 1 in the bottom-left corner', () => {
    expect(squarePosition(1)).toEqual({ row: 9, column: 0 })
  })

  it('runs the bottom row left to right to 10', () => {
    expect(squarePosition(10)).toEqual({ row: 9, column: 9 })
  })

  it('runs the next row right to left from 11', () => {
    expect(squarePosition(11)).toEqual({ row: 8, column: 9 })
    expect(squarePosition(20)).toEqual({ row: 8, column: 0 })
    expect(squarePosition(21)).toEqual({ row: 7, column: 0 })
  })

  it('ends at 100 in the top-left corner', () => {
    expect(squarePosition(100)).toEqual({ row: 0, column: 0 })
  })

  it('gives every square its own place on the grid', () => {
    const places = new Set(
      Array.from({ length: 100 }, (_, k) => {
        const { row, column } = squarePosition(k + 1)
        return `${row},${column}`
      }),
    )
    expect(places.size).toBe(100)
  })
})

describe('named layouts', () => {
  it('loads Classic-style as listed', () => {
    expect(pairs(NAMED_LAYOUTS.classic)).toEqual({
      ladders: [
        [4, 25],
        [9, 31],
        [21, 42],
        [28, 76],
        [36, 57],
        [50, 67],
        [71, 92],
        [80, 99],
      ],
      snakes: [
        [32, 10],
        [47, 26],
        [62, 18],
        [74, 53],
        [88, 24],
        [95, 56],
        [98, 79],
      ],
    })
  })

  it('loads Long ladders as listed', () => {
    expect(pairs(NAMED_LAYOUTS.long)).toEqual({
      ladders: [
        [2, 38],
        [7, 53],
        [15, 64],
        [33, 84],
        [41, 96],
      ],
      snakes: [
        [23, 12],
        [45, 34],
        [59, 47],
        [77, 66],
        [92, 83],
        [99, 88],
      ],
    })
  })

  it('loads Snake pit as listed', () => {
    expect(pairs(NAMED_LAYOUTS.pit)).toEqual({
      ladders: [
        [6, 27],
        [19, 40],
        [52, 73],
        [68, 89],
      ],
      snakes: [
        [17, 3],
        [31, 8],
        [44, 22],
        [49, 11],
        [58, 35],
        [63, 42],
        [79, 57],
        [86, 65],
        [91, 70],
        [94, 51],
        [97, 76],
      ],
    })
  })

  it.each(Object.entries(NAMED_LAYOUTS))(
    '%s keeps the first three layout rules',
    (_, layout) => {
      expect(layoutProblems(layout)).toEqual([])
    },
  )
})

describe('layoutProblems', () => {
  it('catches two things starting on one square', () => {
    const layout = {
      ladders: [{ from: 5, to: 20 }],
      snakes: [{ from: 5, to: 2 }],
    }
    expect(layoutProblems(layout)).toContain('square 5 starts more than one')
  })

  it('catches anything starting or ending on 1 or 100', () => {
    expect(
      layoutProblems({ ladders: [{ from: 80, to: 100 }], snakes: [] }),
    ).toHaveLength(1)
    expect(
      layoutProblems({ ladders: [], snakes: [{ from: 20, to: 1 }] }),
    ).toHaveLength(1)
  })

  it('catches a chain', () => {
    const layout = {
      ladders: [{ from: 5, to: 30 }],
      snakes: [{ from: 30, to: 12 }],
    }
    expect(layoutProblems(layout)).toContain('5 to 30 chains')
  })

  it('holds random layouts to the stricter rules too', () => {
    // Fine as a named layout, but too few of each and too short for a
    // random one.
    const layout = {
      ladders: [{ from: 5, to: 8 }],
      snakes: [{ from: 50, to: 45 }],
    }
    expect(layoutProblems(layout)).toEqual([])
    expect(layoutProblems(layout, true).length).toBeGreaterThan(0)
  })
})

describe('randomLayout', () => {
  it('keeps every layout rule, whatever the seed', () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const problems = layoutProblems(randomLayout(seed), true)
      if (problems.length > 0) {
        throw new Error(`seed ${seed}: ${problems.join('; ')}`)
      }
    }
  })

  it('keeps the rules at the ends of the seed range', () => {
    for (const seed of [1, 2, 999_998, 999_999]) {
      expect(layoutProblems(randomLayout(seed), true)).toEqual([])
    }
  })

  it('always makes the same layout from the same seed', () => {
    for (const seed of [1, 42, 123_456, 999_999]) {
      expect(randomLayout(seed)).toEqual(randomLayout(seed))
    }
  })

  it('makes different layouts from different seeds', () => {
    const boards = new Set(
      Array.from({ length: 50 }, (_, k) => JSON.stringify(randomLayout(k + 1))),
    )
    expect(boards.size).toBe(50)
  })

  it('uses the whole range of counts', () => {
    const counts = new Set<number>()
    for (let seed = 1; seed <= 500; seed++) {
      const layout = randomLayout(seed)
      counts.add(layout.ladders.length)
      counts.add(layout.snakes.length)
    }
    for (let n = RANDOM_LIMITS.fewest; n <= RANDOM_LIMITS.most; n++) {
      expect(counts).toContain(n)
    }
  })
})

describe('seeds', () => {
  it('accepts whole numbers from 1 to 999,999 only', () => {
    expect(isValidSeed(1)).toBe(true)
    expect(isValidSeed(999_999)).toBe(true)
    expect(isValidSeed(0)).toBe(false)
    expect(isValidSeed(1_000_000)).toBe(false)
    expect(isValidSeed(2.5)).toBe(false)
    expect(isValidSeed(Number.NaN)).toBe(false)
  })

  it('picks new seeds within range', () => {
    expect(newSeed(() => 0)).toBe(1)
    expect(newSeed(() => 0.999_999_9)).toBe(999_999)
  })

  it('maps Random to the seeded layout and the rest to their names', () => {
    expect(layoutFor('random', 7)).toEqual(randomLayout(7))
    expect(layoutFor('pit', 7)).toBe(NAMED_LAYOUTS.pit)
  })
})

describe('jumpTarget', () => {
  const classic = NAMED_LAYOUTS.classic

  it('climbs from a ladder foot and slides from a snake head', () => {
    expect(jumpTarget(classic, 28)).toBe(76)
    expect(jumpTarget(classic, 98)).toBe(79)
  })

  it('does nothing on a ladder top or a snake tail', () => {
    expect(jumpTarget(classic, 76)).toBe(76)
    expect(jumpTarget(classic, 79)).toBe(79)
  })
})

describe('drawing', () => {
  it('draws a ladder as two rails and some rungs between its squares', () => {
    const shape = ladderShape({ from: 1, to: 21 })
    expect(shape.rails).toHaveLength(2)
    expect(shape.rungs.length).toBeGreaterThanOrEqual(1)
    // Square 1 is the bottom-left; 21 two rows straight above it.
    const xs = shape.rails.flatMap((r) => [r.x1, r.x2])
    expect(Math.min(...xs)).toBeCloseTo(0.34)
    expect(Math.max(...xs)).toBeCloseTo(0.66)
  })

  it('draws a snake as a path with its head on the head square', () => {
    const shape = snakeShape({ from: 98, to: 79 })
    expect(shape.body.startsWith('M ')).toBe(true)
    // 98 sits in the top row, third from the left.
    expect(shape.head).toEqual({ cx: 2.5, cy: 0.5 })
  })
})
