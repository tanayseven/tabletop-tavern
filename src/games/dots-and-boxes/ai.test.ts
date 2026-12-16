import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseLine, freeBoxes, giveaway, safeLines } from './ai'
import {
  draw,
  emptyGame,
  gameOf,
  horizontal,
  openLines,
  scores,
  sidesDrawn,
  status,
  vertical,
  type BoardSize,
  type Game,
  type Player,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/** Hard searches, so anything that plays many whole games needs room. */
const PLAYOUT_TIMEOUT_MS = 60_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Plays `game` to the end, each mark at its own level. */
function playOut(
  game: Game,
  levels: Record<Player, Difficulty>,
  rng: Rng,
): Game {
  let g = game
  while (status(g).kind === 'in-progress') {
    const line = chooseLine(g, levels[g.turn], rng)
    const next = draw(g, line)
    if (next === g) throw new Error(`illegal line ${line}`)
    g = next
  }
  return g
}

/** Lets the computer draw until the turn passes or the game ends. */
function wholeTurn(game: Game, level: Difficulty, rng: Rng = firstChoice) {
  const mark = game.turn
  const lines: number[] = []
  let g = game
  while (g.turn === mark && status(g).kind === 'in-progress') {
    const line = chooseLine(g, level, rng)
    lines.push(line)
    g = draw(g, line)
  }
  return { game: g, lines }
}

/** Every horizontal line on the board: each row becomes a chain. */
function allHorizontals(size: BoardSize): number[] {
  const lines: number[] = []
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c < size; c++) lines.push(horizontal(size, r, c))
  }
  return lines
}

/**
 * Four 4-box chains, one per row, with X having just opened the top one at
 * its left end. O to move.
 */
function openedChain(): Game {
  return gameOf({
    size: 4,
    drawn: [...allHorizontals(4), vertical(4, 0, 0)],
    turn: 'O',
  })
}

/**
 * A 3×3 position with no safe line left: the top-left box alone is a 1-box
 * chain (open on its top and left edges), and the other eight boxes snake
 * round as one 8-box chain. Opening the single box gives away one; anything
 * else gives away the snake.
 */
function oneAndEight(): Game {
  const h = (r: number, c: number) => horizontal(3, r, c)
  const v = (r: number, c: number) => vertical(3, r, c)
  return gameOf({
    size: 3,
    drawn: [
      v(0, 1),
      h(1, 0),
      h(1, 1),
      h(0, 2),
      v(0, 3),
      v(1, 3),
      h(2, 2),
      h(2, 1),
      v(1, 0),
      v(2, 0),
      h(3, 0),
      h(3, 1),
      h(3, 2),
    ],
    turn: 'X',
  })
}

/** An early position: a few lines, no box with more than two sides. */
function earlyGame(size: BoardSize, seed: number): Game {
  const rng = seeded(seed)
  let g = emptyGame(size)
  for (let i = 0; i < size * 2; i++) {
    const safe = safeLines(g)
    if (safe.length === 0) break
    g = draw(g, safe[Math.floor(rng() * safe.length)])
  }
  return g
}

/** A position with exactly one free box (A1) and plenty of safe lines. */
function oneFreeBox(): Game {
  return gameOf({
    size: 4,
    drawn: [horizontal(4, 0, 0), vertical(4, 0, 0), horizontal(4, 1, 0)],
    turn: 'O',
  })
}

describe('every difficulty draws a legal line', () => {
  for (const level of LEVELS) {
    it(`${level} picks an open line in varied positions`, () => {
      const positions = [
        emptyGame(3),
        oneFreeBox(),
        openedChain(),
        oneAndEight(),
        earlyGame(5, 3),
      ]
      for (const g of positions) {
        for (let seed = 1; seed <= 10; seed++) {
          const line = chooseLine(g, level, seeded(seed))
          expect(openLines(g)).toContain(line)
        }
      }
    })
  }
})

describe('games between difficulties always end legally', () => {
  for (const size of [3, 4, 5] as const) {
    it(
      `every pairing finishes a ${size}×${size} game`,
      () => {
        for (const x of LEVELS) {
          for (const o of LEVELS) {
            const end = playOut(emptyGame(size), { X: x, O: o }, seeded(size))
            expect(openLines(end)).toHaveLength(0)
            const { X, O } = scores(end)
            expect(X + O).toBe(size * size)
          }
        }
      },
      PLAYOUT_TIMEOUT_MS,
    )
  }

  it(
    'stronger levels beat weaker ones more often than not',
    () => {
      let wins = 0
      const games = 20
      for (let seed = 1; seed <= games; seed++) {
        const start: Player = seed % 2 ? 'X' : 'O'
        const end = playOut(
          emptyGame(4, start),
          { X: 'hard', O: 'easy' },
          seeded(seed),
        )
        const result = status(end)
        if (result.kind === 'won' && result.winner === 'X') wins += 1
      }
      expect(wins).toBeGreaterThan(games * 0.75)
    },
    PLAYOUT_TIMEOUT_MS,
  )

  // Each step up the ladder, not just the ends: Hard's chain play is what
  // separates it from Medium, and Medium's safe lines from Easy.
  for (const [strong, weak] of [
    ['hard', 'medium'],
    ['medium', 'easy'],
    ['easy', 'very-easy'],
  ] as const) {
    it(
      `${strong} beats ${weak} in most games`,
      () => {
        let wins = 0
        const games = 20
        for (let seed = 1; seed <= games; seed++) {
          const start: Player = seed % 2 ? 'X' : 'O'
          const end = playOut(
            emptyGame(4, start),
            { X: strong, O: weak },
            seeded(seed * 31 + 7),
          )
          const result = status(end)
          if (result.kind === 'won' && result.winner === 'X') wins += 1
        }
        expect(wins).toBeGreaterThanOrEqual(games * 0.65)
      },
      PLAYOUT_TIMEOUT_MS,
    )
  }
})

