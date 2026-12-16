import { describe, expect, it } from 'vitest'
import {
  chord,
  countNumbers,
  flagCount,
  gameOf,
  LEVELS,
  levelOf,
  minesRemaining,
  neighbours,
  newGame,
  placeMines,
  reveal,
  tap,
  timerSeconds,
  toggleFlag,
  viewOf,
  type Game,
} from './game'

/**
 * A board drawn as one string per row: `*` a mine, `.` a safe cell. Upper case
 * marks a cell as flagged (`F` a flag on a safe cell, `M` a flag on a mine) and
 * `o` a safe cell already revealed. Goes through `gameOf`, so the numbers are
 * always computed from the mines rather than written by hand.
 */
function board(...rows: string[]): Game {
  const cells = rows.join('')
  return gameOf(
    { width: rows[0].length, height: rows.length },
    [...cells].map((c) => c === '*' || c === 'M'),
    {
      flagged: [...cells].map((c) => c === 'F' || c === 'M'),
      revealed: [...cells].map((c) => c === 'o'),
    },
  )
}

/** Same coordinates the screen reader uses: row and column, from 0 here. */
function at(game: Game, row: number, column: number): number {
  return row * game.width + column
}

/** A seeded linear congruential generator, for sweeping many boards. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const BEGINNER = levelOf('beginner')
const INTERMEDIATE = levelOf('intermediate')

describe('levels', () => {
  it('offers Beginner and Intermediate, and no Expert', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(['beginner', 'intermediate'])
  })

  it('makes Beginner 9 by 9 with 10 mines', () => {
    expect(BEGINNER).toMatchObject({ width: 9, height: 9, mines: 10 })
  })

  it('makes Intermediate 16 by 16 with 40 mines', () => {
    expect(INTERMEDIATE).toMatchObject({ width: 16, height: 16, mines: 40 })
  })
})

describe('newGame', () => {
  it('starts with every cell hidden, no flags, and no mines yet', () => {
    const g = newGame(BEGINNER)
    expect(g.status).toBe('ready')
    expect(g.revealed.every((r) => !r)).toBe(true)
    expect(g.flagged.every((f) => !f)).toBe(true)
    expect(g.mine.every((m) => !m)).toBe(true)
    expect(minesRemaining(g)).toBe(10)
  })
})

describe('neighbours', () => {
  const size = { width: 4, height: 3, mines: 0 }

  it('gives an interior cell all eight', () => {
    expect(neighbours(size, 5).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 4, 6, 8, 9, 10,
    ])
  })

  it('gives a corner three', () => {
    expect(neighbours(size, 0).sort((a, b) => a - b)).toEqual([1, 4, 5])
    expect(neighbours(size, 11).sort((a, b) => a - b)).toEqual([6, 7, 10])
  })

  it('gives an edge five', () => {
    expect(neighbours(size, 1)).toHaveLength(5)
    expect(neighbours(size, 4)).toHaveLength(5)
  })

  it("doesn't wrap from one row's end to the next row's start", () => {
    expect(neighbours(size, 3)).not.toContain(4)
    expect(neighbours(size, 4)).not.toContain(3)
  })
})

describe('countNumbers', () => {
  it('counts neighbouring mines, including on edges and corners', () => {
    const g = board(
      '*..*', //
      '....',
      '*..*',
    )
    // prettier-ignore
    expect(g.numbers).toEqual([
      0, 1, 1, 0,
      2, 2, 2, 2,
      0, 1, 1, 0,
    ])
  })

  it('agrees with a brute-force count on random boards', () => {
    const rng = seeded(7)
    for (let trial = 0; trial < 20; trial++) {
      const size = INTERMEDIATE
      const mine = placeMines(size, Math.floor(rng() * 256), rng)
      const numbers = countNumbers(size, mine)
      for (let i = 0; i < 256; i++) {
        const r = Math.floor(i / 16)
        const c = i % 16
        let expected = 0
        for (let rr = r - 1; rr <= r + 1; rr++) {
          for (let cc = c - 1; cc <= c + 1; cc++) {
            if (rr === r && cc === c) continue
            if (rr < 0 || rr >= 16 || cc < 0 || cc >= 16) continue
            if (mine[rr * 16 + cc]) expected++
          }
        }
        expect(numbers[i]).toBe(expected)
      }
    }
  })
})

describe('placeMines', () => {
  it('places exactly the right number, never two in one cell', () => {
    const rng = seeded(1)
    for (const level of LEVELS) {
      for (let trial = 0; trial < 50; trial++) {
        const safe = Math.floor(rng() * level.width * level.height)
        const mine = placeMines(level, safe, rng)
        // A boolean per cell can't hold two mines; the count is what matters.
        expect(mine.filter(Boolean)).toHaveLength(level.mines)
        expect(mine).toHaveLength(level.width * level.height)
      }
    }
  })

  it('keeps the first cell and its neighbours clear', () => {
    const rng = seeded(2)
    for (const level of LEVELS) {
      for (let safe = 0; safe < level.width * level.height; safe++) {
        const mine = placeMines(level, safe, rng)
        expect(mine[safe]).toBe(false)
        for (const n of neighbours(level, safe)) expect(mine[n]).toBe(false)
      }
    }
  })

  it('keeps clear even where an rng would have put the mines', () => {
    // `() => 0` always takes the first remaining candidate, which would be the
    // top-left corner. Revealing that corner pushes the mines elsewhere.
    const mine = placeMines(BEGINNER, 0, () => 0)
    expect(mine[0]).toBe(false)
    expect(mine[1]).toBe(false)
    expect(mine[9]).toBe(false)
    expect(mine[10]).toBe(false)
    expect(mine.filter(Boolean)).toHaveLength(10)
  })

  it('tolerates an rng that returns just under 1', () => {
    const mine = placeMines(BEGINNER, 40, () => 0.9999999999)
    expect(mine.filter(Boolean)).toHaveLength(10)
  })

  it('refuses a mine count that cannot fit round the safe area', () => {
    expect(() =>
      placeMines({ width: 3, height: 3, mines: 1 }, 4, () => 0),
    ).toThrow(RangeError)
  })
})

describe('the first reveal', () => {
  it('is never a mine and always opens an area, on both levels', () => {
    const rng = seeded(3)
    for (const level of LEVELS) {
      for (let trial = 0; trial < 100; trial++) {
        const first = Math.floor(rng() * level.width * level.height)
        const g = reveal(newGame(level), first, rng)
        expect(g.status === 'playing' || g.status === 'won').toBe(true)
        expect(g.numbers[first]).toBe(0)
        // An area, not a lone cell: at least the cell and its neighbours.
        const opened = g.revealed.filter(Boolean).length
        expect(opened).toBeGreaterThanOrEqual(
          1 + neighbours(level, first).length,
        )
        expect(g.mine.filter(Boolean)).toHaveLength(level.mines)
      }
    }
  })

  it('makes Intermediate a 16 by 16 board with 40 mines', () => {
    const g = reveal(newGame(INTERMEDIATE), 0, seeded(4))
    expect(g.width).toBe(16)
    expect(g.height).toBe(16)
    expect(g.mine.filter(Boolean)).toHaveLength(40)
  })

  it('leaves flags placed beforehand alone and unrevealed', () => {
    let g = newGame(BEGINNER)
    g = toggleFlag(g, 1) // next to the first reveal
    g = reveal(g, 0, seeded(5))
    expect(g.flagged[1]).toBe(true)
    expect(g.revealed[1]).toBe(false)
  })

  it('does nothing on a flagged cell, and places no mines', () => {
    const g = toggleFlag(newGame(BEGINNER), 0)
    const after = reveal(g, 0, seeded(6))
    expect(after).toBe(g)
    expect(after.status).toBe('ready')
  })

  it('places mines the same way with or without flags', () => {
    const plain = reveal(newGame(BEGINNER), 40, seeded(8))
    const flagged = reveal(toggleFlag(newGame(BEGINNER), 80), 40, seeded(8))
    expect(flagged.mine).toEqual(plain.mine)
  })
})

describe('reveal', () => {
  it('shows only the cell when it sits next to a mine', () => {
    const g = board(
      '*....', //
      '.....',
      '.....',
    )
    const after = reveal(g, at(g, 1, 1))
    expect(after.revealed.filter(Boolean)).toHaveLength(1)
    expect(after.numbers[at(g, 1, 1)]).toBe(1)
    expect(after.status).toBe('playing')
  })

  it('opens every connected empty cell and the numbers round them, then stops', () => {
    const g = board(
      '..*..', //
      '..*..',
      '..*..',
    )
    const after = reveal(g, at(g, 0, 0))
    // The left two columns open; the wall of mines stops it reaching the right.
    // prettier-ignore
    expect(after.revealed).toEqual([
      true, true, false, false, false,
      true, true, false, false, false,
      true, true, false, false, false,
    ])
  })

  it('never reveals a mine while opening', () => {
    const rng = seeded(9)
    for (let trial = 0; trial < 50; trial++) {
      const g = reveal(newGame(INTERMEDIATE), Math.floor(rng() * 256), rng)
      g.revealed.forEach((r, i) => {
        if (r) expect(g.mine[i]).toBe(false)
      })
    }
  })

  it('skips flagged cells: they stay flagged and hidden', () => {
    const g = board(
      '.F...', //
      '.....',
      '....*',
    )
    const after = reveal(g, at(g, 0, 4))
    expect(after.flagged[1]).toBe(true)
    expect(after.revealed[1]).toBe(false)
    // ...but the opening still flows round it to the far side.
    expect(after.revealed[0]).toBe(true)
  })

  it('does nothing on a flagged cell', () => {
    const g = board('F..', '...', '..*')
    expect(reveal(g, 0)).toBe(g)
  })

  it('does nothing on a cell already revealed', () => {
    const g = board('o..', '...', '..*')
    expect(reveal(g, 0)).toBe(g)
  })
})

describe('flagging', () => {
  it('flags a hidden cell and unflags it again, the counter following', () => {
    const g = board('...', '...', '..*')
    const flagged = toggleFlag(g, 0)
    expect(flagged.flagged[0]).toBe(true)
    expect(minesRemaining(flagged)).toBe(0)

    const unflagged = toggleFlag(flagged, 0)
    expect(unflagged.flagged[0]).toBe(false)
    expect(minesRemaining(unflagged)).toBe(1)
  })

  it('lets flags outnumber mines, taking the counter below zero', () => {
    let g = board('...', '...', '..*')
    g = toggleFlag(g, 0)
    g = toggleFlag(g, 1)
    g = toggleFlag(g, 2)
    expect(flagCount(g)).toBe(3)
    expect(minesRemaining(g)).toBe(-2)
  })

  it("can't flag a revealed cell", () => {
    const g = board('o..', '...', '..*')
    expect(toggleFlag(g, 0)).toBe(g)
  })

  it('may happen before the first reveal without placing mines', () => {
    const g = toggleFlag(newGame(BEGINNER), 5)
    expect(g.status).toBe('ready')
    expect(g.mine.every((m) => !m)).toBe(true)
    expect(minesRemaining(g)).toBe(9)
  })
})

describe('chord', () => {
  it('reveals the rest of a number whose flags match it', () => {
    const g = board(
      'M...', //
      '.o..',
      '....',
      '....',
    )
    const after = chord(g, at(g, 1, 1))
    expect(after.status).not.toBe('lost')
    for (const n of neighbours(g, at(g, 1, 1))) {
      if (n !== 0) expect(after.revealed[n]).toBe(true)
    }
    expect(after.flagged[0]).toBe(true)
  })

  it('opens empty areas it uncovers, like a reveal', () => {
    const g = board(
      'M.....', //
      '.o....',
      '......',
      '......',
    )
    const after = chord(g, at(g, 1, 1))
    // Every safe cell is reachable from the empties chording uncovered.
    expect(after.status).toBe('won')
  })

  it('loses on a mine when the flags are wrong', () => {
    const g = board(
      '*F..', //
      '.o..',
      '....',
    )
    const after = chord(g, at(g, 1, 1))
    expect(after.status).toBe('lost')
    expect(after.exploded).toBe(0)
  })

  it('does nothing with fewer flags than the number', () => {
    const g = board(
      '*.*.', //
      '.o..',
      '....',
    )
    const one = toggleFlag(g, 0)
    expect(chord(one, at(g, 1, 1))).toBe(one)
  })

  it('does nothing with more flags than the number', () => {
    const g = board(
      'MF..', //
      '.o..',
      '....',
    )
    expect(chord(g, at(g, 1, 1))).toBe(g)
  })

  it('does nothing on an empty revealed cell', () => {
    const g = board(
      'o...', //
      '....',
      '...*',
    )
    expect(chord(g, 0)).toBe(g)
  })

  it('does nothing on a hidden cell', () => {
    const g = board('M..', '...', '...')
    expect(chord(g, 4)).toBe(g)
  })
})

describe('tap', () => {
  const g = board(
    '*...', //
    '.o..',
    '....',
  )

  it('reveals a hidden cell in reveal mode', () => {
    expect(tap(g, at(g, 2, 3), 'reveal').revealed[at(g, 2, 3)]).toBe(true)
  })

  it('flags a hidden cell in flag mode, and unflags on a second tap', () => {
    const once = tap(g, at(g, 2, 3), 'flag')
    expect(once.flagged[at(g, 2, 3)]).toBe(true)
    expect(once.revealed[at(g, 2, 3)]).toBe(false)
    expect(tap(once, at(g, 2, 3), 'flag').flagged[at(g, 2, 3)]).toBe(false)
  })

  it('chords a revealed number in either mode', () => {
    const flagged = toggleFlag(g, 0)
    for (const mode of ['reveal', 'flag'] as const) {
      const after = tap(flagged, at(g, 1, 1), mode)
      expect(after.revealed[at(g, 0, 1)]).toBe(true)
    }
  })

  it('places mines on the first tap in reveal mode only', () => {
    expect(tap(newGame(BEGINNER), 0, 'flag').status).toBe('ready')
    expect(tap(newGame(BEGINNER), 0, 'reveal', seeded(10)).status).toBe(
      'playing',
    )
  })
})

describe('winning', () => {
  it('wins on revealing the last safe cell, flagging every mine left', () => {
    const g = board(
      '*.', //
      'oo',
    )
    const after = reveal(g, 1)
    expect(after.status).toBe('won')
    expect(after.flagged[0]).toBe(true)
    expect(minesRemaining(after)).toBe(0)
  })

  it("doesn't need the mines flagged", () => {
    const g = board('*o', 'o.')
    expect(reveal(g, 3).status).toBe('won')
  })

  it("won't win past a wrong flag until it is removed", () => {
    // The stray flag sits on the last safe cell, which can't then be revealed
    // until it is removed -- so a win always leaves flags only on mines.
    let g = board('*F', 'oo')
    expect(reveal(g, 1)).toBe(g)
    g = toggleFlag(g, 1)
    const after = reveal(g, 1)
    expect(after.status).toBe('won')
    expect(minesRemaining(after)).toBe(0)
  })

  it('accepts nothing once won', () => {
    const won = reveal(board('*.', 'oo'), 1)
    expect(reveal(won, 0)).toBe(won)
    expect(toggleFlag(won, 0)).toBe(won)
    expect(chord(won, 2)).toBe(won)
  })
})

describe('losing', () => {
  const g = board(
    '*.F', //
    'M..',
    '...',
  )
  const lost = reveal(g, 0)

  it('loses on revealing a mine and marks the one that was hit', () => {
    expect(lost.status).toBe('lost')
    expect(lost.exploded).toBe(0)
    expect(viewOf(lost, 0)).toEqual({ kind: 'exploded' })
  })

  it('shows every mine, keeps correct flags, and marks wrong ones', () => {
    expect(viewOf(lost, at(g, 1, 0))).toEqual({ kind: 'flag' })
    expect(viewOf(lost, at(g, 0, 2))).toEqual({ kind: 'wrong-flag' })
  })

  it('shows unflagged mines that were not hit as plain mines', () => {
    const two = board('**', 'o.')
    const after = reveal(two, 0)
    expect(viewOf(after, 1)).toEqual({ kind: 'mine' })
  })

  it('accepts nothing once lost', () => {
    expect(reveal(lost, at(g, 2, 2))).toBe(lost)
    expect(toggleFlag(lost, at(g, 2, 2))).toBe(lost)
    expect(chord(lost, 0)).toBe(lost)
  })
})

describe('viewOf during play', () => {
  it("hides mines and doesn't judge flags", () => {
    const g = board('*F', '..')
    expect(viewOf(g, 0)).toEqual({ kind: 'hidden' })
    expect(viewOf(g, 1)).toEqual({ kind: 'flag' })
  })

  it('shows a revealed cell by its number, 0 for empty', () => {
    const g = board('*o', '.o')
    expect(viewOf(g, 1)).toEqual({ kind: 'number', count: 1 })
  })
})

describe('timerSeconds', () => {
  it('counts whole seconds', () => {
    expect(timerSeconds(0)).toBe(0)
    expect(timerSeconds(999)).toBe(0)
    expect(timerSeconds(1000)).toBe(1)
    expect(timerSeconds(42_500)).toBe(42)
  })

  it('stops at 999 rather than overflowing', () => {
    expect(timerSeconds(999_000)).toBe(999)
    expect(timerSeconds(5_000_000)).toBe(999)
  })
})

describe('random play-outs', () => {
  // Random reveals, flags and chords until the game ends, checking after every
  // step that the board is still one the rules could produce. Bounded: every
  // step either changes the board or is skipped, and the loop has a cap.
  for (const level of [BEGINNER, INTERMEDIATE]) {
    it(`always ends legally on ${level.width} × ${level.height}`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const rng = seeded(seed)
        let g = newGame(level)
        for (let step = 0; step < 2000 && !isOverStatus(g); step++) {
          const index = Math.floor(rng() * level.width * level.height)
          const roll = rng()
          const before = g
          g =
            roll < 0.15
              ? toggleFlag(g, index)
              : roll < 0.3
                ? chord(g, index)
                : reveal(g, index, rng)

          if (g.status === 'ready') continue
          expect(g.mine.filter(Boolean)).toHaveLength(level.mines)
          expect(g.numbers).toEqual(countNumbers(g, g.mine))
          // A flag is never revealed, by a reveal, an opening or a chord.
          g.flagged.forEach((f, i) => {
            if (f && g.status !== 'won') expect(g.revealed[i]).toBe(false)
          })
          // Only a loss ever shows a mine, and then exactly one was hit.
          const shownMines = g.revealed.filter((r, i) => r && g.mine[i]).length
          if (g.status === 'lost') {
            expect(shownMines).toBeGreaterThanOrEqual(1)
            expect(g.mine[g.exploded!]).toBe(true)
          } else {
            expect(shownMines).toBe(0)
          }
          if (g.status === 'won') {
            expect(minesRemaining(g)).toBe(0)
            expect(g.revealed.every((r, i) => r || g.mine[i])).toBe(true)
          }
          if (isOverStatus(before)) expect(g).toBe(before)
        }
        // Once over, nothing moves it.
        if (isOverStatus(g)) {
          expect(reveal(g, 0, rng)).toBe(g)
          expect(toggleFlag(g, 0)).toBe(g)
          expect(chord(g, 0)).toBe(g)
        }
      }
    })
  }
})

function isOverStatus(g: Game): boolean {
  return g.status === 'won' || g.status === 'lost'
}
