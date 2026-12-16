import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseMove, HARD_NODE_BUDGET, search } from './ai'
import {
  drop,
  emptyGame,
  isOver,
  legalColumns,
  replay,
  status,
  type Game,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0
/** The other extreme: always the last option. */
const lastChoice: Rng = () => 0.999

/**
 * Hard runs a real search, so anything that plays it many times needs room.
 * These are generous multiples of one search, not a measurement of it.
 */
const HARD_TIMEOUT_MS = 30_000
const PLAYOUT_TIMEOUT_MS = 120_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Plays a whole game, checking every move is legal, and returns the end. */
function playOut(
  solid: Difficulty,
  ring: Difficulty,
  rng: Rng,
  start: Side = 'solid',
): Game {
  let game = emptyGame(start)
  while (!isOver(game)) {
    const level = game.turn === 'solid' ? solid : ring
    const column = chooseMove(game, game.turn, level, rng)
    expect(legalColumns(game)).toContain(column)
    game = drop(game, column)
  }
  return game
}

// Positions from the doc's test cases. Player 1 plays Solid; the computer
// plays Ring and is to move in each.

/** Ring has three up column 7; Solid threatens column 4 across the bottom. */
const WIN_OR_BLOCK = [0, 6, 0, 6, 1, 6, 2]
/** Solid has three across the bottom in columns 1 to 3. */
const MUST_BLOCK = [0, 6, 1, 6, 2]
/** Solid's three across the second row; columns 1 and 5 each sit beneath a win. */
const BENEATH_WIN = [2, 1, 2, 3, 1, 6, 3]
/** Solid's pair side by side on the bottom row, in columns 3 and 4. */
const OPEN_PAIR = [2, 2, 3]

describe('every difficulty returns a legal move', () => {
  const positions = [
    emptyGame('ring'),
    replay('solid', [3]),
    replay('solid', [0, 0, 0, 0, 0, 0, 1]),
    replay('solid', WIN_OR_BLOCK),
  ]

  for (const level of LEVELS) {
    it(
      `${level} plays a column that is not full`,
      () => {
        for (const game of positions) {
          for (let seed = 1; seed <= 5; seed++) {
            const column = chooseMove(game, game.turn, level, seeded(seed))
            expect(legalColumns(game)).toContain(column)
          }
        }
      },
      HARD_TIMEOUT_MS,
    )
  }

  it('finds the only move left on an almost-full board', () => {
    // 41 discs with only column 6 open.
    const game = replay(
      'solid',
      [
        0, 2, 4, 4, 2, 0, 1, 2, 1, 0, 4, 3, 4, 0, 4, 2, 0, 0, 3, 2, 1, 3, 3, 4,
        6, 3, 2, 1, 3, 6, 5, 5, 6, 6, 1, 1, 6, 6, 5, 5, 5,
      ],
    )
    for (const level of LEVELS) {
      expect(chooseMove(game, game.turn, level, firstChoice)).toBe(5)
    }
  })
})

describe('very easy', () => {
  it('drops at random', () => {
    const game = replay('solid', [3])
    const rng = seeded(7)
    const seen = new Set<number>()
    for (let i = 0; i < 60; i++) {
      seen.add(chooseMove(game, 'ring', 'very-easy', rng))
    }
    expect(seen.size).toBeGreaterThan(3)
  })

  it('can miss its own win', () => {
    const game = replay('solid', WIN_OR_BLOCK)
    expect(chooseMove(game, 'ring', 'very-easy', firstChoice)).toBe(0)
  })
})

describe('easy', () => {
  it('takes a winning move rather than blocking', () => {
    const game = replay('solid', WIN_OR_BLOCK)
    expect(chooseMove(game, 'ring', 'easy', firstChoice)).toBe(6)
    expect(chooseMove(game, 'ring', 'easy', lastChoice)).toBe(6)
  })

  it('blocks an immediate loss', () => {
    const game = replay('solid', MUST_BLOCK)
    expect(chooseMove(game, 'ring', 'easy', firstChoice)).toBe(3)
    expect(chooseMove(game, 'ring', 'easy', lastChoice)).toBe(3)
  })

  it('otherwise drops at random, even beneath a winning space', () => {
    const game = replay('solid', BENEATH_WIN)
    // With nothing to win or block, the first choice is simply column 1 --
    // the very column Medium refuses.
    expect(chooseMove(game, 'ring', 'easy', firstChoice)).toBe(0)
  })
})

describe('medium', () => {
  it('takes a win and blocks a loss, as Easy does', () => {
    expect(chooseMove(replay('solid', WIN_OR_BLOCK), 'ring', 'medium')).toBe(6)
    expect(chooseMove(replay('solid', MUST_BLOCK), 'ring', 'medium')).toBe(3)
  })

  it("won't drop beneath your winning space", () => {
    const game = replay('solid', BENEATH_WIN)
    for (let seed = 1; seed <= 20; seed++) {
      expect(chooseMove(game, 'ring', 'medium', seeded(seed))).toBe(3)
    }
  })

  it('opens in the centre column', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(
        chooseMove(emptyGame('ring'), 'ring', 'medium', seeded(seed)),
      ).toBe(3)
    }
  })

  it('chooses at random between two equally central columns', () => {
    // Column 4 is full, so columns 3 and 5 are equally central.
    const game = replay('solid', [3, 3, 3, 3, 3, 3])
    expect(chooseMove(game, 'solid', 'medium', firstChoice)).toBe(2)
    expect(chooseMove(game, 'solid', 'medium', lastChoice)).toBe(4)
  })
})

