import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  chooseMove,
  evaluate,
  HARD_NODE_BUDGET,
  mediumScore,
  search,
} from './ai'
import {
  fromDiagram,
  legalMoves,
  newGame,
  play,
  squareName,
  status,
  type Game,
  type Move,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']
const EMPTY_ROW = '........'

/** Hard runs a real search; anything calling it many times needs room. */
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

function isLegal(game: Game, move: Move): boolean {
  return legalMoves(game).some(
    (m) =>
      m.from === move.from &&
      m.path.length === move.path.length &&
      m.path.every((square, index) => square === move.path[index]),
  )
}

function describeMove(move: Move): string {
  return [move.from, ...move.path].map(squareName).join('-')
}

/**
 * Light has two captures: c3 x b4 takes a single man, while g3 x f4 x d6 takes
 * a king and a man. Easy and up should take the bigger haul.
 */
const UNEQUAL_CAPTURES = fromDiagram(
  [
    '.d......', // b8
    EMPTY_ROW,
    '...d....', // d6
    EMPTY_ROW,
    '.d...D..', // b4, f4 (a king)
    '..l...l.', // c3, g3
    EMPTY_ROW,
    EMPTY_ROW,
  ],
  'light',
)

describe('every difficulty plays legally', () => {
  const positions: [string, Game][] = [
    ['the opening', newGame()],
    ['a forced capture', UNEQUAL_CAPTURES],
  ]

  for (const level of LEVELS) {
    it(
      `${level} returns a legal move`,
      () => {
        for (const [, game] of positions) {
          for (let seed = 1; seed <= 5; seed++) {
            expect(isLegal(game, chooseMove(game, level, seeded(seed)))).toBe(
              true,
            )
          }
        }
      },
      HARD_TIMEOUT_MS,
    )

    it(`${level} always captures when it must, and completes the chain`, () => {
      const move = chooseMove(UNEQUAL_CAPTURES, level, seeded(3))
      expect(move.captures.length).toBeGreaterThan(0)
      // A chain stopped early is not in the legal list at all.
      expect(isLegal(UNEQUAL_CAPTURES, move)).toBe(true)
    })
  }
})

describe('easy', () => {
  it('takes the capture that removes the most', () => {
    expect(legalMoves(UNEQUAL_CAPTURES)).toHaveLength(2)
    for (let seed = 1; seed <= 10; seed++) {
      const move = chooseMove(UNEQUAL_CAPTURES, 'easy', seeded(seed))
      expect(describeMove(move)).toBe('g3-e5-c7')
    }
  })

  it('counts a king for more than a man', () => {
    // c3 can take a man on b4 or a king on d4; each is a single jump.
    const game = fromDiagram(
      [
        '.d......', // b8
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '.d.D....', // b4, d4
        '..l.....', // c3
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    for (let seed = 1; seed <= 10; seed++) {
      const move = chooseMove(game, 'easy', seeded(seed))
      expect(squareName(move.captures[0])).toBe('d4')
    }
  })

  it('crowns a man when it can and there is nothing to capture', () => {
    const game = fromDiagram(
      [
        '.......d', // h8
        'l.......', // a7
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '.l......', // b2
        EMPTY_ROW,
      ],
      'light',
    )
    for (let seed = 1; seed <= 10; seed++) {
      const move = chooseMove(game, 'easy', seeded(seed))
      expect(describeMove(move)).toBe('a7-b8')
    }
  })
})

/**
 * Light's man on c3 can step to b4 or d4. On d4 it is jumped by the Dark man
 * on e5 for nothing; b4 is safe.
 */
const HANGING = fromDiagram(
  [
    '.d......', // b8
    EMPTY_ROW,
    EMPTY_ROW,
    '....d...', // e5
    EMPTY_ROW,
    '..l.....', // c3
    EMPTY_ROW,
    EMPTY_ROW,
  ],
  'light',
)

describe('medium', () => {
  it('will not hand over a piece for nothing', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const move = chooseMove(HANGING, 'medium', seeded(seed))
      expect(squareName(move.path[0])).toBe('b4')
    }
  })

  it('rates the hanging move below the safe one', () => {
    const [toB4, toD4] = ['b4', 'd4'].map(
      (to) =>
        legalMoves(HANGING).find((m) => squareName(m.path[0]) === to) as Move,
    )
    expect(mediumScore(HANGING, 'light', toB4)).toBeGreaterThan(
      mediumScore(HANGING, 'light', toD4),
    )
  })
})

describe('evaluate', () => {
  it('is symmetric: a position good for one side is bad for the other', () => {
    expect(evaluate(HANGING, 'light')).toBe(-evaluate(HANGING, 'dark'))
    expect(evaluate(newGame(), 'dark')).toBe(0)
  })

  it('values a king above a man', () => {
    const man = fromDiagram(
      [
        '.d......',
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '...l....',
        ...Array(3).fill(EMPTY_ROW),
      ],
      'light',
    )
    const king = fromDiagram(
      [
        '.d......',
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '...L....',
        ...Array(3).fill(EMPTY_ROW),
      ],
      'light',
    )
    expect(evaluate(king, 'light')).toBeGreaterThan(evaluate(man, 'light'))
  })

  it('scores a win above everything and a faster win above a slower one', () => {
    const won = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '...l....',
        ...Array(3).fill(EMPTY_ROW),
      ],
      'dark',
    )
    expect(evaluate(won, 'light')).toBeGreaterThan(evaluate(HANGING, 'light'))
    expect(evaluate(won, 'light', 0)).toBeGreaterThan(evaluate(won, 'light', 5))
  })
})

