import { describe, expect, it } from 'vitest'
import {
  arrow,
  arrowTarget,
  canSlide,
  deal,
  isSolvable,
  isSolved,
  LEVELS,
  newGame,
  randomWalk,
  scramble,
  slideTiles,
  solvedTiles,
  tap,
  uniformShuffle,
  type Cell,
  type Game,
  type Level,
} from './game'

/** A seeded generator, so a run of deals is repeatable. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/**
 * Reads a board from four rows of space-separated numbers, '.' for the space:
 * `board('1 2 3 4', '5 6 7 8', '9 10 11 12', '13 14 15 .')`.
 */
function board(...rows: string[]): Cell[] {
  return rows
    .join(' ')
    .split(/\s+/)
    .map((cell) => (cell === '.' ? null : Number(cell)))
}

function game(tiles: Cell[], moves = 0): Game {
  return { tiles, moves, level: 'easy' }
}

/** Space at row 2 column 2 (index 5): two slides from home, so solvable. */
const MIDDLE = board('1 2 3 4', '5 . 7 8', '9 6 11 12', '13 10 14 15')

const LEVEL_IDS: Level[] = LEVELS.map((level) => level.id)

describe('isSolved', () => {
  it('accepts 1 to 15 in order with the space bottom-right', () => {
    expect(isSolved(solvedTiles())).toBe(true)
  })

  it('rejects reading order with the space anywhere else', () => {
    // Tiles still read 1 to 15, but the space is top-left.
    expect(
      isSolved(board('. 1 2 3', '4 5 6 7', '8 9 10 11', '12 13 14 15')),
    ).toBe(false)
    expect(
      isSolved(board('1 2 3 4', '5 6 7 8', '9 10 11 12', '13 14 . 15')),
    ).toBe(false)
  })
})

describe('isSolvable', () => {
  it('accepts the solved board and anything a slide reaches', () => {
    expect(isSolvable(solvedTiles())).toBe(true)
    expect(isSolvable(MIDDLE)).toBe(true)
  })

  it('rejects the classic 14-15 swap', () => {
    expect(
      isSolvable(board('1 2 3 4', '5 6 7 8', '9 10 11 12', '13 15 14 .')),
    ).toBe(false)
  })

  it('stays true over a long run of legal slides', () => {
    const { tiles } = randomWalk(500, seeded(7))
    expect(isSolvable(tiles)).toBe(true)
  })
})

describe('slideTiles', () => {
  const solved = solvedTiles()

  it('slides a tile beside the space into it, one move', () => {
    const { tiles, shifted } = slideTiles(solved, 14)
    expect(shifted).toBe(1)
    expect(tiles[15]).toBe(15)
    expect(tiles[14]).toBeNull()
  })

  it('slides two tiles along the row, two moves', () => {
    const { tiles, shifted } = slideTiles(solved, 13)
    expect(shifted).toBe(2)
    expect(tiles.slice(12)).toEqual([13, null, 14, 15])
  })

  it('slides two tiles along the column, two moves', () => {
    const { tiles, shifted } = slideTiles(solved, 7)
    expect(shifted).toBe(2)
    expect([tiles[7], tiles[11], tiles[15]]).toEqual([null, 8, 12])
  })

  it('slides three tiles at once, three moves', () => {
    const { tiles, shifted } = slideTiles(solved, 12)
    expect(shifted).toBe(3)
    expect(tiles.slice(12)).toEqual([null, 13, 14, 15])
  })

  it('works towards the space in every direction', () => {
    // Space at index 5: up, down, left and right of it.
    expect(slideTiles(MIDDLE, 1).tiles.slice(0, 8)).toEqual([
      1,
      null,
      3,
      4,
      5,
      2,
      7,
      8,
    ])
    expect(slideTiles(MIDDLE, 13).tiles[5]).toBe(6)
    expect(slideTiles(MIDDLE, 13).tiles[9]).toBe(10)
    expect(slideTiles(MIDDLE, 4).tiles.slice(4, 8)).toEqual([null, 5, 7, 8])
    expect(slideTiles(MIDDLE, 7).tiles.slice(4, 8)).toEqual([5, 7, 8, null])
  })

  it('does nothing for a tile in neither the row nor the column', () => {
    const result = slideTiles(solved, 0)
    expect(result.shifted).toBe(0)
    expect(result.tiles).toBe(solved)
  })

  it('does nothing for the space itself', () => {
    const result = slideTiles(solved, 15)
    expect(result.shifted).toBe(0)
    expect(result.tiles).toBe(solved)
  })
})

