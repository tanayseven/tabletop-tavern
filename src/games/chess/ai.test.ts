import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseMove, evaluate, HARD_NODE_BUDGET, search } from './ai'
import {
  gameFromFen,
  legalMoves,
  newGame,
  play,
  squareAt,
  squareName,
  status,
  type Game,
  type Move,
  type Side,
  type Status,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/**
 * Hard runs a real search, so anything that calls it many times needs room.
 * One search is well under half a second; these are generous multiples of
 * that, not a measurement of it.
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

function isLegal(game: Game, move: Move): boolean {
  return legalMoves(game).some(
    (m) =>
      m.from === move.from &&
      m.to === move.to &&
      m.promotion === move.promotion,
  )
}

function name(move: Move): string {
  return squareName(move.from) + squareName(move.to)
}

/** Plays a whole game between two difficulties, returning how it ended. */
function playOut(
  levels: Record<Side, Difficulty>,
  rng: Rng,
): { result: Status; plies: number } {
  let game = newGame()
  let plies = 0
  while (status(game).kind === 'in-progress') {
    const move = chooseMove(game, levels[game.position.turn], rng)
    const next = play(game, move)
    // `play` hands back the same game for an illegal move, which would spin
    // here forever; fail instead.
    expect(next, `illegal move ${name(move)}`).not.toBe(game)
    game = next
    plies++
  }
  return { result: status(game), plies }
}

describe('every difficulty plays only legal moves', () => {
  const positions: [string, string][] = [
    ['the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['castling', 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'],
    ['en passant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'],
    ['promotion', '3r3k/4P3/8/8/8/8/8/K7 w - - 0 1'],
    ['check', '4k3/8/8/8/1b6/8/8/1N2K3 w - - 0 1'],
    [
      'a crowded middlegame',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    ],
  ]

  for (const level of LEVELS) {
    it(
      level,
      () => {
        for (const [, fen] of positions) {
          const game = gameFromFen(fen)
          for (let seed = 1; seed <= 5; seed++) {
            expect(isLegal(game, chooseMove(game, level, seeded(seed)))).toBe(
              true,
            )
          }
        }
      },
      HARD_TIMEOUT_MS,
    )
  }
})

describe('promotion', () => {
  it('is always to a queen', () => {
    // The pawn's only moves are promotions, by advancing or capturing.
    const game = gameFromFen('3r3k/4P3/8/8/8/8/8/K7 w - - 0 1')
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 10; seed++) {
        const move = chooseMove(game, level, seeded(seed))
        if (move.from === squareAt('e7')) expect(move.promotion).toBe('queen')
      }
    }
  })

  it('is chosen for a lone pawn by every level', () => {
    const game = gameFromFen('k7/4P3/K7/8/8/8/8/8 w - - 0 1')
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const move = chooseMove(game, level, () => 0.99)
      if (move.from === squareAt('e7')) expect(move.promotion).toBe('queen')
    }
  })
})

describe('easy', () => {
  it('takes a piece left undefended', () => {
    // The knight on e5 hangs to the rook.
    const game = gameFromFen('4k3/8/8/4n3/8/8/8/4R1K1 w - - 0 1')
    expect(name(chooseMove(game, 'easy', () => 0))).toBe('e1e5')
  })

  it('takes the most valuable piece on offer', () => {
    // The knight on c6 attacks both the queen on d8 and the pawn on a5.
    const game = gameFromFen('3qk3/8/2N5/p7/8/8/8/4K3 w - - 0 1')
    expect(name(chooseMove(game, 'easy', () => 0.99))).toBe('c6d8')
  })

  it("doesn't notice that a capture loses the piece", () => {
    // Queen takes a pawn defended by another pawn.
    const game = gameFromFen('4k3/8/2p5/3p4/8/8/3Q4/4K3 w - - 0 1')
    expect(name(chooseMove(game, 'easy', () => 0))).toBe('d2d5')
  })
})

describe('medium', () => {
  it("won't take a pawn that costs its queen", () => {
    const game = gameFromFen('4k3/8/2p5/3p4/8/8/3Q4/4K3 w - - 0 1')
    for (let seed = 1; seed <= 10; seed++) {
      expect(name(chooseMove(game, 'medium', seeded(seed)))).not.toBe('d2d5')
    }
  })

  it('takes a free queen', () => {
    const game = gameFromFen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1')
    for (let seed = 1; seed <= 5; seed++) {
      expect(name(chooseMove(game, 'medium', seeded(seed)))).toBe('d1d5')
    }
  })

  it('sees a one-move mating trap', () => {
    // Light's king is boxed in by its own pawns. Taking the a7 pawn with the
    // rook leaves the back rank open to Re8, mate.
    const game = gameFromFen('k3r3/p7/8/8/8/8/5PPP/R5K1 w - - 0 1')
    for (let seed = 1; seed <= 10; seed++) {
      expect(name(chooseMove(game, 'medium', seeded(seed)))).not.toBe('a1a7')
    }
  })
})

