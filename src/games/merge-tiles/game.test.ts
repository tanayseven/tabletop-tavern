import { describe, expect, it } from 'vitest'
import {
  blockedReport,
  canMove,
  CELLS,
  emptyCells,
  gameOf,
  isDeep,
  keepGoing,
  keyDirection,
  move,
  newGame,
  report,
  shadeOf,
  slide,
  slideLine,
  spawn,
  swipeDirection,
  type Cell,
  type Direction,
  type Game,
} from './game'

/**
 * A board from four rows of four space-separated tokens, `.` for an empty
 * cell -- the same kind of shorthand the Tic Tac Toe tests use.
 */
function cellsOf(...rows: string[]): Cell[] {
  expect(rows).toHaveLength(4)
  return rows.flatMap((row) => {
    const tokens = row.trim().split(/\s+/)
    expect(tokens).toHaveLength(4)
    return tokens.map((t) => (t === '.' ? null : Number(t)))
  })
}

/** The board back as rows of tokens, so a failure reads like the fixture. */
function rowsOf(cells: readonly Cell[]): string[] {
  const rows: string[] = []
  for (let r = 0; r < 4; r++) {
    rows.push(
      cells
        .slice(r * 4, r * 4 + 4)
        .map((c) => (c === null ? '.' : String(c)))
        .join(' '),
    )
  }
  return rows
}

/** Returns the given numbers in turn, then repeats the last forever. */
function scripted(...values: number[]) {
  let i = 0
  return () => values[Math.min(i++, values.length - 1)]
}

/** A seeded linear congruential generator, for sweeping many tiles. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/** Puts the new tile on the first empty cell, and makes it a 2. */
const firstCellTwo = () => scripted(0, 0.5)

/** Slides without the new tile, so the expectation is the slide alone. */
function slid(direction: Direction, ...rows: string[]): string[] {
  return rowsOf(slide(cellsOf(...rows), direction).cells)
}

describe('slideLine', () => {
  it('slides tiles as far as they can towards the edge', () => {
    expect(slideLine([null, 2, null, 4]).line).toEqual([2, 4, null, null])
  })

  it('merges two equal tiles into their sum', () => {
    const result = slideLine([2, null, null, 2])
    expect(result.line).toEqual([4, null, null, null])
    expect(result.merged).toEqual([true, false, false, false])
    expect(result.gained).toBe(4)
  })

  it('does not merge a tile made by a merge again in the same move', () => {
    expect(slideLine([4, 4, 8, null]).line).toEqual([8, 8, null, null])
  })

  it('merges the two nearest the edge when three are equal', () => {
    expect(slideLine([2, 2, 2, null]).line).toEqual([4, 2, null, null])
    expect(slideLine([null, 2, 2, 2]).line).toEqual([4, 2, null, null])
  })

  it('makes two pairs of four equal tiles', () => {
    const result = slideLine([2, 2, 2, 2])
    expect(result.line).toEqual([4, 4, null, null])
    expect(result.gained).toBe(8)
  })

  it('does not merge unequal neighbours', () => {
    const result = slideLine([2, 4, 2, 4])
    expect(result.line).toEqual([2, 4, 2, 4])
    expect(result.gained).toBe(0)
  })
})

