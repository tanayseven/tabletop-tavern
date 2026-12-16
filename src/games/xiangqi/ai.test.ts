import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  chooseMove,
  evaluate,
  HARD_DEPTH,
  HARD_NODE_BUDGET,
  search,
} from './ai'
import {
  gameFrom,
  isLegal,
  legalMoves,
  newGame,
  play,
  pointAt,
  pointName,
  type Game,
  type Move,
  type Side,
  type Status,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/**
 * Hard runs a real search, so anything that calls it many times needs room.
 * One search is well under a quarter of a second; these are generous
 * multiples of that, not a measurement of it.
 */
const HARD_TIMEOUT_MS = 30_000
const PLAYOUT_TIMEOUT_MS = 180_000

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function name(move: Move): string {
  return `${pointName(move.from)}-${pointName(move.to)}`
}

function playAll(game: Game, moves: readonly string[]): Game {
  for (const text of moves) {
    const [from, to] = text.split('-').map(pointAt)
    const next = play(game, { from, to })
    if (next === game) throw new Error(`Illegal move in fixture: ${text}`)
    game = next
  }
  return game
}

/** Plays a whole game between two difficulties, returning how it ended. */
function playOut(
  levels: Record<Side, Difficulty>,
  rng: Rng,
): { result: Status; plies: number } {
  let game = newGame()
  let plies = 0
  while (game.status.kind === 'in-progress') {
    const move = chooseMove(game, levels[game.turn], rng)
    const next = play(game, move)
    // `play` hands back the same game for an illegal move, which would spin
    // here forever; fail instead.
    if (next === game) throw new Error(`illegal move ${name(move)}`)
    game = next
    plies += 1
  }
  return { result: game.status, plies }
}

// Positions from the doc's test cases.
const MATE_LAYOUT = { d1: 'G', a1: 'R', e8: 'S', e10: 'g', f10: 'a' }
/** Red's soldier on c6 looks free, but Red's chariot on c1 guards it. */
const BAIT = { d1: 'G', c1: 'R', c6: 'S', f10: 'g', c10: 'r', e9: 'a' }

describe('every difficulty plays only legal moves', () => {
  it.each(LEVELS)('%s, from the start', (level) => {
    const game = newGame()
    expect(isLegal(game, chooseMove(game, level, firstChoice))).toBe(true)
  })

  it.each(LEVELS)('%s, when in check', (level) => {
    const game = gameFrom(
      { e1: 'G', e5: 'R', e10: 'g', f10: 'a', c8: 'h' },
      'black',
    )
    const move = chooseMove(game, level, seeded(3))
    expect(isLegal(game, move)).toBe(true)
  })
})

describe('very easy', () => {
  it('picks a legal move at random', () => {
    const game = newGame()
    const chosen = new Set<string>()
    // Spread the seeds: neighbouring seeds give almost the same first draw.
    for (let seed = 1; seed <= 20; seed++) {
      chosen.add(name(chooseMove(game, 'very-easy', seeded(seed * 2654435761))))
    }
    // Twenty draws from 44 moves land on many different ones.
    expect(chosen.size).toBeGreaterThan(5)
  })

  it('is deterministic given the rng', () => {
    const game = newGame()
    expect(chooseMove(game, 'very-easy', firstChoice)).toEqual(
      legalMoves(game)[0],
    )
  })
})

describe('easy', () => {
  it('takes the most valuable capture on offer', () => {
    const game = gameFrom(
      { d1: 'G', b5: 'R', e6: 'S', f10: 'g', c7: 'h' },
      'black',
    )
    for (let seed = 1; seed <= 5; seed++) {
      expect(name(chooseMove(game, 'easy', seeded(seed)))).toBe('c7-b5')
    }
  })

  it('falls for a guarded piece', () => {
    const game = gameFrom(BAIT, 'black')
    expect(name(chooseMove(game, 'easy', firstChoice))).toBe('c10-c6')
  })
})

describe('medium', () => {
  it('sees the reply and declines the bait', () => {
    const game = gameFrom(BAIT, 'black')
    for (let seed = 1; seed <= 10; seed++) {
      expect(name(chooseMove(game, 'medium', seeded(seed)))).not.toBe('c10-c6')
    }
  })

  it('takes a checkmate in one', () => {
    const game = gameFrom(MATE_LAYOUT)
    const after = play(game, chooseMove(game, 'medium', seeded(1)))
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'red',
      reason: 'checkmate',
    })
  })

  it('takes a free chariot', () => {
    const game = gameFrom({ d1: 'G', a1: 'R', f10: 'g', a7: 'r' })
    expect(name(chooseMove(game, 'medium', seeded(2)))).toBe('a1-a7')
  })
})