describe('Very Easy', () => {
  it('draws any open line and often ignores a free box', () => {
    const g = oneFreeBox()
    let ignored = 0
    for (let seed = 1; seed <= 30; seed++) {
      const line = chooseLine(g, 'very-easy', seeded(seed))
      if (line !== vertical(4, 0, 1)) ignored += 1
    }
    expect(ignored).toBeGreaterThan(15)
  })
})

describe('Easy', () => {
  it('always takes a free box', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(chooseLine(oneFreeBox(), 'easy', seeded(seed))).toBe(
        vertical(4, 0, 1),
      )
    }
  })

  it('takes the box, then draws again by itself', () => {
    const { game, lines } = wholeTurn(oneFreeBox(), 'easy')
    expect(lines[0]).toBe(vertical(4, 0, 1))
    expect(lines.length).toBeGreaterThanOrEqual(2)
    expect(game.owners[0]).toBe('O')
  })
})

describe('Medium', () => {
  it('never draws a third side while a safe line remains', () => {
    for (const size of [3, 4, 5] as const) {
      for (let seed = 1; seed <= 15; seed++) {
        const g = earlyGame(size, seed)
        if (safeLines(g).length === 0) continue
        const line = chooseLine(g, 'medium', seeded(seed))
        expect(safeLines(g)).toContain(line)
      }
    }
  })

  it('gives away the fewest boxes when every line gives something', () => {
    const g = oneAndEight()
    expect(safeLines(g)).toEqual([])
    expect(freeBoxes(g)).toEqual([])
    for (let seed = 1; seed <= 10; seed++) {
      const line = chooseLine(g, 'medium', seeded(seed))
      expect([horizontal(3, 0, 0), vertical(3, 0, 0)]).toContain(line)
      expect(giveaway(g, line)).toBe(1)
    }
  })

  it('takes the whole of an opened chain, then has to open the next', () => {
    const { game, lines } = wholeTurn(openedChain(), 'medium')
    expect(game.owners.slice(0, 4)).toEqual(['O', 'O', 'O', 'O'])
    // Its last line opened another row, handing the turn to X.
    expect(game.turn).toBe('X')
    expect(lines).toHaveLength(5)
    expect(freeBoxes(game).length).toBeGreaterThan(0)
  })
})

describe('Hard', () => {
  it('takes all but the last two boxes of a long chain to keep control', () => {
    const { game, lines } = wholeTurn(openedChain(), 'hard')
    // Takes A1 and B1, then draws the far end, leaving C1 and D1 to X.
    expect(game.owners.slice(0, 4)).toEqual(['O', 'O', null, null])
    expect(lines[lines.length - 1]).toBe(vertical(4, 0, 4))
    expect(game.turn).toBe('X')
    expect(sidesDrawn(game, 2)).toBe(3)
    expect(sidesDrawn(game, 3)).toBe(3)
  })

  it('takes a short chain whole when declining it would not pay', () => {
    // Three 3-box chains: keeping control is worth nothing here.
    const g = gameOf({
      size: 3,
      drawn: [...allHorizontals(3), vertical(3, 0, 0)],
      turn: 'O',
    })
    const { game } = wholeTurn(g, 'hard')
    expect(game.owners.slice(0, 3)).toEqual(['O', 'O', 'O'])
  })

  it('opens the smallest chain when it must open one', () => {
    const line = chooseLine(oneAndEight(), 'hard', firstChoice)
    expect([horizontal(3, 0, 0), vertical(3, 0, 0)]).toContain(line)
  })

  it('never draws a third side while a safe line remains', () => {
    for (const size of [3, 4, 5] as const) {
      for (let seed = 1; seed <= 15; seed++) {
        const g = earlyGame(size, seed)
        if (safeLines(g).length === 0) continue
        const line = chooseLine(g, 'hard', seeded(seed))
        expect(safeLines(g)).toContain(line)
      }
    }
  })

  it('never draws a third side while safe lines remain, late in a game', () => {
    // Medium plays both sides until few safe lines are left, which is where
    // Hard's look-ahead takes over.
    for (let seed = 1; seed <= 10; seed++) {
      let g = emptyGame(4)
      const rng = seeded(seed)
      while (safeLines(g).length > 6 || freeBoxes(g).length > 0) {
        g = draw(g, chooseLine(g, 'medium', rng))
      }
      if (safeLines(g).length === 0) continue
      expect(safeLines(g)).toContain(chooseLine(g, 'hard', rng))
    }
  })

  it(
    'answers promptly even on the 5×5 board',
    () => {
      let slowest = 0
      for (let seed = 1; seed <= 3; seed++) {
        let g = emptyGame(5)
        const rng = seeded(seed)
        while (status(g).kind === 'in-progress') {
          const started = performance.now()
          const line = chooseLine(g, 'hard', rng)
          slowest = Math.max(slowest, performance.now() - started)
          g = draw(g, line)
        }
      }
      // The doc promises about a second; the budget keeps it well inside.
      expect(slowest).toBeLessThan(1000)
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    'is beatable: a player who wins the chain count can beat it',
    () => {
      // Hard handed a position where it must open one of four long chains
      // loses, however it plays from there on.
      const g = gameOf({ size: 4, drawn: allHorizontals(4), turn: 'O' })
      const end = playOut(g, { X: 'hard', O: 'hard' }, firstChoice)
      expect(status(end)).toEqual({ kind: 'won', winner: 'X' })
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
