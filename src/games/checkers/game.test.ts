import { describe, expect, it } from 'vitest'
import {
  completedMove,
  countPieces,
  DRAW_AFTER_QUIET_MOVES,
  fromDiagram,
  isPlayable,
  legalMoves,
  movesFrom,
  mustCapture,
  newGame,
  nextLandings,
  parseSquare,
  play,
  squareName,
  status,
  type Game,
  type Move,
} from './game'

/** Squares by name, so the tests read like the doc's test cases. */
const sq = parseSquare

function names(squares: readonly number[]): string[] {
  return squares.map(squareName).sort()
}

/** Where each legal move from `from` ends, by name. */
function targets(game: Game, from: string): string[] {
  return names(
    movesFrom(game, sq(from)).map((move) => move.path[move.path.length - 1]),
  )
}

function move(from: string, ...path: string[]): Move {
  return { from: sq(from), path: path.map(sq), captures: [] }
}

const EMPTY_ROW = '........'

describe('the board and the start', () => {
  it('names squares from a1 to h8, with a1 a dark (playable) square', () => {
    expect(squareName(0)).toBe('a1')
    expect(squareName(63)).toBe('h8')
    expect(isPlayable(sq('a1'))).toBe(true)
    expect(isPlayable(sq('b1'))).toBe(false)
    expect(isPlayable(sq('h8'))).toBe(true)
  })

  it('starts with twelve men a side on the dark squares only', () => {
    const game = newGame()
    expect(countPieces(game, 'dark')).toBe(12)
    expect(countPieces(game, 'light')).toBe(12)
    game.board.forEach((piece, square) => {
      if (piece) expect(isPlayable(square)).toBe(true)
    })
    // The two middle rows start empty.
    for (const name of ['b4', 'd4', 'f4', 'h4', 'a5', 'c5', 'e5', 'g5']) {
      expect(game.board[sq(name)]).toBeNull()
    }
  })

  it('lets Dark move first', () => {
    expect(newGame().turn).toBe('dark')
    expect(status(newGame())).toEqual({ kind: 'in-progress' })
  })

  it('offers seven opening moves', () => {
    expect(legalMoves(newGame())).toHaveLength(7)
  })
})

/**
 * Diagrams are rank 8 first. Playable squares alternate by rank: b/d/f/h on
 * ranks 8, 6, 4 and 2; a/c/e/g on ranks 7, 5, 3 and 1.
 */
const DARK_SPARE = '.d......' // a dark man on b8, so Dark is still in play

