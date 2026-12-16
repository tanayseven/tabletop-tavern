import { describe, expect, it } from 'vitest'
import {
  applyMove,
  destinations,
  dropTargets,
  fromSfen,
  gameFrom,
  inCheck,
  MOVE_LIMIT,
  newGame,
  parseMove,
  pieceOf,
  play,
  playAll,
  plies,
  positionMoves,
  promotionFor,
  squareAt,
  squareName,
  type Game,
  type HandKind,
  type Position,
} from './game'

/** A game from the design doc's notation: [rows, turn, hands, rest]. */
function game(
  rows: string,
  turn: 'b' | 'w' = 'b',
  hands = '-',
  rest?: 'sente' | 'gote',
): Game {
  return gameFrom(fromSfen(rows, turn === 'b' ? 'sente' : 'gote', hands, rest))
}

function targetsOf(g: Game, from: string): string[] {
  return destinations(g, squareAt(from)).map(squareName).sort()
}

function dropsOf(g: Game, kind: HandKind): string[] {
  return dropTargets(g, kind).map(squareName).sort()
}

const sorted = (names: string[]) => [...names].sort()

/** Counts move sequences of `depth` plies: the standard check on move rules. */
function perft(position: Position, depth: number): number {
  const moves = positionMoves(position)
  if (depth === 1) return moves.length
  let total = 0
  for (const move of moves) total += perft(applyMove(position, move), depth - 1)
  return total
}

// The doc's own test positions, by the names it gives them.
const HEAD_GOLD = ['4k4/9/4P4/9/9/9/9/9/4K4', 'b', '-', 'sente'] as const
const NO_PAWN_MATE = ['7lk/9/8G/9/9/9/9/9/K8', 'b', '-', 'sente'] as const
const PROMO_SILVER = ['8k/9/9/4S4/9/9/9/9/K8', 'b', '-', 'gote'] as const
const BLOCK = ['4r3k/9/9/9/9/9/G8/9/4K4', 'b', '-', 'sente'] as const

describe('notation', () => {
  it('names squares by file then rank, file 9 on the left', () => {
    expect(squareName(0)).toBe('9a')
    expect(squareName(8)).toBe('1a')
    expect(squareName(76)).toBe('5i')
    expect(squareAt('7g')).toBe(56)
    for (let i = 0; i < 81; i++) expect(squareAt(squareName(i))).toBe(i)
  })

  it('sets up the standard starting position', () => {
    const { board, hands, turn } = newGame().position
    expect(turn).toBe('sente')
    expect(board[squareAt('5i')]).toBe(pieceOf('sente', 'king'))
    expect(board[squareAt('5a')]).toBe(pieceOf('gote', 'king'))
    expect(board[squareAt('8h')]).toBe(pieceOf('sente', 'bishop'))
    expect(board[squareAt('2h')]).toBe(pieceOf('sente', 'rook'))
    expect(board[squareAt('8b')]).toBe(pieceOf('gote', 'rook'))
    expect(board[squareAt('2b')]).toBe(pieceOf('gote', 'bishop'))
    expect(board.filter(Boolean)).toHaveLength(40)
    expect(Object.values(hands.sente).every((n) => n === 0)).toBe(true)
  })
})

describe('move counts from the start', () => {
  it('matches the published counts: 30, 900, 25,470', () => {
    const start = newGame().position
    expect(perft(start, 1)).toBe(30)
    expect(perft(start, 2)).toBe(900)
    expect(perft(start, 3)).toBe(25_470)
  })
})

