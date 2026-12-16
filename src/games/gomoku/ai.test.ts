import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { candidates, chooseMove, DIFFICULTIES, scorePoint } from './ai'
import {
  CENTRE,
  columnOf,
  emptyGame,
  fromMoves,
  parsePoint,
  play,
  pointName,
  rowOf,
  type Game,
  wouldWin,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** The move as a point name, so expectations read like the doc. */
function answer(game: Game, level: Difficulty, rng: Rng = () => 0): string {
  return pointName(chooseMove(game, game.turn, level, rng))
}

function touches(game: Game, index: number): boolean {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = rowOf(index) + dr
      const c = columnOf(index) + dc
      if (r < 0 || r > 14 || c < 0 || c > 14) continue
      if ((dr || dc) && game.cells[r * 15 + c] !== null) return true
    }
  }
  return false
}

describe('difficulty list', () => {
  it('offers the four shared levels in order', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('never promises Hard is unbeatable', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).not.toMatch(/perfect|unbeatable|draw/i)
  })
})

describe('candidates', () => {
  it('is just the centre on an empty board', () => {
    expect(candidates(emptyGame().cells, 1)).toEqual([CENTRE])
    expect(candidates(emptyGame().cells, 2)).toEqual([CENTRE])
  })

  it('is the eight neighbours of a lone stone at reach 1', () => {
    expect(candidates(fromMoves('H8').cells, 1)).toHaveLength(8)
    expect(candidates(fromMoves('H8').cells, 2)).toHaveLength(24)
  })

  it('stops at the edges', () => {
    expect(candidates(fromMoves('A1').cells, 1).map(pointName).sort()).toEqual(
      ['A2', 'B1', 'B2'].sort(),
    )
  })
})

describe('every level, playing Black, opens on the centre', () => {
  for (const level of LEVELS) {
    it(level, () => {
      for (let seed = 1; seed <= 10; seed++) {
        expect(answer(emptyGame(), level, seeded(seed))).toBe('H8')
      }
    })
  }
})

describe('very easy', () => {
  it('places its stone next to an existing stone', () => {
    const game = fromMoves('A1')
    for (let seed = 1; seed <= 20; seed++) {
      expect(['A2', 'B1', 'B2']).toContain(
        answer(game, 'very-easy', seeded(seed)),
      )
    }
  })

  it('does not look for its own five', () => {
    // White has four in a column at H11-H8 with both ends free; Very Easy
    // ignores that. Across a few seeds it plays somewhere else at least once.
    const game = fromMoves('A1 H11 A3 H10 A5 H9 C1 H8 C3')
    const moves = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      moves.add(answer(game, 'very-easy', seeded(seed)))
    }
    expect([...moves].some((m) => m !== 'H7' && m !== 'H12')).toBe(true)
  })
})

describe('easy', () => {
  it('completes its own five when it can', () => {
    // The doc's case: White (the computer) holds H5-H8 with H9 blocked, and
    // the player has just played N14 elsewhere. H4 is the only five.
    const game = fromMoves('B2 H5 D2 H6 F2 H7 H9 H8 N14')
    expect(game.turn).toBe('white')
    for (let seed = 1; seed <= 10; seed++) {
      expect(answer(game, 'easy', seeded(seed))).toBe('H4')
    }
  })

  it("blocks the player's five", () => {
    const game = fromMoves('G8 F8 H8 C3 I8 E3 J8')
    expect(game.turn).toBe('white')
    for (let seed = 1; seed <= 10; seed++) {
      expect(answer(game, 'easy', seeded(seed))).toBe('K8')
    }
  })

  it('otherwise plays next to an existing stone', () => {
    const game = fromMoves('H8')
    for (let seed = 1; seed <= 10; seed++) {
      const move = chooseMove(game, 'white', 'easy', seeded(seed))
      expect(touches(game, move)).toBe(true)
    }
  })
})

describe('medium', () => {
  it('blocks an open three at one of its ends', () => {
    const game = fromMoves('G8 B3 H8 N13 I8')
    for (let seed = 1; seed <= 20; seed++) {
      expect(['F8', 'J8']).toContain(answer(game, 'medium', seeded(seed)))
    }
  })

  it('scores a point that extends its own line above one that does not', () => {
    const game = fromMoves('A1 G8 C1 H8 E1')
    const extend = scorePoint(game.cells, parsePoint('I8'), 'white')
    const away = scorePoint(game.cells, parsePoint('H12'), 'white')
    expect(extend.attack).toBeGreaterThan(away.attack)
  })
})

