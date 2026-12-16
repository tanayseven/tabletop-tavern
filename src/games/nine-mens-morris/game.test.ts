import { describe, expect, it } from 'vitest'
import {
  ALL_IN_MILLS,
  BACK_IN,
  BACK_OUT,
  BASE,
  BASE_DONE,
  BLOCKED_AT_PLACING,
  DOUBLE_MILL,
  FLY,
  KILL,
  MILL_ROW,
  PROTECTED_MILL,
  QUIET,
  SHUTTLE,
} from './fixtures'
import {
  act,
  destinations,
  gameOf,
  inMill,
  INACTIVITY_LIMIT,
  legalActions,
  MILLS,
  MILLS_AT,
  move,
  movablePieces,
  NAMES,
  NEIGHBOURS,
  newGame,
  onBoard,
  place,
  pointOf,
  positionKey,
  remove,
  removable,
  replay,
  task,
  type Cell,
  type Game,
} from './game'

const p = pointOf

function names(points: readonly number[]): string[] {
  return points.map((point) => NAMES[point]).sort()
}

describe('the board', () => {
  it('names its 24 points on the a-g / 1-7 grid', () => {
    expect(NAMES).toHaveLength(24)
    expect(new Set(NAMES).size).toBe(24)
    expect(NAMES).toContain('a1')
    expect(NAMES).toContain('g7')
    // The centre of the board is empty space, not a point.
    expect(NAMES).not.toContain('d4')
  })

  it('has 16 mills, every one a straight line of three', () => {
    expect(MILLS).toHaveLength(16)
    for (const mill of MILLS) {
      const columns = new Set(mill.map((point) => NAMES[point][0]))
      const rows = new Set(mill.map((point) => NAMES[point][1]))
      expect(columns.size === 1 || rows.size === 1).toBe(true)
    }
    // Two mills through every point.
    for (const through of MILLS_AT) expect(through).toHaveLength(2)
  })

  it('gives corners two neighbours and side middles three or four', () => {
    expect(names(NEIGHBOURS[p('a7')])).toEqual(['a4', 'd7'])
    expect(names(NEIGHBOURS[p('d7')])).toEqual(['a7', 'd6', 'g7'])
    expect(names(NEIGHBOURS[p('d6')])).toEqual(['b6', 'd5', 'd7', 'f6'])
    expect(names(NEIGHBOURS[p('e4')])).toEqual(['e3', 'e5', 'f4'])
  })

  // Each of the 16 lines, filled by one side, is a mill at every one of its
  // points; filled with one gap, it is a mill at none.
  it.each(MILLS.map((mill) => [names(mill).join('-'), mill] as const))(
    'detects the mill %s',
    (_, mill) => {
      const board = Array<Cell>(24).fill(null)
      for (const point of mill) board[point] = 'dark'
      for (const point of mill) expect(inMill(board, point)).toBe(true)

      board[mill[1]] = 'light'
      for (const point of mill) expect(inMill(board, point)).toBe(false)
    },
  )

  it('does not count three round a corner as a mill', () => {
    const game = gameOf({ light: ['a4', 'a7', 'd7'], dark: [] })
    expect(inMill(game.board, p('a7'))).toBe(false)
  })
})

describe('placing pieces', () => {
  it('starts with an empty board, nine in hand each, and Light to place', () => {
    const game = newGame()
    expect(game.board.every((cell) => cell === null)).toBe(true)
    expect(game.hand).toEqual({ light: 9, dark: 9 })
    expect(game.turn).toBe('light')
    expect(task(game)).toBe('place')
  })

  it('fills the point, takes one from the hand, and passes the turn', () => {
    const game = place(newGame(), p('d7'))
    expect(game.board[p('d7')]).toBe('light')
    expect(game.hand).toEqual({ light: 8, dark: 9 })
    expect(game.turn).toBe('dark')
    expect(game.lastMove).toEqual({
      side: 'light',
      from: null,
      to: p('d7'),
      removed: null,
    })
  })

  it('refuses an occupied point', () => {
    const game = replay(['d7'])
    expect(place(game, p('d7'))).toBe(game)
  })

  it('refuses to move a piece while its side still has pieces in hand', () => {
    const game = replay(['d7', 'b6'])
    expect(destinations(game, p('d7'))).toEqual([])
    expect(move(game, p('d7'), p('d6'))).toBe(game)
    expect(legalActions(game).every((a) => a.kind === 'place')).toBe(true)
  })

  it('starts moving, Light first, once Dark places the ninth piece', () => {
    const before = replay(BASE)
    expect(before.hand).toEqual({ light: 0, dark: 1 })
    expect(before.turn).toBe('dark')

    const game = replay(BASE_DONE)
    expect(game.hand).toEqual({ light: 0, dark: 0 })
    expect(game.turn).toBe('light')
    expect(task(game)).toBe('move')
    expect(game.result.kind).toBe('in-progress')
    expect(place(game, p('d1'))).toBe(game)
  })
})