describe('hard', () => {
  it('takes a checkmate in one', () => {
    const game = gameFrom(MATE_LAYOUT)
    const after = play(game, chooseMove(game, 'hard', seeded(1)))
    expect(after.status).toMatchObject({ kind: 'won', winner: 'red' })
  })

  it('declines the bait too', () => {
    const game = gameFrom(BAIT, 'black')
    for (let seed = 1; seed <= 5; seed++) {
      expect(name(chooseMove(game, 'hard', seeded(seed)))).not.toBe('c10-c6')
    }
  })

  it('will not trade a cannon for a guarded soldier', () => {
    // The cannon on e9 can jump its own soldier on e7 to take the soldier on
    // e5 -- but Red's horse on g4 takes the cannon straight back.
    const bait = gameFrom(
      { d1: 'G', e5: 'S', g4: 'H', e7: 's', e9: 'c', f10: 'g' },
      'black',
    )
    for (let seed = 1; seed <= 5; seed++) {
      expect(name(chooseMove(bait, 'hard', seeded(seed)))).not.toBe('e9-e5')
    }
  })

  it(
    'searches three moves deep from the start, inside its budget',
    () => {
      const result = search(
        newGame(),
        {
          depth: HARD_DEPTH,
          budget: HARD_NODE_BUDGET,
          quiescence: 4,
          jitter: 6,
        },
        seeded(1),
      )
      expect(result.depth).toBe(HARD_DEPTH)
      expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)
    },
    HARD_TIMEOUT_MS,
  )

  it('is capped by a node budget, not a clock', () => {
    // A tiny budget stops the search early but still yields a legal move,
    // and the same rng gives the same answer every time.
    const options = { depth: HARD_DEPTH, budget: 200, quiescence: 4, jitter: 6 }
    const a = search(newGame(), options, seeded(5))
    const b = search(newGame(), options, seeded(5))
    expect(a.depth).toBeLessThan(HARD_DEPTH)
    expect(isLegal(newGame(), a.move)).toBe(true)
    expect(a.move).toEqual(b.move)
  })

  it('is deterministic given the rng', () => {
    const game = playAll(newGame(), ['h3-e3'])
    expect(chooseMove(game, 'hard', seeded(9))).toEqual(
      chooseMove(game, 'hard', seeded(9)),
    )
  })
})

describe('repetition', () => {
  // Black's general shuffles e10-f10 while Red's chariot chases it with
  // check. After seven moves, chariot f5-e5 would bring the position round a
  // third time with Red checking throughout -- a loss for Red.
  const cycle = ['e10-f10', 'e5-f5', 'f10-e10', 'f5-e5']
  const brink = playAll(
    gameFrom({ d1: 'G', e5: 'R', e10: 'g', i10: 'r' }, 'black'),
    [...cycle, ...cycle.slice(0, 3)],
  )

  it.each(['medium', 'hard'] as const)(
    '%s will not lose to perpetual check',
    (level) => {
      expect(
        play(brink, { from: pointAt('f5'), to: pointAt('e5') }).status,
      ).toMatchObject({ kind: 'won', winner: 'black', reason: 'perpetual' })
      for (let seed = 1; seed <= 3; seed++) {
        const move = chooseMove(brink, level, seeded(seed))
        expect(play(brink, move).status).not.toMatchObject({
          reason: 'perpetual',
        })
      }
    },
    HARD_TIMEOUT_MS,
  )
})

describe('evaluate', () => {
  it('is zero-sum and level at the start', () => {
    const { board } = newGame()
    expect(evaluate(board, 'red')).toBe(0)
    expect(evaluate(board, 'black')).toBe(0)
  })

  it('counts material', () => {
    const { board } = gameFrom({ e1: 'G', a1: 'R', e10: 'g' })
    expect(evaluate(board, 'red')).toBeGreaterThan(800)
    expect(evaluate(board, 'black')).toBe(-evaluate(board, 'red'))
  })

  it('values a soldier more once it has crossed the river', () => {
    const home = gameFrom({ e1: 'G', a4: 'S', e10: 'g' }).board
    const across = gameFrom({ e1: 'G', a6: 'S', e10: 'g' }).board
    expect(evaluate(across, 'red')).toBeGreaterThan(evaluate(home, 'red'))
  })

  it('prefers horses on the middle files', () => {
    const edge = gameFrom({ e1: 'G', a3: 'H', e10: 'g' }).board
    const middle = gameFrom({ e1: 'G', d3: 'H', e10: 'g' }).board
    expect(evaluate(middle, 'red')).toBeGreaterThan(evaluate(edge, 'red'))
  })
})

describe('games between difficulties', () => {
  // Every pairing, each way round: whatever happens, the game must end by one
  // of the rules rather than an illegal move or a loop that never stops.
  const pairs = LEVELS.flatMap((red) =>
    LEVELS.map((black) => [red, black] as const),
  )

  it(
    'always end legally',
    () => {
      pairs.forEach(([red, black], index) => {
        const { result, plies } = playOut({ red, black }, seeded(index + 1))
        expect(result.kind).not.toBe('in-progress')
        expect(plies).toBeGreaterThan(0)
      })
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