describe('hard', () => {
  it('does not hang a piece', () => {
    expect(squareName(chooseMove(HANGING, 'hard').path[0])).toBe('b4')
  })

  it('is deterministic: the same position always produces the same move', () => {
    const game = play(newGame(), legalMoves(newGame())[0])
    const first = chooseMove(game, 'hard', seeded(1))
    const again = chooseMove(game, 'hard', seeded(99))
    expect(again).toEqual(first)
  })

  it(
    'never exceeds its node budget',
    () => {
      const result = search(newGame())
      expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)
      expect(isLegal(newGame(), result.move)).toBe(true)
    },
    HARD_TIMEOUT_MS,
  )

  it('respects a smaller budget and still returns a legal move', () => {
    const result = search(newGame(), { nodeBudget: 50 })
    expect(result.nodes).toBeLessThanOrEqual(51)
    expect(isLegal(newGame(), result.move)).toBe(true)
  })

  it('answers a single forced move without searching', () => {
    const game = fromDiagram(
      [
        '.d......',
        EMPTY_ROW,
        EMPTY_ROW,
        '....d...', // e5
        '...l....', // d4 must take it
        ...Array(3).fill(EMPTY_ROW),
      ],
      'light',
    )
    expect(search(game).nodes).toBe(0)
  })
})

/**
 * The guarantee the UI relies on: every pairing reaches a legal finish, by a
 * win or by the forty-move draw. Catches an illegal move, a move that does
 * nothing, and a draw count that never fires.
 */
describe('play-outs always terminate', () => {
  function playOut(dark: Difficulty, light: Difficulty, seed: number) {
    const rng = seeded(seed)
    let game = newGame()
    let plies = 0
    while (status(game).kind === 'in-progress') {
      const level = game.turn === 'dark' ? dark : light
      const move = chooseMove(game, level, rng)
      const next = play(game, move)
      expect(next).not.toBe(game)
      game = next
      plies++
      // Twelve pieces a side can only be captured or crowned so many times,
      // and each such event resets an 80-move count: a generous ceiling.
      expect(plies).toBeLessThan(2000)
    }
    return status(game)
  }

  const pairings: [Difficulty, Difficulty][] = [
    ['very-easy', 'very-easy'],
    ['easy', 'medium'],
    ['medium', 'very-easy'],
    ['hard', 'easy'],
    ['medium', 'hard'],
  ]

  for (const [dark, light] of pairings) {
    it(
      `${dark} vs ${light} reaches a legal finish`,
      () => {
        for (let seed = 1; seed <= 2; seed++) {
          expect(playOut(dark, light, seed).kind).not.toBe('in-progress')
        }
      },
      PLAYOUT_TIMEOUT_MS,
    )
  }

  it(
    'Hard beats Very Easy in the overwhelming majority of games',
    () => {
      let hardWins = 0
      const games = 6
      for (let seed = 1; seed <= games; seed++) {
        const hardSide: Side = seed % 2 === 0 ? 'dark' : 'light'
        const result =
          hardSide === 'dark'
            ? playOut('hard', 'very-easy', seed)
            : playOut('very-easy', 'hard', seed)
        if (result.kind === 'won' && result.winner === hardSide) hardWins++
      }
      expect(hardWins).toBeGreaterThanOrEqual(games - 1)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