describe('hard', () => {
  it("takes its own five rather than blocking the player's four", () => {
    const game = fromMoves('F8 F10 G8 G10 H8 H10 I8 I10 M3')
    expect(game.turn).toBe('white')
    for (let seed = 1; seed <= 5; seed++) {
      expect(['E10', 'J10']).toContain(answer(game, 'hard', seeded(seed)))
    }
  })

  it('turns its open three into an open four', () => {
    const game = fromMoves('A15 G7 C15 H7 O1 I7 O3')
    expect(game.turn).toBe('white')
    for (let seed = 1; seed <= 5; seed++) {
      expect(['F7', 'J7']).toContain(answer(game, 'hard', seeded(seed)))
    }
  })

  it('blocks an open three directly next to it', () => {
    const game = fromMoves('G8 B3 H8 N13 I8')
    for (let seed = 1; seed <= 5; seed++) {
      expect(['F8', 'J8']).toContain(answer(game, 'hard', seeded(seed)))
    }
  })

  it('can be beaten by two threats at once', () => {
    // Black holds E8 F8 G8 across and H5 H6 H7 down, and H8 joins both:
    // two open fours at once, four winning points, one stone to block with.
    const forked = fromMoves('E8 A1 F8 A3 G8 A5 H5 A7 H6 A9 H7 C1 H8')
    expect(forked.status.kind).toBe('in-progress')
    // Whatever Hard blocks, Black completes a five on its next move.
    const reply = chooseMove(forked, 'white', 'hard', seeded(1))
    const after = play(forked, reply)
    const fives = ['D8', 'I8', 'H4', 'H9']
      .map(parsePoint)
      .filter((p) => after.cells[p] === null)
      .map((p) => play(after, p))
      .filter((g) => g.status.kind === 'won')
    expect(fives.length).toBeGreaterThan(0)
  })
})

/**
 * A crowded board still in progress: random stones, each placed only where it
 * makes no five, so the game can't end on the way. (Random play straight to
 * 150 stones never gets there -- someone makes five within a few dozen.)
 */
function crowded(stones: number, seed: number): Game {
  const rng = seeded(seed)
  let game = emptyGame()
  while (game.placed < stones) {
    const open = game.cells
      .map((cell, i) => (cell === null ? i : -1))
      .filter((i) => i >= 0 && !wouldWin(game.cells, i, game.turn))
    game = play(game, open[Math.floor(rng() * open.length)])
  }
  return game
}

describe('bounded work', () => {
  it('answers quickly at every level on a crowded board', () => {
    const game = crowded(150, 7)
    expect(game.status.kind).toBe('in-progress')
    expect(game.placed).toBe(150)
    for (const level of LEVELS) {
      const start = performance.now()
      const move = chooseMove(game, game.turn, level, seeded(1))
      expect(game.cells[move]).toBeNull()
      // Generous: CI machines are slow, and the doc's bar is a second.
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })
})

describe('never misses a five', () => {
  // Random crowded positions: every level above Very Easy must take its own
  // five when one is there, and otherwise block the opponent's.
  for (const level of ['easy', 'medium', 'hard'] as const) {
    it(`${level} takes a five, and otherwise blocks one`, () => {
      let checked = 0
      for (let seed = 1; seed <= 40; seed++) {
        const game = crowded(60 + seed, seed)
        const me = game.turn
        const them = me === 'black' ? 'white' : 'black'
        const empty = game.cells
          .map((cell, i) => (cell === null ? i : -1))
          .filter((i) => i >= 0)
        const wins = empty.filter((i) => wouldWin(game.cells, i, me))
        const losses = empty.filter((i) => wouldWin(game.cells, i, them))
        if (wins.length === 0 && losses.length === 0) continue
        const move = chooseMove(game, me, level, seeded(seed))
        if (wins.length > 0) expect(wins).toContain(move)
        else expect(losses).toContain(move)
        checked++
      }
      expect(checked).toBeGreaterThan(5)
    })
  }
})

describe('play-outs between difficulties always end legally', () => {
  for (const black of LEVELS) {
    for (const white of LEVELS) {
      it(`${black} vs ${white}`, () => {
        for (let seed = 1; seed <= 2; seed++) {
          const rng = seeded(seed * 31 + LEVELS.indexOf(black))
          let game = emptyGame()
          while (game.status.kind === 'in-progress') {
            const level = game.turn === 'black' ? black : white
            const move = chooseMove(game, game.turn, level, rng)
            expect(game.cells[move]).toBeNull()
            const next = play(game, move)
            expect(next).not.toBe(game)
            game = next
          }
          expect(['won', 'draw']).toContain(game.status.kind)
        }
      }, 30_000)
    }
  }
})