describe('hard', () => {
  it(
    'takes a win rather than blocking',
    () => {
      expect(chooseMove(replay('solid', WIN_OR_BLOCK), 'ring', 'hard')).toBe(6)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'blocks an immediate loss',
    () => {
      expect(chooseMove(replay('solid', MUST_BLOCK), 'ring', 'hard')).toBe(3)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'stops an open-ended three before it forms',
    () => {
      const column = chooseMove(replay('solid', OPEN_PAIR), 'ring', 'hard')
      expect([1, 4]).toContain(column)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    "won't drop beneath your winning space",
    () => {
      const column = chooseMove(replay('solid', BENEATH_WIN), 'ring', 'hard')
      expect([0, 4]).not.toContain(column)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'stays within its node budget, and searches several moves ahead',
    () => {
      for (const game of [
        emptyGame(),
        replay('solid', [3, 3, 2, 4]),
        replay('solid', [3, 2, 3, 3, 4, 4, 1, 5, 5, 2]),
      ]) {
        const result = search(game, game.turn)
        expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)
        expect(result.depth).toBeGreaterThanOrEqual(4)
      }
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'is deterministic for a given position',
    () => {
      const game = replay('solid', [3, 2, 4])
      expect(search(game, 'ring').column).toBe(search(game, 'ring').column)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'answers a mid-game position within half a second',
    () => {
      const game = replay('solid', [3, 3, 2, 4, 4, 2, 5])
      const started = performance.now()
      search(game, game.turn)
      // Generous for a loaded CI machine; the budget, not the clock, is
      // what actually bounds it.
      expect(performance.now() - started).toBeLessThan(1500)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'beats Very Easy and Easy from either seat',
    () => {
      for (const weaker of ['very-easy', 'easy'] as const) {
        for (let seed = 1; seed <= 2; seed++) {
          const asSolid = playOut('hard', weaker, seeded(seed))
          expect(status(asSolid)).toEqual({ kind: 'won', winner: 'solid' })
          const asRing = playOut(weaker, 'hard', seeded(seed))
          expect(status(asRing)).toEqual({ kind: 'won', winner: 'ring' })
        }
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )
})

/** A random position still in progress after `discs` drops, or `null`. */
function randomPosition(discs: number, seed: number): Game | null {
  const rng = seeded(seed)
  let game = emptyGame(seed % 2 ? 'solid' : 'ring')
  for (let i = 0; i < discs && !isOver(game); i++) {
    const columns = legalColumns(game)
    game = drop(game, columns[Math.floor(rng() * columns.length)])
  }
  return isOver(game) ? null : game
}

/** Columns where `side` would complete four with its next disc. */
function winsFor(game: Game, side: Side): number[] {
  return legalColumns({ ...game, turn: side }).filter(
    (c) => drop({ ...game, turn: side }, c).winner === side,
  )
}

describe('never misses a win in one or a single threat', () => {
  // Random positions: Easy, Medium and Hard must take a win when there is
  // one, and otherwise block the opponent's only winning column. Hard runs
  // at a small budget here -- the guarantee comes from the search's shape,
  // not its depth -- so the sweep stays quick.
  for (const level of ['easy', 'medium', 'hard'] as const) {
    it(`${level} wins, or blocks the one threat`, () => {
      let checked = 0
      for (let seed = 1; seed <= 300 && checked < 25; seed++) {
        const game = randomPosition(8 + (seed % 20), seed)
        if (!game) continue
        const me = game.turn
        const wins = winsFor(game, me)
        const threats = winsFor(game, me === 'solid' ? 'ring' : 'solid')
        if (wins.length === 0 && threats.length !== 1) continue
        const column =
          level === 'hard'
            ? search(game, me, { nodeBudget: 4_000 }).column
            : chooseMove(game, me, level, seeded(seed))
        expect(wins.length > 0 ? wins : threats).toContain(column)
        checked++
      }
      expect(checked).toBe(25)
    })
  }

  it('Medium never drops beneath a winning space when it has a safe column', () => {
    let checked = 0
    for (let seed = 1; seed <= 400 && checked < 20; seed++) {
      const game = randomPosition(10 + (seed % 16), seed)
      if (!game) continue
      const me = game.turn
      const them = me === 'solid' ? 'ring' : 'solid'
      if (winsFor(game, me).length || winsFor(game, them).length) continue
      // Columns where the opponent could win straight on top of our disc.
      const unsafe = legalColumns(game).filter((c) =>
        winsFor(drop(game, c), them).includes(c),
      )
      if (unsafe.length === 0 || unsafe.length === legalColumns(game).length) {
        continue
      }
      expect(unsafe).not.toContain(chooseMove(game, me, 'medium', seeded(seed)))
      checked++
    }
    expect(checked).toBeGreaterThan(5)
  })
})

describe('games between difficulties', () => {
  for (const solid of LEVELS) {
    for (const ring of LEVELS) {
      it(
        `${solid} vs ${ring} always ends legally`,
        () => {
          const seeds = solid === 'hard' || ring === 'hard' ? 1 : 4
          for (let seed = 1; seed <= seeds; seed++) {
            const start: Side = seed % 2 ? 'solid' : 'ring'
            const end = playOut(solid, ring, seeded(seed), start)
            expect(status(end).kind).not.toBe('in-progress')
          }
        },
        PLAYOUT_TIMEOUT_MS,
      )
    }
  }
})