describe('hard', () => {
  it('finds a checkmate in one', () => {
    // Back-rank mate: Ra8.
    const game = gameFromFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')
    const move = chooseMove(game, 'hard')
    expect(status(play(game, move)).kind).toBe('checkmate')
  })

  it('finds a checkmate in one for Dark too', () => {
    const game = gameFromFen('r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1')
    const move = chooseMove(game, 'hard')
    expect(status(play(game, move))).toEqual({
      kind: 'checkmate',
      winner: 'dark',
    })
  })

  it('punishes a loose piece', () => {
    // The knight on d4 has wandered off undefended -- the queen behind it is
    // blocked by her own pawn -- and the e5 pawn can take it.
    const game = gameFromFen(
      'rnbqkbnr/pppp1ppp/8/4p3/3N4/8/PPPPPPPP/R1BQKBNR b KQkq - 0 1',
    )
    expect(name(chooseMove(game, 'hard'))).toBe('e5d4')
  })

  it(
    'is deterministic: the same position gives the same move',
    () => {
      const game = gameFromFen(
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      )
      const first = chooseMove(game, 'hard', seeded(1))
      const second = chooseMove(game, 'hard', seeded(99))
      expect(second).toEqual(first)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'is capped by a node budget, not a clock',
    () => {
      const game = gameFromFen(
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      )
      const result = search(game)
      expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)

      // A tiny budget still returns a legal move rather than nothing.
      const starved = search(game, { nodeBudget: 10 })
      expect(starved.nodes).toBeLessThanOrEqual(11)
      expect(isLegal(game, starved.move)).toBe(true)
    },
    HARD_TIMEOUT_MS,
  )

  it('steers a bare king to the edge to mate it', () => {
    // The mop-up term: the same material scores better with the lone king
    // cornered than centred.
    const cornered = gameFromFen('k7/8/2K5/8/8/8/8/7Q w - - 0 1')
    const centred = gameFromFen('8/8/8/3k4/8/8/8/K6Q w - - 0 1')
    expect(evaluate(cornered.position, 'light')).toBeGreaterThan(
      evaluate(centred.position, 'light'),
    )
  })

  it('avoids repeating into a draw when it is winning', () => {
    // Light is a queen up. After the kings shuffle, Kg1 would bring back
    // the starting position for the third time; Hard must play anything else.
    let game = gameFromFen('4k3/8/8/8/8/8/8/Q5K1 b - - 0 1')
    for (const text of 'e8d8 g1g2 d8e8 g2g1 e8d8 g1g2 d8e8'.split(' ')) {
      game = play(game, {
        from: squareAt(text.slice(0, 2)),
        to: squareAt(text.slice(2)),
      })
    }
    expect(status(game).kind).toBe('in-progress')
    expect(
      status(play(game, { from: squareAt('g2'), to: squareAt('g1') })),
    ).toEqual({ kind: 'draw', reason: 'repetition' })
    const move = chooseMove(game, 'hard')
    expect(status(play(game, move)).kind).not.toBe('draw')
  })
})

describe('evaluate', () => {
  it('is zero-sum and level at the start', () => {
    const { position } = newGame()
    expect(evaluate(position, 'light')).toBe(0)
    expect(evaluate(position, 'dark')).toBe(0)
  })

  it('counts material', () => {
    const { position } = gameFromFen('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')
    expect(evaluate(position, 'light')).toBeGreaterThan(800)
    expect(evaluate(position, 'dark')).toBe(-evaluate(position, 'light'))
  })

  it('prefers developed knights', () => {
    const home = gameFromFen(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    )
    const out = gameFromFen(
      'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1',
    )
    expect(evaluate(out.position, 'light')).toBeGreaterThan(
      evaluate(home.position, 'light'),
    )
  })
})

describe('games between difficulties', () => {
  const pairs: [Difficulty, Difficulty][] = [
    ['very-easy', 'very-easy'],
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'medium'],
    ['medium', 'hard'],
    ['hard', 'very-easy'],
    ['hard', 'hard'],
  ]

  for (const [light, dark] of pairs) {
    it(
      `${light} against ${dark} reaches a legal finish`,
      () => {
        const { result } = playOut({ light, dark }, seeded(7))
        expect(result.kind).not.toBe('in-progress')
      },
      PLAYOUT_TIMEOUT_MS,
    )
  }

  it(
    'Hard beats Very Easy in the overwhelming majority of games',
    () => {
      const games = 6
      let wins = 0
      for (let seed = 1; seed <= games; seed++) {
        // Alternate colours so neither side's first move decides it.
        const hard: Side = seed % 2 ? 'light' : 'dark'
        const levels = {
          [hard]: 'hard',
          [hard === 'light' ? 'dark' : 'light']: 'very-easy',
        } as Record<Side, Difficulty>
        const { result } = playOut(levels, seeded(seed))
        if (result.kind === 'checkmate' && result.winner === hard) wins++
      }
      expect(wins).toBeGreaterThanOrEqual(games - 1)
    },
    PLAYOUT_TIMEOUT_MS * 2,
  )
})
