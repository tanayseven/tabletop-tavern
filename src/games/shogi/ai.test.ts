import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseMove, evaluate, HARD_BUDGET, search } from './ai'
import {
  fromSfen,
  gameFrom,
  isDrop,
  moveText,
  newGame,
  play,
  playAll,
  sameMove,
  squareAt,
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
const PLAYOUT_TIMEOUT_MS = 180_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  // Spread small seeds apart, or their first draws are all but identical.
  let state = Math.imul(seed, 0x9e3779b9) >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** A game from the design doc's notation: [rows, turn, hands, rest]. */
function game(rows: string, turn: 'b' | 'w', hands: string, rest?: Side): Game {
  return gameFrom(fromSfen(rows, turn === 'b' ? 'sente' : 'gote', hands, rest))
}

function isLegal(g: Game, move: Move): boolean {
  return g.legal.some((m) => sameMove(m, move))
}

/** Can the side to move checkmate at once? */
function hasMateInOne(g: Game): boolean {
  return g.legal.some((m) => play(g, m).status.kind === 'won')
}

// The doc's test positions.
const HEAD_GOLD = game('4k4/9/4P4/9/9/9/9/9/4K4', 'b', '-', 'sente')
const FREE_ROOK = game('8k/9/9/9/4r4/4G4/9/9/K8', 'b', '-', 'gote')
const GUARDED_SILVER = game('8k/9/9/4p4/4s4/9/9/4R4/K8', 'b', '-', 'gote')
const MATE_THREAT = game('4k4/9/4P4/9/9/9/9/9/K8', 'w', 'G', 'gote')
const PAWN_MATE_BAIT = game('7lk/9/8G/9/9/9/9/9/K8', 'b', 'P', 'gote')

/** Plays a whole game between two difficulties, returning how it ended. */
function playOut(
  levels: Record<Side, Difficulty>,
  rng: Rng,
): { result: Status; plies: number } {
  let g = newGame()
  let plies = 0
  while (g.status.kind === 'in-progress') {
    const move = chooseMove(g, levels[g.position.turn], rng)
    const next = play(g, move)
    // `play` hands back the same game for an illegal move, which would spin
    // here forever; fail instead.
    expect(next, `illegal move ${moveText(move)}`).not.toBe(g)
    g = next
    plies++
  }
  return { result: g.status, plies }
}

describe('every difficulty plays only legal moves', () => {
  const positions: Game[] = [
    newGame(),
    playAll(newGame(), '7g7f 3c3d 8h2b+ 3a2b 2g2f 8c8d'),
    // In check, with drops that block.
    game('4r3k/9/9/9/9/9/G8/9/4K4', 'b', '-', 'sente'),
    // A full hand: hundreds of drops.
    MATE_THREAT,
    // Promotion choices and a forced promotion.
    game('8k/4P4/9/4S4/9/9/9/9/K8', 'b', '-', 'gote'),
  ]

  for (const level of LEVELS) {
    it(
      level,
      () => {
        for (const g of positions) {
          for (let seed = 1; seed <= 3; seed++) {
            expect(isLegal(g, chooseMove(g, level, seeded(seed)))).toBe(true)
          }
        }
      },
      HARD_TIMEOUT_MS,
    )
  }

  it('never checkmates with a dropped pawn, at any level', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 5; seed++) {
        const move = chooseMove(PAWN_MATE_BAIT, level, seeded(seed))
        expect(moveText(move)).not.toBe('P*1b')
      }
    }
  })
})

