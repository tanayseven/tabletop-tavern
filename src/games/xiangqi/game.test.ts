import { describe, expect, it } from 'vitest'
import {
  applyMove,
  boardMoves,
  destinations,
  gameFrom,
  inCheck,
  legalMoves,
  newGame,
  other,
  play,
  pointAt,
  pointName,
  QUIET_LIMIT,
  type Game,
  type Point,
  type Side,
} from './game'

/** Plays moves written "e1-e2", failing loudly on an illegal one. */
function playAll(game: Game, moves: readonly string[]): Game {
  for (const text of moves) {
    const [from, to] = text.split('-').map(pointAt)
    const next = play(game, { from, to })
    if (next === game) throw new Error(`Illegal move in fixture: ${text}`)
    game = next
  }
  return game
}

/** The destinations of the piece on `name`, as sorted point names. */
function targets(game: Game, name: string): string[] {
  return destinations(game, pointAt(name)).map(pointName).sort()
}

const sorted = (names: string[]) => [...names].sort()

/** Counts leaf positions `depth` moves deep: the standard rules check. */
function perft(board: readonly Point[], side: Side, depth: number): number {
  const moves = boardMoves(board, side)
  if (depth === 1) return moves.length
  let total = 0
  for (const move of moves) {
    total += perft(applyMove(board, move), other(side), depth - 1)
  }
  return total
}

// Positions shared by several cases, from the doc's mockup.
const MATE_LAYOUT = { d1: 'G', a1: 'R', e8: 'S', e10: 'g', f10: 'a' }
const SIXTY = { d1: 'G', a1: 'R', f10: 'g', i10: 'r', a5: 'h' }

describe('coordinates', () => {
  it('numbers points from Red’s back row, a-file first', () => {
    expect(pointAt('a1')).toBe(0)
    expect(pointAt('i1')).toBe(8)
    expect(pointAt('a2')).toBe(9)
    expect(pointAt('i10')).toBe(89)
    expect(pointName(4)).toBe('e1')
  })

  it('rejects names that are not points', () => {
    expect(() => pointAt('j1')).toThrow()
    expect(() => pointAt('a11')).toThrow()
  })
})

describe('the starting position', () => {
  it('has Red to move, with sixteen pieces a side', () => {
    const game = newGame()
    expect(game.turn).toBe('red')
    const pieces = game.board.filter((p) => p !== null)
    expect(pieces.filter((p) => p!.side === 'red')).toHaveLength(16)
    expect(pieces.filter((p) => p!.side === 'black')).toHaveLength(16)
    expect(game.board[pointAt('e1')]).toEqual({ side: 'red', type: 'general' })
    expect(game.board[pointAt('h8')]).toEqual({ side: 'black', type: 'cannon' })
    expect(game.board[pointAt('i7')]).toEqual({
      side: 'black',
      type: 'soldier',
    })
  })

  it('matches the known move counts one and two moves deep', () => {
    const { board } = newGame()
    expect(perft(board, 'red', 1)).toBe(44)
    expect(perft(board, 'red', 2)).toBe(1920)
  })

  it('matches the known move count three moves deep', () => {
    expect(perft(newGame().board, 'red', 3)).toBe(79666)
  }, 30_000)

  it('is not over, and nobody is in check', () => {
    expect(newGame().status).toEqual({ kind: 'in-progress', check: false })
  })
})