describe('slide', () => {
  it('slides rows left and right', () => {
    expect(slid('left', '. 2 . 4', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '2 4 . .',
    )
    expect(slid('right', '2 . 4 .', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '. . 2 4',
    )
  })

  it('merges three in a row from the edge being slid towards', () => {
    expect(slid('left', '2 2 2 .', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '4 2 . .',
    )
    expect(slid('right', '2 2 2 .', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '. . 2 4',
    )
  })

  it('makes two pairs of four equal tiles in either direction', () => {
    expect(slid('left', '2 2 2 2', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '4 4 . .',
    )
    expect(slid('right', '2 2 2 2', '. . . .', '. . . .', '. . . .')[0]).toBe(
      '. . 4 4',
    )
  })

  it('slides and merges columns up and down the same way', () => {
    // Left column, top to bottom: 2, 2, 4, empty.
    expect(slid('down', '2 . . .', '2 . . .', '4 . . .', '. . . .')).toEqual([
      '. . . .',
      '. . . .',
      '4 . . .',
      '4 . . .',
    ])
    expect(slid('up', '. . . .', '2 . . .', '2 . . .', '2 . . .')).toEqual([
      '4 . . .',
      '2 . . .',
      '. . . .',
      '. . . .',
    ])
  })

  it('moves every row independently', () => {
    expect(slid('left', '. . . 2', '2 2 . .', '. 4 . 4', '8 . 16 .')).toEqual([
      '2 . . .',
      '4 . . .',
      '8 . . .',
      '8 16 . .',
    ])
  })

  it('reports the merged cells and what they scored', () => {
    const result = slide(
      cellsOf('2 2 4 4', '. . . .', '. . . .', '. . . .'),
      'left',
    )
    expect(result.merged).toEqual([0, 1])
    expect(result.gained).toBe(12)
    expect(result.changed).toBe(true)
  })

  it('reports no change when nothing can slide', () => {
    const cells = cellsOf('2 4 . .', '4 2 . .', '. . . .', '. . . .')
    expect(slide(cells, 'left').changed).toBe(false)
    expect(slide(cells, 'up').changed).toBe(false)
    expect(slide(cells, 'right').changed).toBe(true)
  })
})

describe('spawn', () => {
  it('lands only on an empty cell', () => {
    const cells = cellsOf('2 4 2 4', '4 2 4 2', '2 4 . 4', '4 2 4 2')
    for (const r of [0, 0.3, 0.99]) {
      const landed = spawn(cells, scripted(r, 0.5))
      expect(landed?.index).toBe(10)
    }
  })

  it('makes a 2 nine times in ten and a 4 otherwise', () => {
    const cells = Array<Cell>(CELLS).fill(null)
    expect(spawn(cells, scripted(0, 0.1))?.value).toBe(2)
    expect(spawn(cells, scripted(0, 0.0999))?.value).toBe(4)
  })

  it('spreads new tiles evenly and keeps the 2:4 ratio over many draws', () => {
    const rng = seeded(42)
    const cells = Array<Cell>(CELLS).fill(null)
    const perCell = Array<number>(CELLS).fill(0)
    let fours = 0
    const N = 20000
    for (let i = 0; i < N; i++) {
      const landed = spawn(cells, rng)!
      perCell[landed.index] += 1
      if (landed.value === 4) fours += 1
    }
    expect(fours / N).toBeGreaterThan(0.085)
    expect(fours / N).toBeLessThan(0.115)
    for (const count of perCell) {
      expect(count / N).toBeGreaterThan(1 / CELLS - 0.01)
      expect(count / N).toBeLessThan(1 / CELLS + 0.01)
    }
  })

  it('returns null on a full board', () => {
    const cells = cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 4', '4 2 4 2')
    expect(spawn(cells, Math.random)).toBeNull()
  })
})

describe('newGame', () => {
  it('starts with exactly two tiles, score 0 and moves 0', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const game = newGame(seeded(seed))
      const tiles = game.cells.filter((c) => c !== null)
      expect(tiles).toHaveLength(2)
      for (const t of tiles) expect([2, 4]).toContain(t)
      expect(game.score).toBe(0)
      expect(game.moves).toBe(0)
      expect(game.phase).toBe('playing')
    }
  })
})

describe('move', () => {
  it('adds exactly one new tile after a move that changes the board', () => {
    const game = gameOf(cellsOf('. 2 . 4', '. . . .', '. . . .', '. . . .'))
    const next = move(game, 'left', scripted(0.99, 0.5))
    expect(rowsOf(next.cells)).toEqual([
      '2 4 . .',
      '. . . .',
      '. . . .',
      '. . . 2',
    ])
    expect(next.spawned).toBe(15)
    expect(next.moves).toBe(1)
    expect(next.score).toBe(0)
  })

  it('adds each merge to the score', () => {
    const game = gameOf(cellsOf('2 2 4 4', '. . . .', '. . . .', '. . . .'), {
      score: 8,
    })
    const next = move(game, 'left', firstCellTwo())
    expect(next.score).toBe(20)
    expect(next.merged).toEqual([0, 1])
    expect(next.last?.merges).toBe(2)
  })

  it('adds nothing to the score for a move with no merge', () => {
    const game = gameOf(cellsOf('. 8 . 4', '. . . .', '. . . .', '. . . .'), {
      score: 20,
      moves: 3,
    })
    const next = move(game, 'left', scripted(0.99, 0.5))
    expect(next.score).toBe(20)
    expect(next.moves).toBe(4)
  })

  it('ignores a move that changes nothing', () => {
    const game = gameOf(cellsOf('2 4 . .', '4 2 . .', '. . . .', '. . . .'), {
      score: 20,
      moves: 5,
    })
    expect(move(game, 'left', firstCellTwo())).toBe(game)
    expect(move(game, 'up', firstCellTwo())).toBe(game)
  })

  it('wins on the first 2048 and pauses moves until Keep Going', () => {
    const game = gameOf(
      cellsOf('1024 1024 . .', '. . . .', '. . . .', '. . . .'),
      { score: 100 },
    )
    const won = move(game, 'left', scripted(0.99, 0.5))
    expect(won.phase).toBe('won')
    expect(won.won).toBe(true)
    expect(won.score).toBe(100 + 2048)
    expect(report(won)).toMatch(/You made 2048!/)

    expect(move(won, 'down', firstCellTwo())).toBe(won)

    const resumed = keepGoing(won)
    expect(resumed.phase).toBe('playing')
    expect(resumed.cells).toEqual(won.cells)
    expect(resumed.score).toBe(won.score)
    expect(resumed.moves).toBe(won.moves)
  })

  it('does not announce a later 2048 as a second win', () => {
    const game = gameOf(
      cellsOf('2048 . . .', '1024 1024 . .', '. . . .', '. . . .'),
      { won: true },
    )
    const next = move(game, 'left', scripted(0.99, 0.5))
    expect(next.phase).toBe('playing')
    expect(next.cells[4]).toBe(2048)
    expect(report(next)).toMatch(/^Slid left\./)
  })

  it('ends the game as a win when 2048 leaves no moves', () => {
    const game = gameOf(
      cellsOf('1024 1024 2 4', '4 8 16 32', '64 128 256 512', '2 4 8 16'),
    )
    const next = move(game, 'left', firstCellTwo())
    expect(rowsOf(next.cells)[0]).toBe('2048 2 4 2')
    expect(next.phase).toBe('over')
    expect(next.won).toBe(true)
    expect(report(next)).toMatch(/You made 2048 — and no moves are left/)
  })

  it('ends the game when the board fills with no equal neighbours', () => {
    const game = gameOf(
      cellsOf('2 4 8 .', '4 8 16 32', '8 16 32 64', '16 32 64 128'),
    )
    const next = move(game, 'right', firstCellTwo())
    // Right does nothing to the top row except leave its gap on the left.
    expect(rowsOf(next.cells)[0]).toBe('2 2 4 8')
    // ...which does leave a pair, so that's not over; Left fills it instead.
    expect(next.phase).toBe('playing')

    const stuck = gameOf(
      cellsOf('. 2 4 8', '4 8 16 32', '8 16 32 64', '16 32 64 128'),
    )
    const over = move(stuck, 'left', scripted(0.99, 0.5))
    expect(rowsOf(over.cells)[0]).toBe('2 4 8 2')
    expect(over.phase).toBe('over')
    expect(report(over)).toBe(`No moves left. Final score ${over.score}.`)
  })

  it('ignores every direction once the game is over', () => {
    const game = gameOf(cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 4', '4 2 4 2'))
    expect(game.phase).toBe('over')
    for (const d of ['up', 'down', 'left', 'right'] as const) {
      expect(move(game, d, firstCellTwo())).toBe(game)
    }
  })
})

describe('canMove', () => {
  it('is false for a full board with no equal neighbours', () => {
    expect(canMove(cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 4', '4 2 4 2'))).toBe(
      false,
    )
  })

  it('is true for a full board with one equal pair', () => {
    expect(canMove(cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 8', '4 2 4 8'))).toBe(
      true,
    )
  })

  it('ignores diagonal neighbours', () => {
    expect(canMove(cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 4', '4 2 4 2'))).toBe(
      false,
    )
  })

  it('is true whenever a cell is empty', () => {
    expect(canMove(cellsOf('2 4 2 4', '4 2 4 2', '2 4 . 4', '4 2 4 2'))).toBe(
      true,
    )
  })
})

describe('report', () => {
  it('names the direction, the merges and the new tile', () => {
    const game = gameOf(cellsOf('2 2 4 4', '. . . .', '. . . .', '. . . .'))
    const next = move(game, 'left', scripted(0.99, 0.5))
    expect(report(next)).toBe(
      'Slid left. 2 merges, +12. New 2 at row 4, column 4.',
    )
  })

  it('says when a move changes nothing', () => {
    expect(blockedReport('left')).toBe('Nothing can slide left. No new tile.')
  })

  it('greets a fresh game', () => {
    expect(report(newGame(seeded(1)))).toMatch(/^New game\./)
  })
})

describe('input', () => {
  it('maps the arrow keys and W, A, S, D in either case', () => {
    expect(keyDirection('ArrowUp')).toBe('up')
    expect(keyDirection('ArrowLeft')).toBe('left')
    expect(keyDirection('ArrowDown')).toBe('down')
    expect(keyDirection('ArrowRight')).toBe('right')
    expect(keyDirection('w')).toBe('up')
    expect(keyDirection('A')).toBe('left')
    expect(keyDirection('s')).toBe('down')
    expect(keyDirection('D')).toBe('right')
    expect(keyDirection('Enter')).toBeNull()
    expect(keyDirection('q')).toBeNull()
  })

  it('reads a swipe by its longer axis', () => {
    expect(swipeDirection(40, 10, 15)).toBe('right')
    expect(swipeDirection(-40, 30, 15)).toBe('left')
    expect(swipeDirection(5, 40, 15)).toBe('down')
    expect(swipeDirection(5, -40, 15)).toBe('up')
  })

  it('treats a short movement as a tap', () => {
    expect(swipeDirection(10, 5, 15)).toBeNull()
    expect(swipeDirection(0, 0, 0)).toBeNull()
  })
})

describe('shade', () => {
  it('deepens with the value and never passes 100%', () => {
    let previous = 0
    for (let v = 2; v <= 131072; v *= 2) {
      expect(shadeOf(v)).toBeGreaterThan(previous - 1)
      expect(shadeOf(v)).toBeLessThanOrEqual(100)
      previous = shadeOf(v)
    }
  })

  it('switches ink only outside the hard-to-read middle', () => {
    expect(isDeep(32)).toBe(false)
    expect(isDeep(64)).toBe(true)
    expect(shadeOf(32)).toBeLessThanOrEqual(40)
    expect(shadeOf(64)).toBeGreaterThanOrEqual(60)
  })
})

describe('emptyCells', () => {
  it('lists the indices of empty cells', () => {
    expect(
      emptyCells(cellsOf('2 . . .', '. . . .', '. . . .', '. . . 4')),
    ).toHaveLength(14)
  })
})

// A long random walk: whatever happens, the board stays legal.
describe('random play', () => {
  it('always ends legally, with a score equal to the sum of its merges', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = seeded(seed)
      let game: Game = newGame(rng)
      let total = 0
      for (let step = 0; step < 5000 && game.phase !== 'over'; step++) {
        if (game.phase === 'won') game = keepGoing(game)
        const d = (['up', 'left', 'down', 'right'] as const)[
          Math.floor(rng() * 4)
        ]
        const next = move(game, d, rng)
        if (next !== game) {
          total += next.last?.gained ?? 0
          expect(next.cells.filter((c) => c === null).length).toBeLessThan(
            CELLS,
          )
          expect(next.moves).toBe(game.moves + 1)
        }
        game = next
      }
      expect(game.phase).toBe('over')
      expect(game.score).toBe(total)
      for (const c of game.cells) {
        expect(c).not.toBeNull()
        expect(Math.log2(c!) % 1).toBe(0)
      }
    }
  })
})