describe('moving', () => {
  const lone = fromDiagram(
    [
      DARK_SPARE,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      '...l....', // d4
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
    ],
    'light',
  )

  it('moves a Light man one square diagonally up the board', () => {
    expect(targets(lone, 'd4')).toEqual(['c5', 'e5'])
  })

  it('moves a Dark man down the board', () => {
    const game = fromDiagram([
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      '...d....', // d4
      EMPTY_ROW,
      EMPTY_ROW,
      'l.......', // a1
    ])
    expect(targets(game, 'd4')).toEqual(['c3', 'e3'])
  })

  it('never moves onto an occupied square', () => {
    const game = fromDiagram(
      [
        DARK_SPARE,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '.....l..', // f4
        '....l...', // e3
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    expect(targets(game, 'e3')).toEqual(['d4'])
  })

  it('rejects a backwards move, a light square and a two-square step', () => {
    expect(play(lone, move('d4', 'c3'))).toBe(lone)
    expect(play(lone, move('d4', 'd5'))).toBe(lone)
    expect(play(lone, move('d4', 'b6'))).toBe(lone)
  })

  it('moves a king one square in all four directions, never further', () => {
    const game = fromDiagram([
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      '...D....', // d4
      EMPTY_ROW,
      EMPTY_ROW,
      'l.......', // a1
    ])
    expect(targets(game, 'd4')).toEqual(['c3', 'c5', 'e3', 'e5'])
    expect(play(game, move('d4', 'f6'))).toBe(game)
  })

  it('only lets the side to move play', () => {
    const game = newGame()
    expect(play(game, move('c3', 'd4'))).toBe(game) // a Light man
    const next = play(game, move('d6', 'c5'))
    expect(next).not.toBe(game)
    expect(next.turn).toBe('light')
    expect(next.quietMoves).toBe(1)
    expect(next.lastMove).toEqual({ from: sq('d6'), to: sq('c5') })
  })
})

/** Light b2 can take c3 and e5 in a chain; Light a5 can take b6 alone. */
const TWO_CAPTURES = fromDiagram(
  [
    EMPTY_ROW,
    EMPTY_ROW,
    '.d......', // b6
    'l...d...', // a5, e5
    EMPTY_ROW,
    '..d.....', // c3
    '.l......', // b2
    EMPTY_ROW,
  ],
  'light',
)

describe('capturing', () => {
  it('jumps an adjacent enemy piece and removes it', () => {
    const game = fromDiagram(
      [
        DARK_SPARE,
        EMPTY_ROW,
        EMPTY_ROW,
        '....d...', // e5
        '...l....', // d4
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    const next = play(game, move('d4', 'f6'))
    expect(next).not.toBe(game)
    expect(next.board[sq('e5')]).toBeNull()
    expect(next.board[sq('f6')]).toEqual({ side: 'light', king: false })
  })

  it('makes a capture compulsory: other pieces have no moves', () => {
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '....d...', // e5
        '...l....', // d4 can capture
        EMPTY_ROW,
        '.l......', // b2 could only step
        EMPTY_ROW,
      ],
      'light',
    )
    expect(mustCapture(game)).toBe(true)
    expect(movesFrom(game, sq('b2'))).toEqual([])
    expect(play(game, move('b2', 'c3'))).toBe(game)
    expect(play(game, move('d4', 'c5'))).toBe(game)
  })

  it('lets the player pick any capture, including a shorter one', () => {
    const moves = legalMoves(TWO_CAPTURES)
    expect(moves.map((m) => m.captures.length).sort()).toEqual([1, 2])
    const short = play(TWO_CAPTURES, move('a5', 'c7'))
    expect(short).not.toBe(TWO_CAPTURES)
    expect(countPieces(short, 'dark')).toBe(2)
  })

  it('must complete a multi-jump, removing every jumped piece', () => {
    // Stopping on d4 is not a move: the jump over e5 must follow.
    expect(play(TWO_CAPTURES, move('b2', 'd4'))).toBe(TWO_CAPTURES)
    const next = play(TWO_CAPTURES, move('b2', 'd4', 'f6'))
    expect(next).not.toBe(TWO_CAPTURES)
    expect(next.board[sq('c3')]).toBeNull()
    expect(next.board[sq('e5')]).toBeNull()
    expect(next.board[sq('f6')]).toEqual({ side: 'light', king: false })
  })

  it('changes direction mid-chain', () => {
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '..d.....', // c5
        EMPTY_ROW,
        '..d.....', // c3
        '.l......', // b2
        EMPTY_ROW,
      ],
      'light',
    )
    // b2 x c3 -> d4, then x c5 -> b6, turning back to the left.
    const moves = legalMoves(game)
    expect(moves).toHaveLength(1)
    expect(moves[0].path.map(squareName)).toEqual(['d4', 'b6'])
  })

  it('does not let a man capture backwards', () => {
    const game = fromDiagram(
      [
        DARK_SPARE,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '...l....', // d4
        '..d.....', // c3, behind the Light man
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    expect(mustCapture(game)).toBe(false)
    expect(targets(game, 'd4')).toEqual(['c5', 'e5'])
  })

  it('lets a king capture backwards', () => {
    const game = fromDiagram(
      [
        DARK_SPARE,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '...L....', // d4
        '..d.....', // c3
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    expect(mustCapture(game)).toBe(true)
    expect(targets(game, 'd4')).toEqual(['b2'])
  })

  it('never jumps the same piece twice, even on a looping king chain', () => {
    // Four Dark men in a diamond round the squares c1, e3, c5 and a3. The
    // king's chain goes all the way round and back to its own (vacated)
    // starting square, taking each man exactly once.
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '.d.d....', // b4, d4
        EMPTY_ROW,
        '.d.d....', // b2, d2
        '..L.....', // c1
      ],
      'light',
    )
    const moves = legalMoves(game)
    expect(moves.length).toBeGreaterThan(0)
    for (const m of moves) {
      expect(m.captures).toHaveLength(4)
      expect(new Set(m.captures).size).toBe(4)
      expect(squareName(m.path[m.path.length - 1])).toBe('c1')
    }
    const next = play(game, moves[0])
    expect(countPieces(next, 'dark')).toBe(0)
    expect(status(next)).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'no-pieces',
    })
  })
})