describe('mills and removing pieces', () => {
  it('lets a placement that closes a mill remove before the turn passes', () => {
    const closed = place(replay(MILL_ROW), p('g7'))
    expect(closed.turn).toBe('light')
    expect(task(closed)).toBe('remove')
    expect(names(removable(closed))).toEqual(['b6', 'd6'])

    const after = remove(closed, p('d6'))
    expect(after.board[p('d6')]).toBeNull()
    expect(after.turn).toBe('dark')
    expect(after.hand.dark).toBe(7)
    expect(onBoard(after, 'dark')).toBe(1)
    expect(after.lastMove?.removed).toBe(p('d6'))
  })

  it('protects pieces in a mill while a loose one remains', () => {
    const closed = place(replay(PROTECTED_MILL), p('g7'))
    expect(names(removable(closed))).toEqual(['f2'])
    expect(remove(closed, p('d1'))).toBe(closed)

    const after = remove(closed, p('f2'))
    expect(after.turn).toBe('dark')
  })

  it('lets any piece go when every one stands in a mill', () => {
    const closed = place(replay(ALL_IN_MILLS), p('g7'))
    expect(names(removable(closed))).toEqual(['a1', 'd1', 'g1'])
    expect(remove(closed, p('d1')).board[p('d1')]).toBeNull()
  })

  it('removes only one piece for two mills closed at once', () => {
    const closed = place(replay(DOUBLE_MILL), p('a7'))
    expect(task(closed)).toBe('remove')

    const after = remove(closed, removable(closed)[0])
    expect(after.pendingRemoval).toBe(false)
    expect(after.turn).toBe('dark')
    expect(task(after)).toBe('place')
    expect(onBoard(after, 'dark')).toBe(3)
  })

  it('earns another removal for moving out of a mill and back in', () => {
    const game = replay(BACK_OUT)
    expect(game.turn).toBe('light')
    const closed = move(game, p('c4'), p('c5'))
    expect(task(closed)).toBe('remove')
    expect(closed.turn).toBe('light')
  })

  it('earns nothing for a mill merely left standing', () => {
    // Light's c5-d5-e5 mill was closed on an earlier turn and still stands.
    const game = replay(BACK_IN)
    expect(inMill(game.board, p('d5'))).toBe(true)

    const next = move(game, p('g7'), p('d7'))
    expect(next.pendingRemoval).toBe(false)
    expect(next.turn).toBe('dark')
  })

  it('ignores placements and moves while a removal is pending', () => {
    const closed = place(replay(MILL_ROW), p('g7'))
    expect(place(closed, p('b2'))).toBe(closed)
    expect(move(closed, p('a7'), p('a4'))).toBe(closed)
    expect(remove(closed, p('a7'))).toBe(closed) // own piece
    expect(remove(closed, p('b2'))).toBe(closed) // empty point
  })

  it('passes the turn when the opponent has nothing on the board to take', () => {
    // Light's three pieces close a mill on the placement that makes it; Dark
    // has every piece still in hand.
    const game = gameOf({
      light: ['a7', 'd7'],
      dark: [],
      hand: { light: 7, dark: 9 },
    })
    const after = place(game, p('g7'))
    expect(after.pendingRemoval).toBe(false)
    expect(after.turn).toBe('dark')
  })
})

