import { describe, expect, it } from 'vitest'
import {
  counts,
  flipsFor,
  gameOf,
  legalMoves,
  newGame,
  perft,
  play,
  squareAt,
  squareName,
  status,
  type Cell,
  type Game,
  type Side,
} from './game'

/**
 * A board from eight rows of text, top row ("1") first: D for Dark, L for
 * Light, anything else empty. Spaces are ignored, so rows can be aligned.
 */
function boardOf(rows: readonly string[]): Cell[] {
  const cells = rows.join('').replace(/ /g, '')
  if (cells.length !== 64)
    throw new Error(`Expected 64 squares, got ${cells.length}`)
  return [...cells].map((c) =>
    c === 'D' ? 'dark' : c === 'L' ? 'light' : null,
  )
}

function at(game: Game, name: string): Cell {
  return game.board[squareAt(name)]
}

function names(squares: readonly number[]): string[] {
  return squares.map(squareName).sort()
}

/** Plays a space-separated list of squares in order, failing on a bad one. */
function playAll(game: Game, moves: string): Game {
  for (const name of moves.split(' ')) {
    const next = play(game, squareAt(name))
    if (next === game) throw new Error(`Illegal move ${name}`)
    game = next
  }
  return game
}

describe('square names', () => {
  it('letters columns from the left and numbers rows from the top', () => {
    expect(squareName(0)).toBe('a1')
    expect(squareName(7)).toBe('h1')
    expect(squareName(56)).toBe('a8')
    expect(squareName(63)).toBe('h8')
    expect(squareAt('d4')).toBe(27)
  })

  it('rejects anything that is not a square', () => {
    expect(() => squareAt('i1')).toThrow()
    expect(() => squareAt('a9')).toThrow()
    expect(() => squareAt('a10')).toThrow()
  })
})

describe('starting position and turn order', () => {
  it('starts with Light on d4 and e5 and Dark on d5 and e4', () => {
    const game = newGame()
    expect(at(game, 'd4')).toBe('light')
    expect(at(game, 'e5')).toBe('light')
    expect(at(game, 'd5')).toBe('dark')
    expect(at(game, 'e4')).toBe('dark')
    expect(counts(game.board)).toEqual({ dark: 2, light: 2, empty: 60 })
  })

  it('has Dark move first', () => {
    expect(newGame().turn).toBe('dark')
    expect(newGame().lastMove).toBeNull()
    expect(newGame().passed).toBeNull()
  })

  it("gives Dark's first move exactly d3, c4, f5 and e6", () => {
    expect(names(legalMoves(newGame()))).toEqual(['c4', 'd3', 'e6', 'f5'])
  })

  it('alternates turns while both sides can move', () => {
    let game = newGame()
    const sides: Side[] = []
    for (const name of ['d3', 'c3', 'b3', 'b2']) {
      sides.push(game.turn)
      game = play(game, squareAt(name))
    }
    expect(sides).toEqual(['dark', 'light', 'dark', 'light'])
    expect(game.turn).toBe('dark')
  })

  it('matches the published move-sequence counts from the start', () => {
    const game = newGame()
    expect([1, 2, 3, 4, 5, 6].map((d) => perft(game, d))).toEqual([
      4, 12, 56, 244, 1396, 8200,
    ])
  })

  it('matches the published count seven plies deep', () => {
    expect(perft(newGame(), 7)).toBe(55092)
  }, 30_000)
})