describe('piece movement', () => {
  it('a knight at the start cannot move', () => {
    expect(targetsOf(newGame(), '8i')).toEqual([])
  })

  it('a pawn moves one square forward and captures the same way', () => {
    const g = playAll(newGame(), '7g7f 3c3d 7f7e 3d3e 7e7d 3e3f')
    expect(targetsOf(g, '7d')).toEqual(['7c'])
  })

  it('a lance slides forward until it meets a piece, and may take it', () => {
    const g = game('8k/9/4p4/9/9/9/9/9/K3L4', 'b', '-', 'gote')
    expect(targetsOf(g, '5i')).toEqual(
      sorted(['5h', '5g', '5f', '5e', '5d', '5c']),
    )
  })

  it('a silver steps diagonally or straight forward', () => {
    const g = game('8k/9/9/9/4S4/9/9/9/K8', 'b', '-', 'gote')
    expect(targetsOf(g, '5e')).toEqual(sorted(['6d', '5d', '4d', '6f', '4f']))
  })

  it('a gold steps anywhere but diagonally back', () => {
    const g = game('8k/9/9/9/4G4/9/9/9/K8', 'b', '-', 'gote')
    expect(targetsOf(g, '5e')).toEqual(
      sorted(['6d', '5d', '4d', '6e', '4e', '5f']),
    )
  })

  it('a knight jumps two forward and one sideways, over pieces', () => {
    const g = game('8k/9/9/3PPP3/4N4/9/9/9/K8', 'b', '-', 'gote')
    expect(targetsOf(g, '5e')).toEqual(['4c', '6c'])
  })

  it("Gote's pieces move the other way", () => {
    const g = game('4k4/9/9/9/4s4/9/9/9/K8', 'w', '-', 'sente')
    expect(targetsOf(g, '5e')).toEqual(sorted(['6f', '5f', '4f', '6d', '4d']))
  })

  it('a horse keeps its diagonals and adds one step straight', () => {
    const g = game('7k1/9/9/9/4+B4/9/9/8K/9', 'b', '-', 'gote')
    const targets = targetsOf(g, '5e')
    expect(targets).toHaveLength(20)
    expect(targets).toEqual(
      expect.arrayContaining(['5d', '4e', '6e', '5f', '9a', '1i']),
    )
  })

  it('a dragon keeps the rook lines and adds one step diagonally', () => {
    const g = game('7k1/9/9/9/4+R4/9/9/8K/9', 'b', '-', 'gote')
    const targets = targetsOf(g, '5e')
    expect(targets).toHaveLength(20)
    expect(targets).toEqual(
      expect.arrayContaining(['4d', '6d', '4f', '6f', '5a', '1e']),
    )
  })
})

