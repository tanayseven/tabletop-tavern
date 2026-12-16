import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import {
  boxName,
  draw,
  emptyGame,
  gameOf,
  geometryOf,
  horizontal,
  lineByName,
  openLines,
  scores,
  sidesDrawn,
  status,
  vertical,
  type BoardSize,
  type Game,
  type Player,
} from './game'

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Draws lines by name, in order, each by whoever's turn it is. */
function playNames(game: Game, names: readonly string[]): Game {
  return names.reduce((g, name) => {
    const line = lineByName(g.size, name)
    if (line === undefined) throw new Error(`no line ${name}`)
    return draw(g, line)
  }, game)
}

/** Every line in a random order — always a complete, legal game. */
function randomGame(size: BoardSize, seed: number): Game[] {
  const rng = seeded(seed)
  let game = emptyGame(size)
  const history = [game]
  while (status(game).kind === 'in-progress') {
    const open = openLines(game)
    game = draw(game, open[Math.floor(rng() * open.length)])
    history.push(game)
  }
  return history
}

describe('the board', () => {
  it.each([
    [3, 24],
    [4, 40],
    [5, 60],
  ] as const)('a %i×%i board has %i lines', (size, lines) => {
    expect(geometryOf(size).lines).toHaveLength(lines)
    expect(emptyGame(size).owners).toHaveLength(size * size)
  })

  it('gives every box exactly four sides', () => {
    for (const size of [3, 4, 5] as const) {
      for (const sides of geometryOf(size).boxLines) {
        expect(sides).toHaveLength(4)
      }
    }
  })

  it('names lines by their two dots and boxes by their top-left dot', () => {
    const g = geometryOf(4)
    expect(g.lines[horizontal(4, 0, 0)].name).toBe('A1–B1')
    expect(g.lines[vertical(4, 0, 0)].name).toBe('A1–A2')
    expect(g.lines[horizontal(4, 4, 3)].name).toBe('D5–E5')
    expect(g.lines[vertical(4, 3, 4)].name).toBe('E4–E5')
    expect(boxName(4, 5)).toBe('B2')
  })

  it('finds a line by name in either direction, dash or hyphen', () => {
    expect(lineByName(3, 'A1-B1')).toBe(horizontal(3, 0, 0))
    expect(lineByName(3, 'B1–A1')).toBe(horizontal(3, 0, 0))
    expect(lineByName(3, 'A1-C1')).toBeUndefined()
  })
})

describe('drawing lines and turn order', () => {
  it('starts with every line open, 0–0, and the toss winner to move', () => {
    const game = emptyGame(4, 'O')
    expect(openLines(game)).toHaveLength(40)
    expect(scores(game)).toEqual({ X: 0, O: 0 })
    expect(game.turn).toBe('O')
    expect(game.last).toBeNull()
    expect(status(game)).toEqual({ kind: 'in-progress' })
  })

  it('passes the turn after a line that completes no box', () => {
    const game = playNames(emptyGame(3, 'X'), ['A1-B1'])
    expect(game.turn).toBe('O')
    expect(game.last).toBe(horizontal(3, 0, 0))
    expect(game.lastClaimed).toBe(0)
  })

  it('returns the same game for a line already drawn, keeping the turn', () => {
    const game = playNames(emptyGame(3), ['A1-B1'])
    expect(draw(game, horizontal(3, 0, 0))).toBe(game)
  })

  it('returns the same game for a line that does not exist', () => {
    const game = emptyGame(3)
    expect(draw(game, -1)).toBe(game)
    expect(draw(game, 24)).toBe(game)
  })
})

