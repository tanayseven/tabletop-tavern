import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  chooseMove,
  DIFFICULTIES,
  ENDGAME_EMPTIES,
  ENDGAME_NODE_BUDGET,
  HARD_NODE_BUDGET,
  search,
  solveExact,
} from './ai'
import {
  counts,
  flipsFor,
  gameOf,
  legalMoves,
  newGame,
  play,
  squareAt,
  squareName,
  status,
  type Cell,
  type Game,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/**
 * Hard runs a real search, so a whole game of it needs room. One middle-game
 * search is roughly 150ms; these budgets are generous multiples of that, not
 * a measurement of it.
 */
const PLAYOUT_TIMEOUT_MS = 60_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Same notation as the rules tests: D, L, anything else empty. */
function boardOf(rows: readonly string[]): Cell[] {
  const cells = rows.join('').replace(/ /g, '')
  return [...cells].map((c) =>
    c === 'D' ? 'dark' : c === 'L' ? 'light' : null,
  )
}

/** Random play from the start until `empties` squares are left. */
function positionWith(empties: number, seed: number): Game {
  const rng = seeded(seed)
  for (;;) {
    let game = newGame()
    while (
      status(game).kind === 'in-progress' &&
      counts(game.board).empty > empties
    ) {
      const moves = legalMoves(game)
      game = play(game, moves[Math.floor(rng() * moves.length)])
    }
    if (
      status(game).kind === 'in-progress' &&
      counts(game.board).empty === empties
    ) {
      return game
    }
  }
}

/**
 * The exact final disc difference (Dark minus Light) with best play, by
 * plain minimax over every line -- slow, but nothing clever to get wrong.
 */
function bruteForce(game: Game): number {
  const result = status(game)
  if (result.kind === 'over') {
    const { dark, light } = counts(game.board)
    return dark - light
  }
  const values = legalMoves(game).map((m) => bruteForce(play(game, m)))
  return game.turn === 'dark' ? Math.max(...values) : Math.min(...values)
}

/** `value` from `side`'s point of view. */
function forSide(value: number, side: Side): number {
  return side === 'dark' ? value : -value
}

function playOut(
  dark: Difficulty,
  light: Difficulty,
  rng: Rng,
): { game: Game; moves: number } {
  let game = newGame()
  let moves = 0
  while (status(game).kind === 'in-progress') {
    const level = game.turn === 'dark' ? dark : light
    const move = chooseMove(game, level, rng)
    expect(legalMoves(game)).toContain(move)
    const next = play(game, move)
    expect(next).not.toBe(game)
    game = next
    moves++
    // 60 squares to fill, one disc a move: a game can't run longer.
    expect(moves).toBeLessThanOrEqual(60)
  }
  return { game, moves }
}

describe('difficulty options', () => {
  it('offers the four levels in order', () => {
    expect(DIFFICULTIES.map((d) => d.label)).toEqual([
      'Very Easy',
      'Easy',
      'Medium',
      'Hard',
    ])
  })

  it('does not promise that Hard is unbeatable', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).toMatch(/beatable/)
    expect(hard.blurb).not.toMatch(/perfectly\.$|unbeatable|never loses/i)
  })
})

describe('very easy', () => {
  it('plays a random legal move', () => {
    const game = newGame()
    // Legal squares in reading order: d3, c4, f5, e6.
    expect(squareName(chooseMove(game, 'very-easy', firstChoice))).toBe('d3')
    expect(squareName(chooseMove(game, 'very-easy', () => 0.99))).toBe('e6')
  })

  it('uses every legal move over many tries', () => {
    const rng = seeded(7)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      seen.add(squareName(chooseMove(newGame(), 'very-easy', rng)))
    }
    expect([...seen].sort()).toEqual(['c4', 'd3', 'e6', 'f5'])
  })
})

describe('easy', () => {
  it('plays the move that flips the most discs', () => {
    // a1 flips one disc (b1); h4 flips three (e4-g4).
    const game = gameOf(
      boardOf([
        '.LD.....',
        '........',
        '........',
        '...DLLL.',
        '...LD...',
        '........',
        '........',
        '........',
      ]),
      'dark',
    )
    expect(flipsFor(game.board, squareAt('h4'), 'dark')).toHaveLength(3)
    for (const seed of [1, 2, 3]) {
      expect(squareName(chooseMove(game, 'easy', seeded(seed)))).toBe('h4')
    }
  })

  it('breaks ties at random', () => {
    // Every opening move flips exactly one disc.
    expect(squareName(chooseMove(newGame(), 'easy', firstChoice))).toBe('d3')
    expect(squareName(chooseMove(newGame(), 'easy', () => 0.99))).toBe('e6')
  })
})