describe('promotion', () => {
  it('is a choice when moving into the zone', () => {
    const g = game(...PROMO_SILVER)
    expect(promotionFor(g, squareAt('5d'), squareAt('5c'))).toBe('choice')
    const after = play(g, parseMove('5d5c+'))
    expect(after.position.board[squareAt('5c')]).toBe(
      pieceOf('sente', 'silver', true),
    )
    expect(after.position.turn).toBe('gote')
  })

  it('is a choice when moving out of the zone', () => {
    const g = game('8k/9/5S3/9/9/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('4c'), squareAt('5d'))).toBe('choice')
  })

  it('is not offered outside the zone', () => {
    const g = game('8k/9/9/9/4S4/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('5e'), squareAt('5d'))).toBe('never')
  })

  it('is forced for a pawn reaching the last rank', () => {
    const g = game('8k/4P4/9/9/9/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('5b'), squareAt('5a'))).toBe('forced')
    expect(play(g, parseMove('5b5a'))).toBe(g)
    const after = play(g, parseMove('5b5a+'))
    expect(after.position.board[squareAt('5a')]).toBe(
      pieceOf('sente', 'pawn', true),
    )
  })

  it('is forced for a knight landing on either of the last two ranks', () => {
    const g = game('8k/9/9/4N4/9/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('5d'), squareAt('4b'))).toBe('forced')
    const g2 = game('8k/9/9/9/4N4/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g2, squareAt('5e'), squareAt('4c'))).toBe('choice')
  })

  it('lets a lance stay unpromoted on the second-to-last rank only', () => {
    const g = game('4k4/9/9/9/8L/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('1e'), squareAt('1b'))).toBe('choice')
    expect(promotionFor(g, squareAt('1e'), squareAt('1a'))).toBe('forced')
  })

  it("is forced for Gote's pawn on rank i", () => {
    const g = game('k8/9/9/9/9/4s4/9/4p4/8K', 'w', '-', 'sente')
    expect(promotionFor(g, squareAt('5h'), squareAt('5i'))).toBe('forced')
    // And Gote's zone is ranks g to i.
    expect(promotionFor(g, squareAt('5f'), squareAt('5g'))).toBe('choice')
    expect(promotionFor(g, squareAt('5f'), squareAt('4e'))).toBe('never')
  })

  it('never applies to golds and kings', () => {
    const g = game('8k/9/9/4G4/9/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('5d'), squareAt('5c'))).toBe('never')
    const after = play(g, parseMove('5d5c'))
    expect(after.position.board[squareAt('5c')]).toBe(pieceOf('sente', 'gold'))
  })

  it('does not apply to a piece already promoted', () => {
    const g = game('8k/9/4+S4/9/9/9/9/9/K8', 'b', '-', 'gote')
    expect(promotionFor(g, squareAt('5c'), squareAt('5b'))).toBe('never')
  })

  it('sends a captured promoted piece to hand unpromoted', () => {
    const g = game('8k/9/9/9/9/4+p4/4G4/9/K8', 'b', '-', 'gote')
    const after = play(g, parseMove('5g5f'))
    expect(after.position.hands.sente.pawn).toBe(1)
  })
})

describe('drops', () => {
  it('puts a capture in hand, droppable on any empty square only', () => {
    const g = playAll(newGame(), '7g7f 3c3d 8h2b+ 3a2b')
    expect(g.position.hands.sente.bishop).toBe(1)
    const targets = dropTargets(g, 'bishop')
    expect(targets).toHaveLength(43)
    expect(targets.every((t) => g.position.board[t] === null)).toBe(true)

    const after = play(g, parseMove('B*5e'))
    expect(after.position.board[squareAt('5e')]).toBe(
      pieceOf('sente', 'bishop'),
    )
    expect(after.position.hands.sente.bishop).toBe(0)
  })

  it('never onto an occupied square', () => {
    const g = playAll(newGame(), '7g7f 3c3d 8h2b+ 3a2b')
    expect(play(g, parseMove('B*7f'))).toBe(g)
  })

  it('arrives unpromoted even in the promotion zone', () => {
    const g = game('8k/9/9/9/9/9/9/9/K8', 'b', 'S', 'gote')
    const after = play(g, parseMove('S*5c'))
    expect(after.position.board[squareAt('5c')]).toBe(
      pieceOf('sente', 'silver'),
    )
  })

  it('allows no second unpromoted pawn on a file', () => {
    const g = playAll(newGame(), '2g2f 8c8d 2f2e 8d8e 2e2d 2c2d 2h2d 3a3b')
    expect(dropsOf(g, 'pawn')).toEqual(sorted(['2c', '2e', '2f', '2g', '2h']))
  })

  it('does not count a tokin, nor the opponent’s pawns', () => {
    const g = game('8k/9/4+P4/9/9/9/PPPP1PPPP/9/K8', 'b', 'P', 'gote')
    expect(dropsOf(g, 'pawn')).toEqual(
      sorted(['5b', '5d', '5e', '5f', '5g', '5h', '5i']),
    )
  })

  it('allows no pawn or lance on the last rank, no knight on the last two', () => {
    const g = game('8k/9/9/9/9/9/9/9/K8', 'b', 'PLN', 'gote')
    const ranks = (kind: HandKind) => new Set(dropsOf(g, kind).map((s) => s[1]))
    expect(ranks('pawn').has('a')).toBe(false)
    expect(ranks('pawn').has('b')).toBe(true)
    expect(ranks('lance').has('a')).toBe(false)
    expect(ranks('lance').has('b')).toBe(true)
    expect(ranks('knight').has('a')).toBe(false)
    expect(ranks('knight').has('b')).toBe(false)
    expect(ranks('knight').has('c')).toBe(true)
  })

  it('applies the last-rank rules to Gote from the other side', () => {
    const g = game('K8/9/9/9/9/9/9/9/8k', 'w', 'pln', 'sente')
    expect(dropsOf(g, 'pawn').some((s) => s[1] === 'i')).toBe(false)
    expect(dropsOf(g, 'knight').some((s) => s[1] === 'h')).toBe(false)
    expect(dropsOf(g, 'knight').some((s) => s[1] === 'g')).toBe(true)
  })

  it('allows a pawn drop that checks but leaves an escape', () => {
    const g = game('8k/9/8G/9/9/9/9/9/K8', 'b', '-', 'sente')
    const after = play(g, parseMove('P*1b'))
    expect(after).not.toBe(g)
    expect(after.status).toEqual({ kind: 'in-progress', check: true })
  })

  it('forbids a pawn drop that checkmates', () => {
    const g = game(...NO_PAWN_MATE)
    const targets = dropsOf(g, 'pawn')
    expect(targets).not.toContain('1b')
    expect(targets).toEqual(expect.arrayContaining(['1d', '1e', '1i']))
    expect(play(g, parseMove('P*1b'))).toBe(g)
  })

  it('allows a pawn moved on the board to checkmate', () => {
    const g = game('7lk/9/7GP/9/9/9/9/9/K8', 'b', '-', 'sente')
    const after = play(g, parseMove('1c1b'))
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'checkmate',
    })
  })

  it('allows any other piece dropped to checkmate', () => {
    const after = play(game(...NO_PAWN_MATE), parseMove('G*1b'))
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'checkmate',
    })
  })
})

describe('check and the end of the game', () => {
  it('lets a pinned piece move only along the line of attack', () => {
    const g = game('4r3k/9/9/9/9/9/9/4S4/4K4', 'b', '-', 'gote')
    expect(targetsOf(g, '5h')).toEqual(['5g'])
  })

  it('allows only moves that answer check, drops that block included', () => {
    const g = game(...BLOCK)
    expect(inCheck(g.position)).toBe(true)
    expect(g.status).toEqual({ kind: 'in-progress', check: true })
    expect(targetsOf(g, '9g')).toEqual([])
    expect(dropsOf(g, 'pawn')).toEqual(
      sorted(['5b', '5c', '5d', '5e', '5f', '5g', '5h']),
    )
    expect(dropsOf(g, 'knight')).toEqual(
      sorted(['5c', '5d', '5e', '5f', '5g', '5h']),
    )
  })

  it('ends on checkmate and names the winner', () => {
    const after = play(game(...HEAD_GOLD), parseMove('G*5b'))
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'checkmate',
    })
    expect(after.legal).toEqual([])
  })

  it('makes a player with no legal move lose, even out of check', () => {
    const g = game('8k/9/6SG1/9/9/9/9/9/K8', 'b', '-', 'sente')
    const after = play(g, parseMove('3c3b'))
    expect(inCheck(after.position)).toBe(false)
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'no-moves',
    })
  })

  it('refuses any move once the game is over', () => {
    const over = play(game(...HEAD_GOLD), parseMove('G*5b'))
    expect(play(over, parseMove('5i5h'))).toBe(over)
  })

  it('refuses a move by the side not to move', () => {
    const g = newGame()
    expect(play(g, parseMove('3c3d'))).toBe(g)
  })
})