describe('canSlide', () => {
  it('is true along the space row and column only', () => {
    const slidable = solvedTiles()
      .map((_, i) => i)
      .filter((i) => canSlide(solvedTiles(), i))
    expect(slidable).toEqual([3, 7, 11, 12, 13, 14])
  })
})

describe('tap', () => {
  it('adds one move per tile shifted', () => {
    const start = game(MIDDLE)
    expect(tap(start, 6).moves).toBe(1)
    expect(tap(start, 7).moves).toBe(2)
    expect(tap(start, 13).moves).toBe(2)
  })

  it('returns the same game, and no move, when nothing slides', () => {
    const start = game(MIDDLE, 4)
    expect(tap(start, 0)).toBe(start)
    expect(tap(start, 5)).toBe(start)
  })

  it('counts a slide and its undo as two moves', () => {
    const once = tap(game(MIDDLE), 6)
    // Tile 7 now sits at 5; tapping it slides it straight back.
    const back = tap(once, 5)
    expect(back.tiles).toEqual(MIDDLE)
    expect(back.moves).toBe(2)
  })

  it('solves at once on the completing slide', () => {
    // Two slides from home: tile 11 below the space, then 15 beside it.
    const start = game(board('1 2 3 4', '5 6 7 8', '9 10 . 12', '13 14 11 15'))
    const unsolved = tap(start, 14)
    expect(isSolved(unsolved.tiles)).toBe(false)
    const solved = tap(unsolved, 15)
    expect(isSolved(solved.tiles)).toBe(true)
    expect(solved.moves).toBe(2)
  })

  it('counts every tile of a solving line slide', () => {
    const start = game(
      board('1 2 3 4', '5 6 7 8', '9 10 11 12', '. 13 14 15'),
      5,
    )
    const solved = tap(start, 15)
    expect(isSolved(solved.tiles)).toBe(true)
    expect(solved.moves).toBe(8)
  })

  it('ignores every tap once solved', () => {
    const solved = game(solvedTiles(), 12)
    expect(tap(solved, 14)).toBe(solved)
    expect(tap(solved, 12)).toBe(solved)
  })
})

describe('arrow', () => {
  it('moves the tile on the far side of the space in the arrow direction', () => {
    const start = game(MIDDLE)
    // Left takes the tile on the space's right.
    expect(arrowTarget(MIDDLE, 'left')).toBe(6)
    expect(arrow(start, 'left').tiles[5]).toBe(7)
    expect(arrowTarget(MIDDLE, 'right')).toBe(4)
    expect(arrow(start, 'right').tiles[5]).toBe(5)
    // Up takes the tile below; Down the tile above.
    expect(arrowTarget(MIDDLE, 'up')).toBe(9)
    expect(arrow(start, 'up').tiles[5]).toBe(6)
    expect(arrowTarget(MIDDLE, 'down')).toBe(1)
    expect(arrow(start, 'down').tiles[5]).toBe(2)
    for (const direction of ['left', 'right', 'up', 'down'] as const) {
      expect(arrow(start, direction).moves).toBe(1)
    }
  })

  it('does nothing when the space is against that edge', () => {
    // Space bottom-right: nothing to its right or below it.
    const start = game(board('1 2 3 4', '5 6 7 8', '9 10 11 12', '13 15 14 .'))
    expect(arrowTarget(start.tiles, 'left')).toBeNull()
    expect(arrowTarget(start.tiles, 'up')).toBeNull()
    expect(arrow(start, 'left')).toBe(start)
    expect(arrow(start, 'up')).toBe(start)
  })

  it('does nothing once solved', () => {
    const solved = game(solvedTiles(), 3)
    expect(arrow(solved, 'right')).toBe(solved)
    expect(arrow(solved, 'down')).toBe(solved)
  })
})