describe('medium', () => {
  it('takes a corner whenever it can, even when another move flips more', () => {
    const game = gameOf(
      boardOf([
        '.LD.....',
        '........',
        '........',
        '...DLLL.',
        '...LD...',
        '........',
        '........',
        '........',
      ]),
      'dark',
    )
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(squareName(chooseMove(game, 'medium', seeded(seed)))).toBe('a1')
    }
  })

  it('stays off the square diagonal to an empty corner', () => {
    // b2 would flip c3 and hand a1 to Light; the other moves don't.
    const game = gameOf(
      boardOf([
        '........',
        '........',
        '..L.....',
        '...DL...',
        '...LD...',
        '........',
        '........',
        '........',
      ]),
      'dark',
    )
    expect(legalMoves(game)).toContain(squareAt('b2'))
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(squareName(chooseMove(game, 'medium', seeded(seed)))).not.toBe(
        'b2',
      )
    }
  })

  it('varies its choice a little between games', () => {
    const seen = new Set<number>()
    for (let seed = 1; seed <= 20; seed++) {
      seen.add(chooseMove(newGame(), 'medium', seeded(seed)))
    }
    expect(seen.size).toBeGreaterThan(1)
  })
})

describe('hard', () => {
  it(
    'plays perfectly once few squares are empty',
    () => {
      // Positions small enough to check by brute force against every line.
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const game = positionWith(7, seed)
        const best = Math.max(
          ...legalMoves(game).map((m) =>
            forSide(bruteForce(play(game, m)), game.turn),
          ),
        )
        const chosen = chooseMove(game, 'hard', seeded(seed))
        expect(forSide(bruteForce(play(game, chosen)), game.turn)).toBe(best)

        const solved = solveExact(game, seeded(seed))!
        expect(solved.exact).toBe(true)
        expect(solved.score).toBe(best)
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    `works the game out exactly from ${ENDGAME_EMPTIES} empty squares, well inside its cap`,
    () => {
      for (const seed of [11, 12, 13, 14, 15]) {
        const game = positionWith(ENDGAME_EMPTIES, seed)
        const solved = solveExact(game, seeded(seed))
        expect(solved).not.toBeNull()
        expect(solved!.nodes).toBeLessThan(ENDGAME_NODE_BUDGET / 10)
        expect(chooseMove(game, 'hard', seeded(seed))).toBe(solved!.move)
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it('never throws away a win or a draw it could have had', () => {
    for (const seed of [1, 2, 3]) {
      const game = positionWith(4, seed)
      const solved = solveExact(game, seeded(seed))!
      const outcome = forSide(
        bruteForce(play(game, chooseMove(game, 'hard', seeded(seed)))),
        game.turn,
      )
      expect(outcome).toBe(solved.score)
    }
  })

  it('caps its middle-game thinking', () => {
    const game = positionWith(40, 3)
    const result = search(game, seeded(3))
    expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)
    expect(result.exact).toBe(false)
    expect(legalMoves(game)).toContain(result.move)
  })

  it('only estimates before the end is near: it can be outplayed', () => {
    // From the start the search is bounded well short of the end of the game,
    // so its score is an estimate, not a proof.
    const result = search(newGame(), firstChoice)
    expect(result.exact).toBe(false)
    expect(result.depth).toBeLessThan(60)
    expect(solveExact(newGame(), firstChoice, 1000)).toBeNull()
  })

  it('takes the only legal move without searching', () => {
    const game = gameOf(
      boardOf([
        '.LDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
      ]),
      'dark',
    )
    expect(chooseMove(game, 'hard', firstChoice)).toBe(squareAt('a1'))
  })

  it('is deterministic given the same rng', () => {
    const game = positionWith(44, 9)
    expect(chooseMove(game, 'hard', seeded(5))).toBe(
      chooseMove(game, 'hard', seeded(5)),
    )
  })

  it(
    'beats Very Easy',
    () => {
      for (const seed of [1, 2]) {
        const { game } = playOut('hard', 'very-easy', seeded(seed))
        const result = status(game)
        expect(result).toMatchObject({ kind: 'over', winner: 'dark' })
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )
})

describe('chooseMove', () => {
  it('refuses a finished game', () => {
    const over = gameOf(
      boardOf([
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'DDDDDDDD',
        'LLLLLLLL',
        'LLLLLLLL',
        'LLLLLLLL',
        'LLLLLLLL',
      ]),
    )
    expect(() => chooseMove(over, 'very-easy', firstChoice)).toThrow()
  })
})

describe('games between difficulties', () => {
  for (const dark of LEVELS) {
    for (const light of LEVELS) {
      it(
        `${dark} (Dark) against ${light} (Light) ends legally`,
        () => {
          const { game, moves } = playOut(dark, light, seeded(42))
          const result = status(game)
          expect(result.kind).toBe('over')
          const { dark: d, light: l, empty } = counts(game.board)
          expect(d + l + empty).toBe(64)
          expect(moves).toBe(60 - empty)
        },
        PLAYOUT_TIMEOUT_MS,
      )
    }
  }
})
