import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  chooseMove,
  DIFFICULTIES,
  evaluate,
  HARD_NODE_BUDGET,
  search,
} from './ai'
import {
  BUSY_MIDDLE,
  CHAIN,
  EASY_CAPTURE,
  END_BY_CAPTURE,
  MEDIUM_AVOIDS,
} from './fixtures'
import {
  legalMoves,
  newGame,
  pitNumber,
  play,
  replay,
  rowTotal,
  status,
  store,
  storeOf,
  type Game,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** Below any decided result's score, above any estimate's. */
const WIN_THRESHOLD = 100_000

function seedsInPlay(game: Game): number {
  return rowTotal(game, 'bottom') + rowTotal(game, 'top')
}

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/**
 * Hard runs a real search of a few hundred milliseconds, so anything that
 * calls it many times needs room. These are generous multiples, not
 * measurements.
 */
const HARD_TIMEOUT_MS = 30_000
const PLAYOUT_TIMEOUT_MS = 120_000

/**
 * Hard's budget for the many-game tests. The full budget makes a game of
 * Hard take several seconds, and the order of strength holds well below it.
 */
const TEST_HARD_BUDGET = 20_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function move(game: Game, level: Difficulty, rng: Rng): number {
  if (level === 'hard') {
    return search(game, { rng, nodeBudget: TEST_HARD_BUDGET }).move
  }
  return chooseMove(game, level, rng)
}

describe('Very Easy', () => {
  it('only ever plays its own non-empty pits, and varies', () => {
    const g = newGame('top')
    const seen = new Set<number>()
    const rng = seeded(3)
    for (let i = 0; i < 50; i++) {
      const hole = chooseMove(g, 'very-easy', rng)
      expect(legalMoves(g)).toContain(hole)
      seen.add(hole)
    }
    expect(seen.size).toBeGreaterThan(1)
  })
})

describe('Easy', () => {
  it('takes an extra turn when it can', () => {
    // Opening as the top row: pit 3's four seeds end in the store.
    const g = newGame('top')
    for (const seed of [1, 2, 3]) {
      const hole = chooseMove(g, 'easy', seeded(seed))
      expect(pitNumber(hole)).toBe(3)
      expect(play(g, hole).turn).toBe('top')
    }
  })

  it('prefers the extra-turn pit nearest its store', () => {
    // Pit 2's five seeds and pit 3's four both end in the store.
    const g = replay(CHAIN)
    const extras = legalMoves(g).filter(
      (h) => play(g, h).lastMove?.last === storeOf(g.turn),
    )
    expect(extras.map(pitNumber)).toEqual([2, 3])
    expect(pitNumber(chooseMove(g, 'easy', firstChoice))).toBe(3)
  })

  it('takes the biggest capture on offer', () => {
    const g = replay(EASY_CAPTURE)
    expect(g.turn).toBe('top')
    expect(store(g, 'top')).toBe(2)

    const hole = chooseMove(g, 'easy', firstChoice)
    expect(pitNumber(hole)).toBe(3)
    const after = play(g, hole)
    expect(after.lastMove?.capture?.count).toBe(8)
    expect(store(after, 'top')).toBe(10)
  })
})

describe('Medium', () => {
  it('avoids handing you a capture or an extra turn', () => {
    const g = replay(MEDIUM_AVOIDS)
    expect(g.turn).toBe('top')

    for (const seed of [1, 2, 3, 4, 5]) {
      const hole = chooseMove(g, 'medium', seeded(seed))
      expect(pitNumber(hole)).toBe(2)
    }

    // And the doc's reason: every other pit gives the bottom row a capture
    // or a sowing into its store on the very next move.
    for (const hole of legalMoves(g).filter((h) => pitNumber(h) !== 2)) {
      const reply = play(g, hole)
      const punished = legalMoves(reply).some((h) => {
        const last = play(reply, h).lastMove
        return last?.capture || last?.landedInStore
      })
      expect(punished).toBe(true)
    }
  })
})

describe('Hard', () => {
  it(
    'replies promptly in a busy middle game',
    () => {
      const g = replay(BUSY_MIDDLE)
      const started = performance.now()
      const result = search(g, { rng: firstChoice })
      const elapsed = performance.now() - started

      expect(legalMoves(g)).toContain(result.move)
      // Bounded by nodes, not time, so this is the real guarantee...
      expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 1)
      // ...and it still looks well past Medium's two turns.
      expect(result.depth).toBeGreaterThanOrEqual(5)
      // A generous wall-clock ceiling: about a second in the app.
      expect(elapsed).toBeLessThan(5_000)
    },
    HARD_TIMEOUT_MS,
  )

  it('searches to the very end once few seeds are left', () => {
    // Medium against itself down to a thin board, where the whole tree fits
    // in the budget: the score it reports is then a decided result rather
    // than an estimate.
    const rng = seeded(11)
    let g = newGame()
    while (!g.over && seedsInPlay(g) > 12) {
      g = play(g, chooseMove(g, 'medium', rng))
    }
    expect(g.over).toBe(false)
    expect(Math.abs(search(g, { rng: firstChoice }).score)).toBeGreaterThan(
      WIN_THRESHOLD,
    )
  })

  it('respects a smaller budget and still returns a legal move', () => {
    const g = replay(BUSY_MIDDLE)
    const result = search(g, { nodeBudget: 50, rng: firstChoice })
    expect(result.nodes).toBeLessThanOrEqual(51)
    expect(legalMoves(g)).toContain(result.move)
  })

  it('is described as strong but beatable, never perfect', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).toMatch(/not unbeatable/i)
    expect(hard.blurb).not.toMatch(/perfect/i)
  })
})