describe('very easy', () => {
  it('plays a variety of moves, not one fixed choice', () => {
    const g = newGame()
    const seen = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      seen.add(moveText(chooseMove(g, 'very-easy', seeded(seed))))
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})

describe('easy', () => {
  it('takes a piece left for free', () => {
    for (let seed = 1; seed <= 5; seed++) {
      expect(moveText(chooseMove(FREE_ROOK, 'easy', seeded(seed)))).toBe('5f5e')
    }
  })

  it('grabs a guarded piece and loses its rook for it', () => {
    for (let seed = 1; seed <= 5; seed++) {
      expect(moveText(chooseMove(GUARDED_SILVER, 'easy', seeded(seed)))).toBe(
        '5h5e',
      )
    }
  })

  it('moves at random when nothing can be gained', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      seen.add(moveText(chooseMove(newGame(), 'easy', seeded(seed))))
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})

describe('medium', () => {
  it('declines the same guarded piece', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const move = moveText(chooseMove(GUARDED_SILVER, 'medium', seeded(seed)))
      expect(move).not.toMatch(/^5h5e/)
    }
  })

  it('takes a checkmate in one', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const move = chooseMove(HEAD_GOLD, 'medium', seeded(seed))
      expect(play(HEAD_GOLD, move).status).toMatchObject({
        kind: 'won',
        winner: 'sente',
      })
    }
  })

  it('takes a checkmate in one even when both hands are full', () => {
    // Hundreds of drops a side: too many for Medium's two-ply search to
    // finish inside its budget, which once left it blind to this mate.
    const crowded = game('4k4/9/4P4/9/9/9/9/9/4K4', 'b', 'GRBP', 'gote')
    expect(crowded.legal.length).toBeGreaterThan(200)
    for (let seed = 1; seed <= 3; seed++) {
      const move = chooseMove(crowded, 'medium', seeded(seed))
      expect(play(crowded, move).status).toMatchObject({
        kind: 'won',
        winner: 'sente',
        reason: 'checkmate',
      })
    }
  })

  it('takes a piece left for free', () => {
    for (let seed = 1; seed <= 5; seed++) {
      expect(moveText(chooseMove(FREE_ROOK, 'medium', seeded(seed)))).toBe(
        '5f5e',
      )
    }
  })
})