describe('randomWalk', () => {
  /** Where the space stood before each slide of `path`. */
  function spacesBefore(path: number[]): number[] {
    return [15, ...path.slice(0, -1)]
  }

  it('can be undone in at most as many moves as it made', () => {
    const { tiles, path } = randomWalk(20, seeded(3))
    // Each slide was legal, so tapping where the space was before it, last
    // slide first, walks the board home.
    let back: readonly Cell[] = tiles
    for (const cell of spacesBefore(path).reverse()) {
      back = slideTiles(back, cell).tiles
    }
    expect(path).toHaveLength(20)
    expect(isSolved(back)).toBe(true)
  })

  it('never slides straight back the tile it just moved', () => {
    const { path } = randomWalk(200, seeded(11))
    const before = spacesBefore(path)
    // The space returning to where it stood one slide ago would be an undo.
    for (let k = 1; k < path.length; k++) {
      expect(path[k]).not.toBe(before[k - 1])
    }
  })
})

describe('uniformShuffle', () => {
  it('always gives a solvable arrangement of all sixteen cells', () => {
    const rng = seeded(99)
    for (let n = 0; n < 2000; n++) {
      const tiles = uniformShuffle(rng)
      expect(isSolvable(tiles)).toBe(true)
      expect([...tiles].sort()).toEqual([...solvedTiles()].sort())
    }
  })
})

describe('deal', () => {
  it('is never solved and always solvable, at every level', () => {
    const rng = seeded(2026)
    for (const level of LEVEL_IDS) {
      for (let n = 0; n < 2000; n++) {
        const tiles = deal(level, rng)
        expect(isSolved(tiles)).toBe(false)
        expect(isSolvable(tiles)).toBe(true)
      }
    }
  })

  it('still ends, unsolved, with a degenerate generator', () => {
    for (const level of LEVEL_IDS) {
      for (const rng of [() => 0, () => 0.999999]) {
        const tiles = deal(level, rng)
        expect(isSolved(tiles)).toBe(false)
        expect(isSolvable(tiles)).toBe(true)
      }
    }
  })

  it('scrambles each level more than the one before', () => {
    const average = (level: Level) => {
      const rng = seeded(5)
      let total = 0
      for (let n = 0; n < 500; n++) total += scramble(deal(level, rng))
      return total / 500
    }
    const easy = average('easy')
    const medium = average('medium')
    const hard = average('hard')
    expect(easy).toBeLessThan(medium)
    expect(medium).toBeLessThan(hard)
    // An Easy deal is light: no further from home than its 20 slides allow.
    expect(easy).toBeLessThanOrEqual(20)
    // A Hard deal is thoroughly scrambled: a uniform shuffle averages about
    // 40 rows-plus-columns from home.
    expect(hard).toBeGreaterThan(30)
  })

  it('keeps every Easy deal within 20 slides of home', () => {
    const rng = seeded(8)
    for (let n = 0; n < 500; n++) {
      expect(scramble(deal('easy', rng))).toBeLessThanOrEqual(20)
    }
  })
})

describe('newGame', () => {
  it('starts at zero moves on the chosen level', () => {
    const fresh = newGame('medium', seeded(1))
    expect(fresh.moves).toBe(0)
    expect(fresh.level).toBe('medium')
    expect(isSolved(fresh.tiles)).toBe(false)
  })
})