describe('moving and flying', () => {
  it('offers only empty neighbours, and refuses anything else', () => {
    const game = replay(BASE_DONE)
    expect(names(destinations(game, p('d3')))).toEqual(['c3', 'd2'])
    expect(move(game, p('d3'), p('d1'))).toBe(game)
  })

  it('will not move a piece with no empty neighbour', () => {
    const game = replay(BASE_DONE)
    expect(destinations(game, p('g7'))).toEqual([])
    expect(movablePieces(game)).not.toContain(p('g7'))
  })

  it("will not move the opponent's pieces", () => {
    const game = replay(BASE_DONE)
    expect(destinations(game, p('e5'))).toEqual([])
  })

  it('lets a player down to three pieces fly to any empty point', () => {
    const game = replay(FLY)
    expect(game.turn).toBe('light')
    expect(onBoard(game, 'light')).toBe(3)
    expect(task(game)).toBe('fly')

    const empty = game.board.filter((cell) => cell === null).length
    expect(destinations(game, p('f6'))).toHaveLength(empty)
    expect(move(game, p('f6'), p('b2')).board[p('b2')]).toBe('light')
  })

  it('lets both players fly once both are down to three', () => {
    const game = gameOf({
      light: ['a7', 'd7', 'g1'],
      dark: ['a1', 'd1', 'g4'],
    })
    expect(task(game)).toBe('fly')
    const after = move(game, p('a7'), p('e4'))
    expect(after.turn).toBe('dark')
    expect(task(after)).toBe('fly')
    expect(destinations(after, p('a1'))).toContain(p('f6'))
  })

  it('still holds the other player, with more pieces, to the lines', () => {
    const game = move(replay(FLY), p('f6'), p('b2'))
    expect(game.turn).toBe('dark')
    expect(task(game)).toBe('move')
    expect(names(destinations(game, p('d5')))).toEqual(['c5', 'e5'])
  })
})

describe('how the game ends', () => {
  it('wins at once when the opponent falls to two pieces', () => {
    const closed = move(replay(KILL), p('d3'), p('c3'))
    expect(task(closed)).toBe('remove')
    const over = remove(closed, removable(closed)[0])
    expect(over.result).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'reduced',
    })
    expect(legalActions(over)).toEqual([])
  })

  it('loses on the turn a player has no legal move', () => {
    const game = replay([...BASE_DONE, ['d3', 'c3'], ['e3', 'd3']])
    expect(game.result).toEqual({
      kind: 'won',
      winner: 'dark',
      reason: 'blocked',
    })
  })

  it('loses straight away when blocked the moment placing ends', () => {
    const game = replay([...BLOCKED_AT_PLACING, 'e3'])
    expect(game.hand).toEqual({ light: 0, dark: 0 })
    expect(game.result).toEqual({
      kind: 'won',
      winner: 'dark',
      reason: 'blocked',
    })
  })

  it('never blocks a player who can fly', () => {
    // f6 is hemmed in by Dark on d6 and f4, but Light has three pieces.
    const game = replay(FLY)
    expect(game.result.kind).toBe('in-progress')
    expect(destinations(game, p('f6')).length).toBeGreaterThan(0)
  })

  it('draws when the same position comes up for the third time', () => {
    const before = replay([...BASE_DONE, ...SHUTTLE])
    expect(before.result.kind).toBe('in-progress')

    const drawn = move(before, p('e4'), p('e5'))
    expect(drawn.result).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('draws after one hundred moves without a removal', () => {
    const before = replay(QUIET)
    expect(before.quietMoves).toBe(INACTIVITY_LIMIT - 1)
    expect(before.result.kind).toBe('in-progress')

    const drawn = move(before, p('d7'), p('d6'))
    expect(drawn.result).toEqual({ kind: 'draw', reason: 'inactivity' })
  })

  it('restarts the inactivity count after a removal', () => {
    const closed = move(replay(BACK_OUT), p('c4'), p('c5'))
    expect(closed.quietMoves).toBeGreaterThan(0)
    expect(remove(closed, removable(closed)[0]).quietMoves).toBe(0)
  })

  it('starts the repetition record afresh after a removal', () => {
    // A position with more pieces on the board can never come back, so only
    // the position the removal leaves is remembered.
    const closed = move(replay(BACK_OUT), p('c4'), p('c5'))
    const after = remove(closed, removable(closed)[0])
    expect(after.history).toEqual([positionKey(after.board, after.turn)])
  })

  it('keeps no repetition record while pieces are still being placed', () => {
    expect(replay(['d7', 'd1', 'a7']).history).toEqual([])
  })

  it('does not count placements towards inactivity', () => {
    expect(replay(BASE_DONE).quietMoves).toBe(0)
  })

  it('accepts nothing once the game is over', () => {
    const over: Game = replay([...BLOCKED_AT_PLACING, 'e3'])
    for (const action of [
      { kind: 'place', to: p('d1') },
      { kind: 'move', from: p('e3'), to: p('d3') },
      { kind: 'remove', at: p('f4') },
    ] as const) {
      expect(act(over, action)).toBe(over)
    }
  })
})