describe('hard', () => {
  it(
    'takes a checkmate in one',
    () => {
      const move = chooseMove(HEAD_GOLD, 'hard')
      expect(play(HEAD_GOLD, move).status).toMatchObject({
        kind: 'won',
        winner: 'sente',
      })
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'sees a checkmate threat and stops it',
    () => {
      // Sente threatens G*5b, mate. Whatever Hard plays, it must not leave a
      // mate in one behind it.
      expect(
        hasMateInOne(gameFrom({ ...MATE_THREAT.position, turn: 'sente' })),
      ).toBe(true)
      const after = play(MATE_THREAT, chooseMove(MATE_THREAT, 'hard'))
      expect(after.status.kind).toBe('in-progress')
      expect(hasMateInOne(after)).toBe(false)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'does not take the guarded piece either',
    () => {
      expect(moveText(chooseMove(GUARDED_SILVER, 'hard'))).not.toMatch(/^5h5e/)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'punishes a loose piece',
    () => {
      // Gote's bishop on 5e is unguarded and Sente's silver can take it.
      const g = game('4k4/9/9/9/4b4/4S4/9/9/4K4', 'b', '-')
      expect(moveText(chooseMove(g, 'hard'))).toBe('5f5e')
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'avoids losing by perpetual check',
    () => {
      // The dragon has chased the king between 1a and 2a three times; a
      // fourth check from 1c would lose. Hard has a full hand to play instead.
      const PERPETUAL = '1a2a 1c2c 2a1a 2c1c'
      const g = playAll(
        game('6l1k/9/8+R/9/9/9/9/9/K8', 'w', '-', 'sente'),
        `${PERPETUAL} ${PERPETUAL} 1a2a 1c2c 2a1a`,
      )
      expect(playAll(g, '2c1c').status).toMatchObject({
        reason: 'perpetual-check',
      })
      const move = chooseMove(g, 'hard')
      expect(play(g, move).status).not.toMatchObject({
        reason: 'perpetual-check',
      })
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'is deterministic: the same position gives the same move',
    () => {
      const g = playAll(newGame(), '7g7f 3c3d 8h2b+ 3a2b')
      expect(chooseMove(g, 'hard', seeded(99))).toEqual(
        chooseMove(g, 'hard', seeded(1)),
      )
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'is capped by a work budget, so it always replies promptly',
    () => {
      // A full hand is the most expensive kind of position there is.
      const started = performance.now()
      const result = search(MATE_THREAT)
      const elapsed = performance.now() - started
      expect(result.work).toBeLessThanOrEqual(HARD_BUDGET + 1000)
      // Generous for a slow CI machine; a desktop takes a fraction of this.
      expect(elapsed).toBeLessThan(3000)

      // A tiny budget still returns a legal move rather than nothing.
      const starved = search(MATE_THREAT, { budget: 10 })
      expect(isLegal(MATE_THREAT, starved.move)).toBe(true)
    },
    HARD_TIMEOUT_MS,
  )

  it(
    'considers declining an optional promotion',
    () => {
      // Both forms of each promoting move are in the search: none is dropped
      // up front, so a non-promotion can be chosen when it is better.
      const g = game('8k/9/9/4S4/9/9/9/9/K8', 'b', '-', 'gote')
      const from = squareAt('5d')
      const to = squareAt('5c')
      const moves = g.legal.filter(
        (m) => !isDrop(m) && m.from === from && m.to === to,
      )
      expect(moves).toHaveLength(2)
      expect(isLegal(g, chooseMove(g, 'hard'))).toBe(true)
    },
    HARD_TIMEOUT_MS,
  )
})

describe('evaluate', () => {
  it('is zero-sum and level at the start', () => {
    const { position } = newGame()
    expect(evaluate(position, 'sente')).toBe(0)
    expect(evaluate(position, 'gote')).toBe(0)
  })

  it('counts material on the board and in hand', () => {
    const traded = playAll(newGame(), '7g7f 3c3d 8h2b+').position
    expect(evaluate(traded, 'sente')).toBeGreaterThan(800)
    expect(evaluate(traded, 'gote')).toBe(-evaluate(traded, 'sente'))
  })

  it('values a piece in hand above the same piece on the board', () => {
    const onBoard = fromSfen('4k4/9/9/9/9/9/9/4S4/4K4', 'sente')
    const inHand = fromSfen('4k4/9/9/9/9/9/9/9/4K4', 'sente', 'S')
    // Guards beside the king score too, so compare away from it.
    const away = fromSfen('4k4/9/9/9/S8/9/9/9/4K4', 'sente')
    expect(evaluate(inHand, 'sente')).toBeGreaterThan(evaluate(away, 'sente'))
    expect(evaluate(onBoard, 'sente')).toBeGreaterThan(evaluate(away, 'sente'))
  })
})

describe('games between difficulties', () => {
  const pairs: [Difficulty, Difficulty][] = []
  for (const [i, a] of LEVELS.entries()) {
    for (const b of LEVELS.slice(i)) pairs.push([a, b])
  }

  for (const [first, second] of pairs) {
    it(
      `${first} against ${second} reaches a legal finish`,
      () => {
        // Each pairing twice, with the sides swapped -- except Hard against
        // itself, which is deterministic and by far the slowest.
        const seeds = first === 'hard' && second === 'hard' ? [1] : [1, 2]
        for (const seed of seeds) {
          const sente = seed === 1 ? first : second
          const gote = seed === 1 ? second : first
          const { result, plies } = playOut({ sente, gote }, seeded(seed))
          expect(result.kind).not.toBe('in-progress')
          expect(plies).toBeLessThanOrEqual(256)
        }
      },
      PLAYOUT_TIMEOUT_MS,
    )
  }

  it('many random games all end legally', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { result } = playOut(
        { sente: 'very-easy', gote: 'very-easy' },
        seeded(seed),
      )
      expect(result.kind).not.toBe('in-progress')
    }
  })

  it(
    'Hard beats Very Easy',
    () => {
      for (const seed of [3, 4]) {
        const hard: Side = seed % 2 ? 'sente' : 'gote'
        const levels = {
          [hard]: 'hard',
          [hard === 'sente' ? 'gote' : 'sente']: 'very-easy',
        } as Record<Side, Difficulty>
        const { result } = playOut(levels, seeded(seed))
        expect(result).toMatchObject({ kind: 'won', winner: hard })
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