describe('completing boxes', () => {
  it('claims a box on its fourth side and lets the same player draw again', () => {
    // X, O, X, then O draws the fourth side of A1.
    const game = playNames(emptyGame(3, 'X'), [
      'A1-B1',
      'A1-A2',
      'B1-B2',
      'A2-B2',
    ])
    expect(game.owners[0]).toBe('O')
    expect(scores(game)).toEqual({ X: 0, O: 1 })
    expect(game.turn).toBe('O')
    expect(game.lastClaimed).toBe(1)
  })

  it('draws a third side without claiming, and the next player may take it', () => {
    const third = playNames(emptyGame(3, 'X'), ['A1-B1', 'A1-A2', 'B1-B2'])
    expect(sidesDrawn(third, 0)).toBe(3)
    expect(third.owners[0]).toBeNull()
    expect(third.turn).toBe('O')
    expect(playNames(third, ['A2-B2']).owners[0]).toBe('O')
  })

  it('never makes taking compulsory: a player may draw elsewhere', () => {
    const third = playNames(emptyGame(3, 'X'), ['A1-B1', 'A1-A2', 'B1-B2'])
    const elsewhere = playNames(third, ['C3-D3'])
    expect(elsewhere.turn).toBe('X')
    expect(elsewhere.owners[0]).toBeNull()
    // ...and the box is still there for X.
    expect(playNames(elsewhere, ['A2-B2']).owners[0]).toBe('X')
  })

  it('claims both boxes with one line but earns only one extra line', () => {
    // A1 and B1 each have three sides; B1–B2 is the side they share.
    const before = gameOf({
      size: 3,
      drawn: [
        horizontal(3, 0, 0),
        horizontal(3, 1, 0),
        vertical(3, 0, 0),
        horizontal(3, 0, 1),
        horizontal(3, 1, 1),
        vertical(3, 0, 2),
      ],
      turn: 'X',
    })
    const both = draw(before, vertical(3, 0, 1))
    expect(both.owners[0]).toBe('X')
    expect(both.owners[1]).toBe('X')
    expect(scores(both).X).toBe(2)
    expect(both.lastClaimed).toBe(2)
    expect(both.turn).toBe('X')

    // The one extra line completes nothing, so the turn passes.
    const after = draw(both, horizontal(3, 3, 2))
    expect(after.turn).toBe('O')
  })

  it('keeps the turn box after box while taking a chain', () => {
    // The top row is a three-box chain, opened at its left end.
    const top = [0, 1, 2].flatMap((c) => [
      horizontal(3, 0, c),
      horizontal(3, 1, c),
    ])
    let game = gameOf({
      size: 3,
      drawn: [...top, vertical(3, 0, 0)],
      turn: 'O',
    })
    for (const c of [1, 2, 3]) {
      game = draw(game, vertical(3, 0, c))
      expect(game.turn).toBe('O')
    }
    expect(game.owners.slice(0, 3)).toEqual(['O', 'O', 'O'])
  })
})

describe('end of the game and scoring', () => {
  it('ends when the last line is drawn, and that line completes a box', () => {
    for (const size of [3, 4, 5] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        const history = randomGame(size, seed)
        const last = history[history.length - 1]
        expect(openLines(last)).toHaveLength(0)
        expect(last.lastClaimed).toBeGreaterThan(0)
        expect(last.owners.every((o) => o !== null)).toBe(true)
        // Every earlier position was still in progress.
        for (const g of history.slice(0, -1)) {
          expect(status(g).kind).toBe('in-progress')
        }
      }
    }
  })

  it('names the player with more boxes as the winner', () => {
    const history = randomGame(3, 7)
    const last = history[history.length - 1]
    const { X, O } = scores(last)
    const result = status(last)
    expect(result).toEqual({ kind: 'won', winner: X > O ? 'X' : 'O' })
  })

  it('calls an 8–8 split on the 4×4 board a draw', () => {
    const all = geometryOf(4).lines.map((_, i) => i)
    const owners: Record<number, Player> = {}
    for (let b = 0; b < 16; b++) owners[b] = b < 8 ? 'X' : 'O'
    const game = gameOf({ size: 4, drawn: all, owners })
    expect(scores(game)).toEqual({ X: 8, O: 8 })
    expect(status(game)).toEqual({ kind: 'draw' })
  })

  it('never ends a 3×3 or 5×5 game in a draw', () => {
    for (const size of [3, 5] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const history = randomGame(size, seed)
        expect(status(history[history.length - 1]).kind).toBe('won')
      }
    }
  })

  it('ignores lines once the game is over', () => {
    const history = randomGame(3, 3)
    const last = history[history.length - 1]
    for (let line = 0; line < 24; line++) expect(draw(last, line)).toBe(last)
  })
})

describe('gameOf', () => {
  it('refuses a completed box with no owner', () => {
    const box = [
      horizontal(3, 0, 0),
      horizontal(3, 1, 0),
      vertical(3, 0, 0),
      vertical(3, 0, 1),
    ]
    expect(() => gameOf({ size: 3, drawn: box })).toThrow(/A1/)
    expect(gameOf({ size: 3, drawn: box, owners: { 0: 'O' } }).owners[0]).toBe(
      'O',
    )
  })

  it('refuses an owner for a box that is not complete', () => {
    expect(() => gameOf({ size: 3, drawn: [], owners: { 4: 'X' } })).toThrow(
      /B2/,
    )
  })
})