describe('placing and flipping', () => {
  it('flips the line between the new disc and one of the mover', () => {
    const game = play(newGame(), squareAt('d3'))
    expect(at(game, 'd3')).toBe('dark')
    expect(at(game, 'd4')).toBe('dark')
    expect(at(game, 'e5')).toBe('light') // not in line with d3
    expect(game.lastMove).toBe(squareAt('d3'))
    expect(game.turn).toBe('light')
  })

  it('flips a long line, not just the neighbouring disc', () => {
    const board = boardOf([
      'DLLLL...',
      '........',
      '........',
      '...DL...',
      '...LD...',
      '........',
      '........',
      '........',
    ])
    const game = play(gameOf(board, 'dark'), squareAt('f1'))
    for (const name of ['b1', 'c1', 'd1', 'e1']) {
      expect(at(game, name)).toBe('dark')
    }
  })

  it('flips every bracketed line in every direction at once', () => {
    // d4 is surrounded by Light, each line closed by Dark: eight lines.
    const board = boardOf([
      '.D.D.D..',
      '..LLL...',
      '.DL.LD..',
      '..LLL...',
      '.D.D.D..',
      '........',
      '........',
      '........',
    ])
    const square = squareAt('d3')
    expect(flipsFor(board, square, 'dark')).toHaveLength(8)
    const game = play(gameOf(board, 'dark'), square)
    expect(counts(game.board)).toEqual({ dark: 17, light: 0, empty: 47 })
  })

  it('does not flip a line that runs into an empty square or the edge', () => {
    const board = boardOf([
      'LL......', // from c1, west runs off the edge without meeting Dark
      '........',
      '..LL.D..', // from b3, east meets an empty e3 before Dark's f3
      '...DL...',
      '...LD...',
      '........',
      '........',
      '........',
    ])
    expect(flipsFor(board, squareAt('c1'), 'dark')).toEqual([])
    expect(flipsFor(board, squareAt('b3'), 'dark')).toEqual([])
  })

  it('does not flip a line with a gap in it', () => {
    const board = boardOf([
      'D.L.....',
      '........',
      '........',
      '...DL...',
      '...LD...',
      '........',
      '........',
      '........',
    ])
    expect(flipsFor(board, squareAt('d1'), 'dark')).toEqual([])
  })

  it('never lets a flipped disc set off further flips', () => {
    // Dark on a1 flips b1. b1 then brackets b2 against b3, but b2 stays Light.
    const board = boardOf([
      '.LD.....',
      '.L......',
      '.D......',
      '...DL...',
      '...LD...',
      '........',
      '........',
      '........',
    ])
    const game = play(gameOf(board, 'dark'), squareAt('a1'))
    expect(at(game, 'b1')).toBe('dark')
    expect(at(game, 'b2')).toBe('light')
  })

  it('refuses a square that flips nothing, even next to other discs', () => {
    const game = newGame()
    // c3 touches d4 diagonally, but nothing of Dark's lies beyond it.
    expect(flipsFor(game.board, squareAt('c3'), 'dark')).toEqual([])
    expect(play(game, squareAt('c3'))).toBe(game)
  })

  it('refuses an occupied square without using the turn', () => {
    const game = newGame()
    expect(play(game, squareAt('d4'))).toBe(game)
    expect(play(game, squareAt('e4'))).toBe(game)
  })

  it('updates the disc counts after every move', () => {
    let game = play(newGame(), squareAt('d3'))
    expect(counts(game.board)).toEqual({ dark: 4, light: 1, empty: 59 })
    game = play(game, squareAt('c3'))
    expect(counts(game.board)).toEqual({ dark: 3, light: 3, empty: 58 })
  })

  it('leaves the original game untouched', () => {
    const game = newGame()
    const before = [...game.board]
    play(game, squareAt('d3'))
    expect(game.board).toEqual(before)
  })
})

