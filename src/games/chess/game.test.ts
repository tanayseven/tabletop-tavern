import { describe, expect, it } from 'vitest'
import {
  applyMove,
  destinations,
  gameFromFen,
  insufficientMaterial,
  isPromotion,
  legalMoves,
  newGame,
  play,
  positionFromFen,
  positionMoves,
  squareAt,
  squareName,
  status,
  type Game,
  type Move,
  type Position,
  type PromotionPiece,
} from './game'

/** "e2e4", "e7e8q" — the long form, which is all a test needs to name a move. */
function mv(text: string): Move {
  const promotion = (
    { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as Record<
      string,
      PromotionPiece
    >
  )[text[4]]
  return {
    from: squareAt(text.slice(0, 2)),
    to: squareAt(text.slice(2, 4)),
    ...(promotion ? { promotion } : {}),
  }
}

/** Plays each move in turn, failing loudly if any is refused. */
function playAll(game: Game, moves: string): Game {
  for (const text of moves.split(' ').filter(Boolean)) {
    const next = play(game, mv(text))
    expect(next, `${text} was refused`).not.toBe(game)
    game = next
  }
  return game
}

function targets(game: Game, from: string): string[] {
  return destinations(game, squareAt(from)).map(squareName).sort()
}

function canCastle(game: Game, side: 'king' | 'queen'): boolean {
  const { turn } = game.position
  const from = squareAt(turn === 'light' ? 'e1' : 'e8')
  const to = squareAt(
    turn === 'light'
      ? side === 'king'
        ? 'g1'
        : 'c1'
      : side === 'king'
        ? 'g8'
        : 'c8',
  )
  return legalMoves(game).some((m) => m.from === from && m.to === to)
}

/** Counts leaf positions `depth` plies down: the standard check on a move generator. */
function perft(position: Position, depth: number): number {
  if (depth === 0) return 1
  const moves = positionMoves(position)
  if (depth === 1) return moves.length
  let total = 0
  for (const move of moves) total += perft(applyMove(position, move), depth - 1)
  return total
}

describe('the starting position', () => {
  it('has twenty moves, Light to play', () => {
    const game = newGame()
    expect(game.position.turn).toBe('light')
    expect(legalMoves(game)).toHaveLength(20)
  })

  it('puts each queen on her own colour', () => {
    const { board } = newGame().position
    expect(board[squareAt('d1')]).toEqual({ side: 'light', type: 'queen' })
    expect(board[squareAt('d8')]).toEqual({ side: 'dark', type: 'queen' })
  })

  it('lets a knight jump the pawns but not a bishop move', () => {
    const game = newGame()
    expect(targets(game, 'b1')).toEqual(['a3', 'c3'])
    expect(targets(game, 'c1')).toEqual([])
  })
})

describe('published move counts', () => {
  // Standard perft positions. A count that is off by even one means a rule is
  // subtly wrong somewhere: castling through check, an en passant pin, a
  // missed promotion.
  const cases: [string, string, number[]][] = [
    [
      'start',
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      [20, 400, 8902],
    ],
    [
      'kiwipete',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      [48, 2039, 97862],
    ],
    [
      'position 3',
      '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
      [14, 191, 2812],
    ],
    [
      'position 4',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
      [6, 264, 9467],
    ],
    [
      'position 5',
      'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
      [44, 1486],
    ],
    [
      'position 6',
      'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
      [46, 2079, 89890],
    ],
  ]

  for (const [name, fen, counts] of cases) {
    it(`matches ${name}`, () => {
      const position = positionFromFen(fen)
      counts.forEach((count, i) => {
        expect(perft(position, i + 1), `depth ${i + 1}`).toBe(count)
      })
    })
  }
})

describe('pawns', () => {
  it('step one or two from the start, one afterwards', () => {
    let game = newGame()
    expect(targets(game, 'e2')).toEqual(['e3', 'e4'])
    game = playAll(game, 'e2e3 a7a6')
    expect(targets(game, 'e3')).toEqual(['e4'])
  })

  it('capture only diagonally and are blocked straight ahead', () => {
    const game = gameFromFen('4k3/8/8/3p4/3P4/8/8/4K3 w - - 0 1')
    expect(targets(game, 'd4')).toEqual([])

    const capture = gameFromFen('4k3/8/8/2p1p3/3P4/8/8/4K3 w - - 0 1')
    expect(targets(capture, 'd4')).toEqual(['c5', 'd5', 'e5'])
  })

  it('cannot jump a blocked first square', () => {
    const game = gameFromFen('4k3/8/8/8/8/4n3/4P3/4K3 w - - 0 1')
    expect(targets(game, 'e2')).toEqual([])
  })
})

describe('pins', () => {
  it('keeps a pinned rook on the line to its king', () => {
    const game = gameFromFen('4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1')
    expect(targets(game, 'e2')).toEqual(['e3', 'e4', 'e5', 'e6', 'e7', 'e8'])
  })

  it('freezes a pinned knight entirely', () => {
    const game = gameFromFen('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1')
    expect(targets(game, 'e2')).toEqual([])
  })
})

describe('castling', () => {
  const open = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'

  it('is offered on both sides with nothing in the way', () => {
    const game = gameFromFen(open)
    expect(canCastle(game, 'king')).toBe(true)
    expect(canCastle(game, 'queen')).toBe(true)
  })

  it('moves the rook beside the king', () => {
    const short = play(gameFromFen(open), mv('e1g1')).position.board
    expect(short[squareAt('g1')]?.type).toBe('king')
    expect(short[squareAt('f1')]?.type).toBe('rook')
    expect(short[squareAt('h1')]).toBeNull()

    const long = play(gameFromFen(open), mv('e1c1')).position.board
    expect(long[squareAt('c1')]?.type).toBe('king')
    expect(long[squareAt('d1')]?.type).toBe('rook')
    expect(long[squareAt('a1')]).toBeNull()
  })

  it('is not offered with pieces between king and rook', () => {
    const game = newGame()
    expect(canCastle(game, 'king')).toBe(false)
    expect(canCastle(game, 'queen')).toBe(false)
  })

  it('refuses to pass through an attacked square, but allows the other side', () => {
    // The dark rook on f8 covers f1, which the king would cross going short.
    const game = gameFromFen('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(canCastle(game, 'king')).toBe(false)
    expect(canCastle(game, 'queen')).toBe(true)
  })

  it('allows the long side when only the square beside the rook is attacked', () => {
    // b1 is attacked; the king never crosses it.
    const game = gameFromFen('1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1')
    expect(canCastle(game, 'queen')).toBe(true)
  })

  it('refuses to castle out of check', () => {
    const game = gameFromFen('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(canCastle(game, 'king')).toBe(false)
    expect(canCastle(game, 'queen')).toBe(false)
  })

  it('refuses to land in check', () => {
    const game = gameFromFen('4k1r1/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(canCastle(game, 'king')).toBe(false)
  })

  it('is gone for good once the king has moved, even back home', () => {
    let game = gameFromFen(open)
    game = playAll(game, 'e1f1 a7a6 f1e1 a6a5')
    expect(canCastle(game, 'king')).toBe(false)
    expect(canCastle(game, 'queen')).toBe(false)
  })

  it('is gone on one side once that rook has moved', () => {
    let game = gameFromFen(open)
    game = playAll(game, 'h1g1 a7a6 g1h1 a6a5')
    expect(canCastle(game, 'king')).toBe(false)
    expect(canCastle(game, 'queen')).toBe(true)
  })

  it('is gone when the rook is captured at home', () => {
    let game = gameFromFen('r3k2r/8/8/8/8/8/6b1/R3K2R b KQkq - 0 1')
    game = playAll(game, 'g2h1')
    expect(game.position.castling.lightKing).toBe(false)
    expect(game.position.castling.lightQueen).toBe(true)
  })
})

describe('en passant', () => {
  it('captures a pawn that just stepped two, removing it from its square', () => {
    let game = gameFromFen('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1')
    game = playAll(game, 'd7d5')
    expect(targets(game, 'e5')).toContain('d6')

    game = playAll(game, 'e5d6')
    expect(game.position.board[squareAt('d5')]).toBeNull()
    expect(game.position.board[squareAt('d6')]?.type).toBe('pawn')
    expect(game.position.halfmoves).toBe(0)
  })

  it('is gone if not taken at once', () => {
    let game = gameFromFen('4k3/3p3p/8/4P3/8/8/8/4K2P b - - 0 1')
    game = playAll(game, 'd7d5 h1h2 h7h6')
    expect(targets(game, 'e5')).toEqual(['e6'])
  })

  it('is refused when it would expose the king along the rank', () => {
    // Both pawns leave rank 5 at once, opening the rook onto the king.
    let game = gameFromFen('8/3p4/8/K3P2r/8/8/8/7k b - - 0 1')
    game = playAll(game, 'd7d5')
    expect(targets(game, 'e5')).toEqual(['e6'])
  })
})

describe('promotion', () => {
  it('offers four pieces by moving or by capturing', () => {
    const game = gameFromFen('3r3k/4P3/8/8/8/8/8/K7 w - - 0 1')
    expect(isPromotion(game, squareAt('e7'), squareAt('e8'))).toBe(true)
    expect(isPromotion(game, squareAt('e7'), squareAt('d8'))).toBe(true)
    const choices = legalMoves(game).filter((m) => m.to === squareAt('e8'))
    expect(choices.map((m) => m.promotion).sort()).toEqual([
      'bishop',
      'knight',
      'queen',
      'rook',
    ])
  })

  it('becomes the piece chosen', () => {
    const game = gameFromFen('3r3k/4P3/8/8/8/8/8/K7 w - - 0 1')
    for (const [suffix, type] of [
      ['q', 'queen'],
      ['n', 'knight'],
    ] as const) {
      const next = play(game, mv(`e7d8${suffix}`))
      expect(next.position.board[squareAt('d8')]).toEqual({
        side: 'light',
        type,
      })
    }
  })

  it('refuses the move without a choice', () => {
    const game = gameFromFen('7k/4P3/8/8/8/8/8/K7 w - - 0 1')
    expect(play(game, mv('e7e8'))).toBe(game)
  })

  it('allows a second queen', () => {
    const game = gameFromFen('7k/4P3/8/8/8/8/8/K2Q4 w - - 0 1')
    const next = play(game, mv('e7e8q'))
    const queens = next.position.board.filter((p) => p?.type === 'queen')
    expect(queens).toHaveLength(2)
  })
})

function moveNames(game: Game): string[] {
  return legalMoves(game)
    .map((m) => squareName(m.from) + squareName(m.to))
    .sort()
}

describe('check', () => {
  it('offers only moves that get out of it', () => {
    // The bishop checks along b4-e1: block with the knight, or step aside.
    const game = gameFromFen('4k3/8/8/8/1b6/8/8/1N2K3 w - - 0 1')
    expect(status(game)).toEqual({ kind: 'in-progress', check: true })
    expect(moveNames(game)).toEqual(
      ['b1c3', 'b1d2', 'e1d1', 'e1e2', 'e1f1', 'e1f2'].sort(),
    )
  })

  it('lets a piece capture the checking piece', () => {
    const game = gameFromFen('4k3/8/8/8/1b6/8/3R4/R3K3 w - - 0 1')
    // d2 already blocks: no check, and the rook on d2 is pinned to its file.
    expect(status(game)).toEqual({ kind: 'in-progress', check: false })

    const checked = gameFromFen('4k3/8/8/8/1b6/8/8/1R2K3 w - - 0 1')
    expect(moveNames(checked)).toContain('b1b4')
  })
})

describe('the end of the game', () => {
  it('ends at once on checkmate and names the winner', () => {
    // Fool's mate.
    const game = playAll(newGame(), 'f2f3 e7e5 g2g4 d8h4')
    expect(status(game)).toEqual({ kind: 'checkmate', winner: 'dark' })
    expect(legalMoves(game)).toHaveLength(0)
  })

  it('refuses any move once the game is over', () => {
    const game = playAll(newGame(), 'f2f3 e7e5 g2g4 d8h4')
    expect(play(game, mv('a2a3'))).toBe(game)
  })

  it('is a stalemate draw with no move and no check', () => {
    let game = gameFromFen('7k/8/5K2/6Q1/8/8/8/8 w - - 0 1')
    game = playAll(game, 'g5g6')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'stalemate' })
  })

  it('draws on the third occurrence of a position', () => {
    let game = newGame()
    game = playAll(game, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1')
    expect(status(game).kind).toBe('in-progress')
    game = playAll(game, 'f6g8')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('counts repetitions that are not in a row', () => {
    let game = newGame()
    // Start position, then twice more by different routes.
    game = playAll(game, 'g1f3 g8f6 f3g1 f6g8 b1c3 b8c6 c3b1')
    expect(status(game).kind).toBe('in-progress')
    game = playAll(game, 'c6b8')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('treats a lost castling right as a different position', () => {
    let game = gameFromFen('r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1')
    // The first round trip throws both rights away. The starting squares then
    // stand on the board three times over, but only twice without rights.
    game = playAll(game, 'h1h2 a8a7 h2h1 a7a8 h1h2 a8a7 h2h1 a7a8')
    expect(status(game).kind).toBe('in-progress')
    // Likewise h1h2: its first occurrence still had Dark's right to castle.
    game = playAll(game, 'h1h2')
    expect(status(game).kind).toBe('in-progress')
    game = playAll(game, 'a8a7')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('draws on the hundredth quiet half-move', () => {
    let game = gameFromFen('4k3/8/8/8/8/8/8/R3K3 w - - 98 80')
    game = playAll(game, 'a1a2')
    expect(status(game).kind).toBe('in-progress')
    game = playAll(game, 'e8d8')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'fifty-move' })
  })

  it('restarts the count on a pawn move or a capture', () => {
    const pawn = play(
      gameFromFen('4k3/p7/8/8/8/8/8/R3K3 b - - 98 80'),
      mv('a7a6'),
    )
    expect(pawn.position.halfmoves).toBe(0)
    const capture = play(
      gameFromFen('4k3/p7/8/8/8/8/8/R3K3 w - - 98 80'),
      mv('a1a7'),
    )
    expect(capture.position.halfmoves).toBe(0)
    expect(status(capture).kind).toBe('in-progress')
  })

  it('prefers checkmate to the fifty-move draw on the same move', () => {
    let game = gameFromFen('k7/8/1K6/8/8/8/8/7R w - - 99 80')
    game = playAll(game, 'h1h8')
    expect(status(game)).toEqual({ kind: 'checkmate', winner: 'light' })
  })

  it('draws the moment a capture leaves too little material', () => {
    let game = gameFromFen('4k3/8/8/8/8/8/4r3/4KN2 w - - 0 1')
    game = playAll(game, 'e1e2')
    expect(status(game)).toEqual({ kind: 'draw', reason: 'material' })
  })
})

describe('rare interactions', () => {
  it('loses the castling right when a promotion captures the rook at home', () => {
    let game = gameFromFen('rn2k2r/1P6/8/8/8/8/8/4K3 w kq - 0 1')
    game = playAll(game, 'b7a8q')
    expect(game.position.castling.darkQueen).toBe(false)
    expect(game.position.castling.darkKing).toBe(true)
    expect(canCastle(game, 'queen')).toBe(false)
    expect(canCastle(game, 'king')).toBe(true)
  })

  it('counts an en passant chance towards "the same position" only while it can be taken', () => {
    // After d7d5 Light's e5 pawn may take en passant; the same squares later
    // without that chance are a different position.
    let game = gameFromFen('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1')
    game = playAll(game, 'd7d5')
    const withChance = game.history[game.history.length - 1]
    game = playAll(game, 'e1e2 e8e7 e2e1 e7e8')
    expect(game.history[game.history.length - 1]).not.toBe(withChance)

    // A double step with no pawn beside it leaves no chance, so the position
    // repeats as an ordinary one.
    let quiet = gameFromFen('4k3/3p4/8/8/8/8/8/4K3 b - - 0 1')
    quiet = playAll(quiet, 'd7d5')
    const after = quiet.history[quiet.history.length - 1]
    quiet = playAll(quiet, 'e1e2 e8e7 e2e1 e7e8')
    expect(quiet.history[quiet.history.length - 1]).toBe(after)
  })

  it('stops a pawn reaching the far row when its square is blocked', () => {
    const game = gameFromFen('4n2k/4P3/8/8/8/8/8/K7 w - - 0 1')
    expect(targets(game, 'e7')).toEqual([])
  })

  it('lets a checkmate be delivered by en passant', () => {
    // Both pawns leave the fifth rank, so the a5 rook mates along it.
    let game = gameFromFen('8/3p4/7p/R3P2k/7p/8/2K5/6R1 b - - 0 1')
    game = playAll(game, 'd7d5 e5d6')
    expect(game.position.board[squareAt('d5')]).toBeNull()
    expect(status(game)).toEqual({ kind: 'checkmate', winner: 'light' })
  })
})

describe('insufficient material', () => {
  const board = (fen: string) => positionFromFen(`${fen} w - - 0 1`).board

  it('covers bare kings and a lone minor piece', () => {
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/4K3'))).toBe(true)
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/2B1K3'))).toBe(true)
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/1N2K3'))).toBe(true)
  })

  it('covers bishops all on one colour of square', () => {
    // c1 and f8... c1 is dark, f8 is dark.
    expect(insufficientMaterial(board('4kb2/8/8/8/8/8/8/2B1K3'))).toBe(true)
  })

  it('leaves mating material alone', () => {
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/2B1KB2'))).toBe(false)
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/1NN1K3'))).toBe(false)
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/1N2KB2'))).toBe(false)
    expect(insufficientMaterial(board('4k3/p7/8/8/8/8/8/4K3'))).toBe(false)
    expect(insufficientMaterial(board('4k3/8/8/8/8/8/8/R3K3'))).toBe(false)
  })
})

describe('play', () => {
  it('refuses an illegal move by returning the same game', () => {
    const game = newGame()
    expect(play(game, mv('e2e5'))).toBe(game)
    expect(play(game, mv('e7e5'))).toBe(game)
  })

  it('records the last move', () => {
    const game = play(newGame(), mv('e2e4'))
    expect(game.lastMove).toEqual({
      from: squareAt('e2'),
      to: squareAt('e4'),
      promotion: undefined,
    })
  })

  it("names squares from Light's side", () => {
    expect(squareName(0)).toBe('a1')
    expect(squareName(63)).toBe('h8')
    expect(squareAt('e4')).toBe(28)
  })
})
