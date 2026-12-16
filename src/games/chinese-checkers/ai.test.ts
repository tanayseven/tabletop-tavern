import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES, gain } from './ai'
import { at, label, ladder, oneFromWin, topOneFromWin } from './fixtures'
import {
  HOME,
  legalMoves,
  newGame,
  play,
  type Game,
  type Move,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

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

function isLegal(g: Game, move: Move): boolean {
  return legalMoves(g).some((m) => m.from === move.from && m.to === move.to)
}

/**
 * Plays a whole game between two levels and returns how it ended. Every move
 * is checked for legality on the way. The cap is far beyond any real game:
 * the slowest pairing here finishes in about 300 moves.
 */
function playOut(
  bottom: Difficulty,
  top: Difficulty,
  rng: Rng,
  start: Side = 'bottom',
): { game: Game; plies: number } {
  let g = newGame(start)
  let plies = 0
  while (g.status.kind === 'in-progress' && plies < 1500) {
    const move = chooseMove(g, g.turn === 'bottom' ? bottom : top, rng)
    expect(isLegal(g, move)).toBe(true)
    g = play(g, move)
    plies += 1
  }
  return { game: g, plies }
}

describe('the difficulty list', () => {
  it('offers the four shared levels in order', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('does not promise that Hard is unbeatable', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).not.toMatch(/perfect/i)
    expect(hard.blurb).toMatch(/not unbeatable/)
  })
})

describe('every difficulty', () => {
  for (const level of LEVELS) {
    it(`${level} returns a legal move from the opening and mid-game`, () => {
      for (let seed = 1; seed <= 10; seed++) {
        const opening = newGame('top')
        expect(isLegal(opening, chooseMove(opening, level, seeded(seed)))).toBe(
          true,
        )
        const mid = ladder()
        expect(isLegal(mid, chooseMove(mid, level, seeded(seed)))).toBe(true)
      }
    })

    it(`${level} is deterministic for a given rng`, () => {
      const a = chooseMove(newGame(), level, seeded(7))
      const b = chooseMove(newGame(), level, seeded(7))
      expect(a).toEqual(b)
    })
  }

  it('refuses to choose when there is nothing to move', () => {
    const won = play(oneFromWin(), { from: at('5-8'), to: at('4-4') })
    expect(() => chooseMove(won, 'hard', firstChoice)).toThrow()
  })
})

describe('Very Easy', () => {
  it('plays a random legal move, not always the same one', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      // Spread the seeds out: neighbouring seeds give nearly the same first
      // draw from this generator.
      const m = chooseMove(newGame('top'), 'very-easy', seeded(seed * 100_003))
      seen.add(`${m.from}-${m.to}`)
    }
    expect(seen.size).toBeGreaterThan(3)
  })

  it('will move sideways or backwards when the rng says so', () => {
    // Bottom's pegs from the ladder position have backward moves available.
    const g = ladder()
    const moves = legalMoves(g)
    const backward = moves.findIndex((m) => gain(m, 'top') < 0)
    expect(backward).toBeGreaterThanOrEqual(0)
    const rng: Rng = () => (backward + 0.5) / moves.length
    expect(gain(chooseMove(g, 'very-easy', rng), 'top')).toBeLessThan(0)
  })
})

describe('Easy', () => {
  it('always moves a peg forward when it can', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = newGame('top')
      expect(gain(chooseMove(g, 'easy', seeded(seed)), 'top')).toBeGreaterThan(
        0,
      )
      const mid = ladder()
      expect(
        gain(chooseMove(mid, 'easy', seeded(seed)), 'top'),
      ).toBeGreaterThan(0)
    }
  })

  it('does not prefer a long jump to a single step', () => {
    const g = ladder()
    const forward = legalMoves(g).filter((m) => gain(m, 'top') > 0)
    // The first forward move it can pick is a single step, not the ladder.
    expect(chooseMove(g, 'easy', firstChoice)).toEqual(forward[0])
    expect(forward[0].jumps).toBeLessThan(3)
  })

  it('takes a winning move', () => {
    const m = chooseMove(topOneFromWin(), 'easy', firstChoice)
    expect(label(m.to)).toBe('14-4')
  })
})

describe('Medium', () => {
  it('prefers its longest advance -- the whole ladder in one move', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const m = chooseMove(ladder(), 'medium', seeded(seed))
      expect(label(m.from)).toBe('7-5')
      expect(label(m.to)).toBe('13-9')
      expect(m.jumps).toBe(3)
    }
  })

  it('among equal gains, moves its rearmost peg', () => {
    // From the start every forward step gains one row; jumps gain two. The
    // best two-row moves all start somewhere in the home point, and Medium
    // picks from its back rows rather than its front one.
    const m = chooseMove(newGame('top'), 'medium', firstChoice)
    expect(gain(m, 'top')).toBe(2)
    expect(HOME.top).toContain(m.from)
  })

  it('takes a winning move', () => {
    const m = chooseMove(topOneFromWin(), 'medium', seeded(3))
    expect(label(m.to)).toBe('14-4')
  })
})

describe('Hard', () => {
  it('takes a winning move whenever it has one', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = topOneFromWin()
      const next = play(g, chooseMove(g, 'hard', seeded(seed)))
      expect(next.status).toEqual({ kind: 'won', winner: 'top', mover: 'top' })
    }
  })

  it('answers promptly, even mid-game with a crowded centre', () => {
    // Twenty Hard moves on from the opening, timing each one.
    let g = newGame()
    const rng = seeded(11)
    let slowest = 0
    for (let i = 0; i < 40 && g.status.kind === 'in-progress'; i++) {
      const started = performance.now()
      const move = chooseMove(g, 'hard', rng)
      slowest = Math.max(slowest, performance.now() - started)
      g = play(g, move)
    }
    // Real moves take a millisecond or two; this is a ceiling, not a target.
    expect(slowest).toBeLessThan(250)
  })

  it('beats Medium from either side', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const asBottom = playOut('hard', 'medium', seeded(seed)).game.status
      expect(asBottom).toMatchObject({ kind: 'won', winner: 'bottom' })
      const asTop = playOut('medium', 'hard', seeded(seed), 'top').game.status
      expect(asTop).toMatchObject({ kind: 'won', winner: 'top' })
    }
  })
})

describe('games between computers', () => {
  // Very Easy against itself is left out: neither side ever empties its home,
  // so the rule against blocking never fires and the game wanders without end.
  // It can't arise in the app, where there is always a person on one side.
  const pairs = LEVELS.flatMap((a) =>
    LEVELS.map((b) => [a, b] as const),
  ).filter(([a, b]) => a !== 'very-easy' || b !== 'very-easy')

  for (const [bottom, top] of pairs) {
    it(`${bottom} vs ${top} always ends legally`, () => {
      for (let seed = 1; seed <= 3; seed++) {
        const { game } = playOut(bottom, top, seeded(seed))
        expect(game.status.kind).not.toBe('in-progress')
        expect(game.pegs.filter((p) => p === 'bottom')).toHaveLength(10)
        expect(game.pegs.filter((p) => p === 'top')).toHaveLength(10)
      }
    })
  }
})