describe('evaluate', () => {
  it('ranks a decided game beyond any estimate', () => {
    const won = play(replay(END_BY_CAPTURE), 3) // bottom wins 38 to 10
    expect(evaluate(won, 'bottom')).toBeGreaterThan(WIN_THRESHOLD)
    expect(evaluate(won, 'top')).toBeLessThan(-WIN_THRESHOLD)
    expect(evaluate(newGame(), 'bottom')).toBe(0)
  })

  it('counts the seeds on each row only when looking deep', () => {
    const g = play(newGame(), 0) // four seeds moved along the bottom row
    expect(evaluate(g, 'bottom', false)).toBe(0)
    expect(evaluate(g, 'bottom', true)).toBe(0)
    const h = play(newGame(), 5) // one seed into the store, three across
    expect(evaluate(h, 'bottom', false)).toBe(4)
    expect(evaluate(h, 'bottom', true)).toBe(4 + (20 - 27))
  })
})

/**
 * The most valuable test here: it catches an opponent returning an illegal
 * move or a move that silently does nothing — the ways this engine could hang
 * the UI.
 */
describe('play-outs always terminate', () => {
  function playOut(bottom: Difficulty, top: Difficulty, seed: number) {
    const rng = seeded(seed)
    let g = newGame(seed % 2 ? 'bottom' : 'top')
    let moves = 0

    while (!g.over) {
      const level = g.turn === 'bottom' ? bottom : top
      const hole = move(g, level, rng)
      expect(legalMoves(g)).toContain(hole)

      const next = play(g, hole)
      expect(next).not.toBe(g)
      g = next
      moves++
      expect(moves).toBeLessThan(500)
    }
    return { result: status(g), moves }
  }

  for (const bottom of LEVELS) {
    for (const top of LEVELS) {
      it(
        `${bottom} vs ${top} reaches a legal finish`,
        () => {
          const seed = 101 + 4 * LEVELS.indexOf(bottom) + LEVELS.indexOf(top)
          const { result, moves } = playOut(bottom, top, seed)
          expect(['won', 'draw']).toContain(result.kind)
          if (result.kind !== 'in-progress') {
            expect(result.stores.bottom + result.stores.top).toBe(48)
          }
          expect(moves).toBeGreaterThan(0)
        },
        PLAYOUT_TIMEOUT_MS,
      )
    }
  }
})

describe('each level beats the one below it', () => {
  function wins(strong: Difficulty, weak: Difficulty, games: number) {
    let won = 0
    for (let seed = 1; seed <= games; seed++) {
      const rng = seeded(seed * 97)
      // Alternate both the row and who sows first, so neither the first-move
      // advantage nor one row's geometry decides the count.
      const strongSide: Side = seed % 2 ? 'bottom' : 'top'
      let g = newGame(seed % 4 < 2 ? 'bottom' : 'top')
      while (!g.over) {
        g = play(g, move(g, g.turn === strongSide ? strong : weak, rng))
      }
      const result = status(g)
      if (result.kind === 'won' && result.winner === strongSide) won++
    }
    return won
  }

  it('Easy beats Very Easy in most games', () => {
    expect(wins('easy', 'very-easy', 20)).toBeGreaterThanOrEqual(13)
  })

  it('Medium beats Easy in most games', () => {
    expect(wins('medium', 'easy', 20)).toBeGreaterThanOrEqual(13)
  })

  it(
    'Hard beats Medium in most games',
    () => {
      expect(wins('hard', 'medium', 10)).toBeGreaterThanOrEqual(6)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