describe('piece movement', () => {
  it('moves the general one point along a line, inside the palace', () => {
    const game = playAll(newGame(), ['e1-e2', 'a10-a9', 'e2-f2', 'a9-b9'])
    expect(targets(game, 'f2')).toEqual(sorted(['e2', 'f3']))
  })

  it('moves the advisor one point diagonally inside the palace', () => {
    expect(targets(newGame(), 'd1')).toEqual(['e2'])
  })

  it('moves the elephant two points diagonally, never across the river', () => {
    const game = playAll(newGame(), ['c1-e3', 'a10-a9', 'e3-c5', 'a9-b9'])
    expect(targets(game, 'c5')).toEqual(sorted(['a3', 'e3']))
  })

  it('blocks the elephant when its eye is occupied', () => {
    const game = playAll(newGame(), ['h3-h2', 'a10-a9'])
    expect(targets(game, 'g1')).toEqual(['e3'])
  })

  it('hobbles the horse with a piece beside it', () => {
    expect(targets(newGame(), 'b1')).toEqual(sorted(['a3', 'c3']))
  })

  it('moves the chariot along a line until something is in the way', () => {
    const game = playAll(newGame(), ['a1-a2', 'a10-a9'])
    expect(targets(game, 'a2')).toEqual(
      sorted(['a1', 'a3', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2', 'i2']),
    )
  })

  it('lets the cannon capture only by jumping exactly one piece', () => {
    expect(targets(newGame(), 'h3')).toEqual(
      sorted([
        'h2',
        'h4',
        'h5',
        'h6',
        'h7',
        'g3',
        'f3',
        'e3',
        'd3',
        'c3',
        'i3',
        'h10',
      ]),
    )
  })

  it('never lets a cannon capture across two pieces', () => {
    const game = playAll(newGame(), ['h3-e3', 'a10-a9'])
    expect(targets(game, 'e3')).toEqual(
      sorted(['e2', 'd3', 'c3', 'f3', 'g3', 'h3', 'i3', 'e7']),
    )
    expect(inCheck(game.board, 'black')).toBe(false)
  })

  it('moves a soldier forward, and sideways only once it has crossed', () => {
    const game = playAll(newGame(), ['c4-c5', 'a10-a9', 'c5-c6', 'a9-b9'])
    expect(targets(game, 'c6')).toEqual(sorted(['b6', 'd6', 'c7']))
    expect(targets(game, 'g4')).toEqual(['g5'])
  })

  it('moves a Black soldier down the board', () => {
    const game = playAll(newGame(), ['a1-a2'])
    expect(targets(game, 'e7')).toEqual(['e6'])
  })

  it('leaves a soldier on the far row only sideways moves', () => {
    const game = gameFrom({ e1: 'G', b10: 'S', f10: 'g', e9: 'a' })
    expect(targets(game, 'b10')).toEqual(sorted(['a10', 'c10']))
  })

  it('never lets a piece onto a point its own side holds', () => {
    expect(targets(newGame(), 'a1')).toEqual(sorted(['a2', 'a3']))
  })
})

describe('flying general', () => {
  it('stops a general stepping onto an open column facing the other', () => {
    const game = gameFrom({ e1: 'G', i1: 'R', d10: 'g', a10: 'r' })
    expect(targets(game, 'e1')).toEqual(sorted(['e2', 'f1']))
  })

  it('pins the only piece between the two generals', () => {
    const game = gameFrom({ e1: 'G', e5: 'H', e10: 'g', i10: 'r' })
    expect(targets(game, 'e5')).toEqual([])
  })
})

describe('check, checkmate and no legal move', () => {
  it('offers only moves that answer the check', () => {
    const game = gameFrom(
      { e1: 'G', e5: 'R', e10: 'g', f10: 'a', c8: 'h' },
      'black',
    )
    expect(game.status).toEqual({ kind: 'in-progress', check: true })
    expect(targets(game, 'c8')).toEqual(sorted(['e7', 'e9']))
    expect(targets(game, 'f10')).toEqual(['e9'])
    expect(targets(game, 'e10')).toEqual(['d10'])
  })

  it('ends the game on checkmate, with the checking side the winner', () => {
    const game = playAll(gameFrom(MATE_LAYOUT), ['a1-a10'])
    expect(game.status).toEqual({
      kind: 'won',
      winner: 'red',
      reason: 'checkmate',
    })
  })

  it('makes a player with no legal move lose, even out of check', () => {
    const game = playAll(gameFrom({ d1: 'G', e8: 'S', f8: 'S', e10: 'g' }), [
      'f8-f9',
    ])
    expect(inCheck(game.board, 'black')).toBe(false)
    expect(game.status).toEqual({
      kind: 'won',
      winner: 'red',
      reason: 'no-moves',
    })
  })

  it('counts a cannon screen as able to give check', () => {
    const game = gameFrom({ d1: 'G', e1: 'C', e5: 'S', e10: 'g' }, 'black')
    expect(inCheck(game.board, 'black')).toBe(true)
  })
})

describe('repetition and draws', () => {
  it('makes perpetual check lose for the side giving it', () => {
    const cycle = ['e10-f10', 'e5-f5', 'f10-e10', 'f5-e5']
    const start = gameFrom({ d1: 'G', e5: 'R', e10: 'g', i10: 'r' }, 'black')
    const seven = playAll(start, [...cycle, ...cycle.slice(0, 3)])
    expect(seven.status.kind).toBe('in-progress')

    const game = playAll(seven, cycle.slice(3))
    expect(game.status).toEqual({
      kind: 'won',
      winner: 'black',
      reason: 'perpetual',
    })
  })

  it('draws a threefold repetition without perpetual check', () => {
    const cycle = ['a1-a2', 'i10-i9', 'a2-a1', 'i9-i10']
    const start = gameFrom({ d1: 'G', a1: 'R', f10: 'g', i10: 'r' })
    const game = playAll(start, [...cycle, ...cycle])
    expect(game.status).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('counts repetitions that are not in a row', () => {
    const start = gameFrom({ d1: 'G', a1: 'R', f10: 'g', i10: 'r' })
    // Out and back by a different route each time.
    const game = playAll(start, [
      'a1-a2',
      'i10-i9',
      'a2-a1',
      'i9-i10', // second appearance
      'a1-a3',
      'i10-i8',
      'a3-a1',
      'i8-i10', // third
    ])
    expect(game.status).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('draws after sixty moves each without a capture', () => {
    const game = playAll(gameFrom(SIXTY, 'red', QUIET_LIMIT - 1), ['a1-b1'])
    expect(game.quiet).toBe(QUIET_LIMIT)
    expect(game.status).toEqual({ kind: 'draw', reason: 'sixty-move' })
  })

  it('restarts the sixty-move count on a capture', () => {
    const game = playAll(gameFrom(SIXTY, 'red', QUIET_LIMIT - 1), ['a1-a5'])
    expect(game.quiet).toBe(0)
    expect(game.status.kind).toBe('in-progress')
    expect(game.turn).toBe('black')
  })

  it('draws once neither side has a piece that can cross the river', () => {
    const start = gameFrom({ d1: 'G', g6: 'S', f10: 'g', e8: 'e' }, 'black')
    const game = playAll(start, ['e8-g6'])
    expect(game.status).toEqual({ kind: 'draw', reason: 'no-attackers' })
  })

  it('decides repetition before the sixty-move limit', () => {
    const cycle = ['a1-a2', 'i10-i9', 'a2-a1', 'i9-i10']
    const start = gameFrom(
      { d1: 'G', a1: 'R', f10: 'g', i10: 'r' },
      'red',
      QUIET_LIMIT - 8,
    )
    const game = playAll(start, [...cycle, ...cycle])
    expect(game.quiet).toBe(QUIET_LIMIT)
    expect(game.status).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('decides checkmate before the sixty-move limit', () => {
    const game = playAll(gameFrom(MATE_LAYOUT, 'red', QUIET_LIMIT - 1), [
      'a1-a10',
    ])
    expect(game.status).toMatchObject({ kind: 'won', reason: 'checkmate' })
  })
})

describe('turns and play', () => {
  it('always has Red move first', () => {
    const game = newGame()
    expect(
      legalMoves(game).every((m) => game.board[m.from]!.side === 'red'),
    ).toBe(true)
  })

  it('alternates sides and records the last move', () => {
    const game = playAll(newGame(), ['h3-e3'])
    expect(game.turn).toBe('black')
    expect(game.lastMove).toEqual({ from: pointAt('h3'), to: pointAt('e3') })
  })

  it('hands back the same game for an illegal move', () => {
    const game = newGame()
    expect(play(game, { from: pointAt('a1'), to: pointAt('a4') })).toBe(game)
    // Black cannot move first.
    expect(play(game, { from: pointAt('a10'), to: pointAt('a9') })).toBe(game)
  })

  it('ignores moves once the game is over', () => {
    const over = playAll(gameFrom(MATE_LAYOUT), ['a1-a10'])
    const move = legalMoves(over)[0] ?? { from: 0, to: 1 }
    expect(play(over, move)).toBe(over)
  })

  it('never changes the game it was given', () => {
    const game = newGame()
    const before = JSON.stringify(game)
    play(game, { from: pointAt('h3'), to: pointAt('e3') })
    expect(JSON.stringify(game)).toBe(before)
  })
})