describe('repetition and the move limit', () => {
  const SHUFFLE = '2h3h 8b7b 3h2h 7b8b'

  it('draws on the fourth occurrence of a position, not the third', () => {
    const third = playAll(newGame(), `${SHUFFLE} ${SHUFFLE}`)
    expect(third.status.kind).toBe('in-progress')
    const almost = playAll(third, '2h3h 8b7b 3h2h')
    expect(almost.status.kind).toBe('in-progress')
    const fourth = playAll(almost, '7b8b')
    expect(fourth.status).toEqual({ kind: 'draw', reason: 'repetition' })
  })

  it('makes the side that checked on every move lose', () => {
    const PERPETUAL = '1a2a 1c2c 2a1a 2c1c'
    const start = game('6l1k/9/8+R/9/9/9/9/9/K8', 'w', '-', 'sente')
    const before = playAll(start, `${PERPETUAL} ${PERPETUAL} 1a2a 1c2c 2a1a`)
    expect(before.status.kind).toBe('in-progress')
    const after = play(before, parseMove('2c1c'))
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'gote',
      reason: 'perpetual-check',
    })
  })

  /** `g` as if MOVE_LIMIT - 1 moves (none repeating) had led to it. */
  function nearTheLimit(g: Game): Game {
    const padding = Array.from({ length: MOVE_LIMIT - 1 }, (_, i) => `pad${i}`)
    return {
      ...g,
      history: [...padding, g.history[0]],
      checks: [...padding.map(() => false), g.checks[0]],
    }
  }

  it('draws at the move limit', () => {
    const g = nearTheLimit(newGame())
    expect(plies(g)).toBe(MOVE_LIMIT - 1)
    const after = play(g, parseMove('7g7f'))
    expect(after.status).toEqual({ kind: 'draw', reason: 'move-limit' })
    expect(after.legal).toEqual([])
  })

  it('is not reached before the limit', () => {
    const g = playAll(newGame(), '7g7f 3c3d 2g2f')
    expect(g.status.kind).toBe('in-progress')
    expect(plies(g)).toBe(3)
  })

  it('counts a checkmate on the last move as a win', () => {
    const padded = nearTheLimit(game(...HEAD_GOLD))
    const after = play(padded, parseMove('G*5b'))
    expect(plies(after)).toBe(MOVE_LIMIT)
    expect(after.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'checkmate',
    })
  })
})