describe('crowning', () => {
  const nearlyThere = fromDiagram(
    [
      EMPTY_ROW,
      'l.......', // a7
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      '.......d', // h2
      EMPTY_ROW,
    ],
    'light',
    50,
  )

  it('crowns a man reaching the far row, restarting the draw count', () => {
    const next = play(nearlyThere, move('a7', 'b8'))
    expect(next.board[sq('b8')]).toEqual({ side: 'light', king: true })
    expect(next.quietMoves).toBe(0)
  })

  it('ends the move on crowning even if a king could jump on', () => {
    // b6 x c7 -> d8 crowns. A king on d8 could jump e7, but the move is over.
    const game = fromDiagram(
      [
        EMPTY_ROW,
        '..d.d...', // c7, e7
        '.l......', // b6
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    const moves = legalMoves(game)
    expect(moves).toHaveLength(1)
    expect(moves[0].path.map(squareName)).toEqual(['d8'])
    const next = play(game, moves[0])
    expect(next.board[sq('d8')]).toEqual({ side: 'light', king: true })
    expect(next.board[sq('e7')]).not.toBeNull()
    expect(next.turn).toBe('dark')
  })

  it('lets the new king move backwards from its next turn', () => {
    const crowned = play(nearlyThere, move('a7', 'b8'))
    const darkMoved = play(crowned, move('h2', 'g1'))
    expect(darkMoved).not.toBe(crowned)
    expect(targets(darkMoved, 'b8')).toEqual(['a7', 'c7'])
  })
})

describe('the end of the game', () => {
  it('wins by capturing the last enemy piece', () => {
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '....d...', // e5
        '...l....', // d4
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
      ],
      'light',
    )
    const next = play(game, move('d4', 'f6'))
    expect(status(next)).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'no-pieces',
    })
  })

  /** A Dark man on b2 hemmed in by Light men on a1 and c1. */
  const blocked = [
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
    '.d......', // b2
    'l.l.....', // a1, c1
  ]

  it('wins by leaving the opponent pieces but no legal move', () => {
    const game = fromDiagram(blocked, 'dark')
    expect(legalMoves(game)).toEqual([])
    expect(status(game)).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'no-moves',
    })
  })

  it('refuses any move once the game is over', () => {
    // a1 x b2 -> c3 would be legal, but the draw has already landed.
    const game = fromDiagram(blocked, 'light', DRAW_AFTER_QUIET_MOVES)
    expect(status(game)).toEqual({ kind: 'draw' })
    expect(play(game, move('a1', 'c3'))).toBe(game)
  })

  it('draws after forty moves each without a capture or crowning', () => {
    let game = fromDiagram(
      [
        '.D......', // b8
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        'L.......', // a1
      ],
      'dark',
      DRAW_AFTER_QUIET_MOVES - 2,
    )
    expect(status(game).kind).toBe('in-progress')
    game = play(game, move('b8', 'a7'))
    expect(status(game).kind).toBe('in-progress')
    game = play(game, move('a1', 'b2'))
    expect(game.quietMoves).toBe(DRAW_AFTER_QUIET_MOVES)
    expect(status(game)).toEqual({ kind: 'draw' })
  })

  it('restarts the count on a capture', () => {
    const game = { ...TWO_CAPTURES, quietMoves: 50 }
    expect(play(game, move('a5', 'c7')).quietMoves).toBe(0)
  })

  it('counts an ordinary king move towards the draw', () => {
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '..L.....', // c5
        EMPTY_ROW,
        EMPTY_ROW,
        '.......d', // h2
        EMPTY_ROW,
      ],
      'light',
      50,
    )
    expect(play(game, move('c5', 'b4')).quietMoves).toBe(51)
  })

  it("counts a man's ordinary step towards the draw too", () => {
    // Only captures and crownings restart the count; advancing a man doesn't.
    const game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        '......d.', // g3
        EMPTY_ROW,
        'l.......', // a1
      ],
      'light',
      50,
    )
    expect(play(game, move('a1', 'b2')).quietMoves).toBe(51)
  })

  it('lets a blocking move on the eightieth quiet move win rather than draw', () => {
    // Light's king steps a1-b2 and boxes in Dark's last man on a3 (the jump
    // to c1 is blocked by Light's man). That quiet move is also the
    // eightieth, and the win on the board stands.
    let game = fromDiagram(
      [
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        EMPTY_ROW,
        'd.......', // a3
        EMPTY_ROW,
        'L.l.....', // a1, c1
      ],
      'light',
      DRAW_AFTER_QUIET_MOVES - 1,
    )
    game = play(game, move('a1', 'b2'))
    expect(game.quietMoves).toBe(DRAW_AFTER_QUIET_MOVES)
    expect(status(game)).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'no-moves',
    })
  })
})

describe('playing a chain one landing at a time', () => {
  const moves = legalMoves(TWO_CAPTURES)

  it('lists the first landing, then the next, then completes', () => {
    expect(names(nextLandings(moves, sq('b2'), []))).toEqual(['d4'])
    expect(completedMove(moves, sq('b2'), [sq('d4')])).toBeNull()
    expect(names(nextLandings(moves, sq('b2'), [sq('d4')]))).toEqual(['f6'])
    const done = completedMove(moves, sq('b2'), [sq('d4'), sq('f6')])
    expect(done?.captures.map(squareName)).toEqual(['c3', 'e5'])
  })

  it('completes a single jump straight away', () => {
    expect(completedMove(moves, sq('a5'), [sq('c7')])).not.toBeNull()
  })
})

describe('fromDiagram', () => {
  it('rejects a piece on a light square', () => {
    const rows = Array<string>(8).fill(EMPTY_ROW)
    rows[7] = '.l......' // b1
    expect(() => fromDiagram(rows)).toThrow(/light square/)
  })
})