describe('passing', () => {
  it('passes automatically and gives the mover another turn', () => {
    // The shortest way into a pass from the start: after a1 and c1, Dark has
    // no legal square, so Light moves again.
    const game = playAll(newGame(), 'd3 c3 b3 b2 f5 a3 a1')
    expect(game.turn).toBe('light')
    const after = play(game, squareAt('c1'))
    expect(after.passed).toBe('dark')
    expect(after.turn).toBe('light')
    expect(status(after).kind).toBe('in-progress')
  })

  it('clears the pass once the next disc is placed', () => {
    const passed = playAll(newGame(), 'd3 c3 b3 b2 f5 a3 a1 c1')
    expect(passed.passed).toBe('dark')
    const next = play(passed, legalMoves(passed)[0])
    expect(next.passed).not.toBe('dark')
  })

  it('never passes a side that has a legal move', () => {
    let game = newGame()
    for (let i = 0; i < 20; i++) {
      game = play(game, legalMoves(game)[0])
      if (game.passed) {
        // The skipped side really had nothing.
        expect(
          legalMoves({ ...game, turn: game.passed, passed: null }),
        ).toEqual([])
      }
    }
  })

  it('lets a side pass several times in a row', () => {
    // Light has no move at all; Dark has a1, h1 and h8, each flipping one.
    const board = boardOf([
      '.LDDDDL.',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDL.',
    ])
    let game = gameOf(board, 'dark')
    game = play(game, squareAt('a1'))
    expect(game.passed).toBe('light')
    expect(game.turn).toBe('dark')
    game = play(game, squareAt('h1'))
    expect(game.passed).toBe('light')
    expect(game.turn).toBe('dark')
    game = play(game, squareAt('h8'))
    expect(game.passed).toBeNull()
    expect(status(game)).toMatchObject({ kind: 'over', reason: 'full' })
  })

  it('makes a side with no move pass when a game is built for it', () => {
    const board = boardOf([
      '.LDDDDL.',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDL.',
    ])
    const game = gameOf(board, 'light')
    expect(game.turn).toBe('dark')
    expect(game.passed).toBe('light')
  })
})

describe('game end and scoring', () => {
  it('ends when the last square is filled, won on the count', () => {
    const board = boardOf([
      '.LDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'LLLLLLLL',
      'LLLLLLLL',
      'LLLLLLLL',
    ])
    const game = play(gameOf(board, 'dark'), squareAt('a1'))
    expect(counts(game.board).empty).toBe(0)
    expect(status(game)).toEqual({
      kind: 'over',
      reason: 'full',
      winner: 'dark',
    })
  })

  it('ends at once when one side has no discs left', () => {
    const game = playAll(newGame(), 'd3 c3 b3 d2 e1 d6 d7 e3 f4')
    expect(counts(game.board).light).toBe(0)
    expect(status(game)).toEqual({
      kind: 'over',
      reason: 'wiped-out',
      winner: 'dark',
    })
    expect(legalMoves(game)).toEqual([])
  })

  it('ends when neither side can move, with empty squares counting for nobody', () => {
    // Two empty corners, every line from them all Dark: nobody can play.
    const board = boardOf([
      '.DDDDDDD',
      'DDLDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDD.',
    ])
    const game = gameOf(board, 'dark')
    expect(counts(game.board)).toEqual({ dark: 61, light: 1, empty: 2 })
    expect(status(game)).toEqual({
      kind: 'over',
      reason: 'blocked',
      winner: 'dark',
    })
  })

  it('names Light the winner when Light has more', () => {
    const board = boardOf([
      'LLLLLLLL',
      'LLLLLLLL',
      'LLLLLLLL',
      'LLLLLLLL',
      'LDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
    ])
    expect(status(gameOf(board))).toEqual({
      kind: 'over',
      reason: 'full',
      winner: 'light',
    })
  })

  it('calls equal counts a draw', () => {
    const board = boardOf([
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'DDDDDDDD',
      'LLLLLLLL',
      'LLLLLLLL',
      'LLLLLLLL',
      'LLLLLLLL',
    ])
    expect(status(gameOf(board))).toMatchObject({ kind: 'over', winner: null })
  })

  it('accepts no move once the game has ended', () => {
    const over = playAll(newGame(), 'd3 c3 b3 d2 e1 d6 d7 e3 f4')
    for (let square = 0; square < 64; square++) {
      expect(play(over, square)).toBe(over)
    }
  })

  it('is in progress at the start', () => {
    expect(status(newGame())).toEqual({ kind: 'in-progress' })
  })
})
