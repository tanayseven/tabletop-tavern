import { describe, expect, it } from 'vitest'
import {
  LINED_UP,
  onLine,
  parked,
  QUEEN_ON_SPOT,
  TOP_LEFT,
  TOP_RIGHT,
} from './fixtures'
import {
  advance,
  angleTo,
  aimDirection,
  BASE_Y,
  canPlace,
  canStrike,
  CENTRE,
  COIN_RADIUS,
  formation,
  gameOf,
  newMatch,
  nextBoard,
  onBoard,
  POCKETS,
  runToRest,
  strike,
  X_MAX,
  X_MIN,
  type Game,
  type Shot,
  type StrokeEvent,
} from './game'

/** The doc's "straight" shot: from x 200 at the lined-up coin, gently. */
const STRAIGHT: Shot = {
  x: 200,
  angle: Math.round(angleTo(0, 200, LINED_UP[0], LINED_UP[1]) * 10) / 10,
  power: 30,
}
const BREAK: Shot = { x: CENTRE, angle: 0, power: 100 }
/** Straight up the board from the left, gently enough to touch nothing. */
const MISS: Shot = { x: 200, angle: 0, power: 10 }
const INTO_TOP_LEFT: Shot = {
  x: 200,
  angle:
    Math.round(
      angleTo(0, 200, POCKETS[TOP_LEFT][0], POCKETS[TOP_LEFT][1]) * 10,
    ) / 10,
  power: 40,
}

function play(game: Game, shot: Shot): Game {
  const struck = strike(game, shot)
  expect(struck).not.toBe(game)
  return runToRest(struck)
}

function events(game: Game): StrokeEvent['kind'][] {
  return game.last?.events.map((e) => e.kind) ?? []
}

function near(game: Game, kind: string) {
  return game.pieces.filter((p) => p.kind === kind)
}

describe('setting up', () => {
  it('sets out the queen, six coins round it and twelve outside', () => {
    const pieces = formation()
    expect(pieces).toHaveLength(19)
    expect(pieces[0]).toMatchObject({ kind: 'Q', x: CENTRE, y: CENTRE })
    const dist = (p: { x: number; y: number }) =>
      Math.hypot(p.x - CENTRE, p.y - CENTRE)
    const inner = pieces.filter((p) => p.kind !== 'Q' && dist(p) < 40)
    expect(inner).toHaveLength(6)
    // Alternating round the ring.
    const byAngle = [...inner].sort(
      (a, b) =>
        Math.atan2(a.y - CENTRE, a.x - CENTRE) -
        Math.atan2(b.y - CENTRE, b.x - CENTRE),
    )
    for (let i = 0; i < 6; i++) {
      expect(byAngle[i].kind).not.toBe(byAngle[(i + 1) % 6].kind)
    }
    expect(pieces.filter((p) => p.kind === 'W')).toHaveLength(9)
    expect(pieces.filter((p) => p.kind === 'B')).toHaveLength(9)
  })

  it('forms a Y of whites with one arm pointing at Player 1', () => {
    const whites = formation().filter((p) => p.kind === 'W')
    // The arm straight down: two whites directly below the queen.
    const down = whites.filter(
      (p) => Math.abs(p.x - CENTRE) < 0.01 && p.y > CENTRE,
    )
    expect(down).toHaveLength(2)
  })

  it('has no two pieces overlapping', () => {
    const pieces = formation()
    for (let i = 0; i < pieces.length; i++) {
      for (let j = i + 1; j < pieces.length; j++) {
        const d = Math.hypot(
          pieces[i].x - pieces[j].x,
          pieces[i].y - pieces[j].y,
        )
        expect(d).toBeGreaterThanOrEqual(2 * COIN_RADIUS)
      }
    }
  })

  it('gives White and the break to whoever broke first', () => {
    const game = newMatch(1)
    expect(game.turn).toBe(1)
    expect(game.colour).toEqual(['B', 'W'])
    expect(game.breakDone).toBe(false)
  })
})

describe('placing and aiming', () => {
  it('allows the striker only between the end circles', () => {
    const game = newMatch()
    expect(canPlace(game, X_MIN)).toBe(true)
    expect(canPlace(game, X_MAX)).toBe(true)
    expect(canPlace(game, X_MIN - 1)).toBe(false)
    expect(canPlace(game, X_MAX + 1)).toBe(false)
  })

  it('refuses a striker overlapping a coin until it is moved clear', () => {
    const game = gameOf({
      pieces: [['W', 370, 622], ...parked(7, 9), QUEEN_ON_SPOT],
    })
    expect(canPlace(game, 370)).toBe(false)
    expect(canStrike(game, { x: 370, angle: 0, power: 40 })).toBe(false)
    expect(strike(game, { x: 370, angle: 0, power: 40 })).toBe(game)
    // Clear once the two centres are a coin plus a striker apart.
    expect(canPlace(game, 406)).toBe(false)
    expect(canPlace(game, 407)).toBe(true)
  })

  it('refuses aim beyond 85 degrees', () => {
    const game = newMatch()
    expect(canStrike(game, { x: CENTRE, angle: 85, power: 50 })).toBe(true)
    expect(canStrike(game, { x: CENTRE, angle: 85.1, power: 50 })).toBe(false)
    expect(canStrike(game, { x: CENTRE, angle: -90, power: 50 })).toBe(false)
  })

  it('always aims away from the striker’s own edge', () => {
    for (const angle of [-85, -30, 0, 30, 85]) {
      expect(aimDirection(0, angle)[1]).toBeLessThan(0)
      expect(aimDirection(1, angle)[1]).toBeGreaterThan(0)
    }
  })
})

describe('the break', () => {
  it('uses an attempt for a miss, and passes after three', () => {
    let game = newMatch()
    const sideways: Shot = { x: X_MAX, angle: 85, power: 8 }
    game = play(game, sideways)
    expect(events(game)).toEqual(['break-miss'])
    expect(game.turn).toBe(0)
    game = play(game, sideways)
    expect(game.breakAttempts).toBe(2)
    game = play(game, sideways)
    expect(events(game)).toEqual(['break-passed'])
    expect(game.turn).toBe(1)
    expect(game.breakDone).toBe(false)
    expect(game.breakAttempts).toBe(0)
    // Colours do not change.
    expect(game.colour).toEqual(['W', 'B'])
  })

  it('ends when the striker touches the pack', () => {
    const game = play(newMatch(), BREAK)
    expect(game.breakDone).toBe(true)
    expect(events(game)).not.toContain('break-miss')
  })

  it('passes the break on a pocketed striker, with a penalty owed', () => {
    const game = play(newMatch(), INTO_TOP_LEFT)
    expect(game.last?.striker).toBe(true)
    expect(events(game)).toEqual([
      'striker-foul',
      'penalty-owed',
      'break-passed',
    ])
    expect(game.turn).toBe(1)
    expect(game.due).toEqual([1, 0])
    expect(game.breakDone).toBe(false)
  })
})

describe('movement', () => {
  it('bounces the striker off a cushion, mirrored and slower', () => {
    let game = strike(gameOf({ pieces: [...parked(6, 9), QUEEN_ON_SPOT] }), {
      x: 450,
      angle: 50,
      power: 20,
    })
    const before = game.pieces.find((p) => p.kind === 'S')!
    let striker = before
    while (game.stroke && striker.vx > 0) {
      game = advance(game)
      striker = game.pieces.find((p) => p.kind === 'S') ?? striker
    }
    expect(striker.vx).toBeLessThan(0)
    // Still heading up the board, more slowly, and closer to the cushion.
    expect(striker.vy).toBeLessThan(0)
    expect(Math.hypot(striker.vx, striker.vy)).toBeLessThan(
      Math.hypot(before.vx, before.vy),
    )
    expect(Math.abs(striker.vx / striker.vy)).toBeLessThan(
      Math.abs(before.vx / before.vy),
    )
    game = runToRest(game)
    expect(game.last).toMatchObject({ own: 0, opponent: 0, striker: false })
    expect(game.turn).toBe(1)
  })

  it('drops a coin one frame from a pocket after exactly one frame', () => {
    const game = gameOf({
      pieces: [
        ['W', 40, 40, -1200, -1200],
        ['S', 300, 400],
        ...parked(7, 9),
        QUEEN_ON_SPOT,
      ],
      stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
    })
    const after = advance(game)
    expect(after.stroke).toBeNull()
    expect(onBoard(after, 'W')).toBe(7)
    expect(after.last).toMatchObject({ own: 1 })
    expect(after.turn).toBe(0)
  })

  it('ends the same stroke from the same position the same way', () => {
    const a = play(newMatch(), BREAK)
    const b = play(newMatch(), BREAK)
    expect(a.pieces).toEqual(b.pieces)
    expect(a.last).toEqual(b.last)
  })

  it('ends the same way frame by frame as all at once', () => {
    let stepped = strike(newMatch(), BREAK)
    while (stepped.stroke) stepped = advance(stepped)
    expect(stepped.pieces).toEqual(play(newMatch(), BREAK).pieces)
  })

  it('takes no new stroke while pieces are moving', () => {
    const moving = strike(newMatch(), BREAK)
    expect(canStrike(moving, BREAK)).toBe(false)
    expect(strike(moving, BREAK)).toBe(moving)
  })
})

describe('pocketing and turns', () => {
  it('earns another stroke for your own coin', () => {
    const game = play(
      gameOf({ pieces: [['W', ...LINED_UP], ...parked(7, 9), QUEEN_ON_SPOT] }),
      STRAIGHT,
    )
    expect(game.last).toMatchObject({ own: 1, opponent: 0 })
    expect(onBoard(game, 'W')).toBe(7)
    expect(game.turn).toBe(0)
  })

  it('passes the turn when nothing is pocketed', () => {
    const game = play(
      gameOf({ pieces: [['W', 200, 420], ...parked(7, 9), QUEEN_ON_SPOT] }),
      { x: 200, angle: 0, power: 20 },
    )
    expect(game.last).toMatchObject({ own: 0, opponent: 0 })
    expect(game.turn).toBe(1)
  })

  it('leaves an opponent’s coin down for them and passes the turn', () => {
    const game = play(
      gameOf({ pieces: [['B', ...LINED_UP], ...parked(8, 8), QUEEN_ON_SPOT] }),
      STRAIGHT,
    )
    expect(game.last).toMatchObject({ own: 0, opponent: 1 })
    expect(onBoard(game, 'B')).toBe(8)
    expect(game.turn).toBe(1)
  })

  it('leaves both down for your own and an opponent’s coin', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['W', 45, 45, -900, -900],
          ['B', 695, 45, 900, -900],
          ['S', 600, 400],
          ...parked(7, 8),
          QUEEN_ON_SPOT,
        ],
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(onBoard(game, 'W')).toBe(7)
    expect(onBoard(game, 'B')).toBe(8)
    expect(game.turn).toBe(0)
  })
})

describe('the queen', () => {
  it('comes back if pocketed before any of your own coins', () => {
    const game = play(
      gameOf({ pieces: [['Q', ...LINED_UP], ...parked(9, 9)] }),
      STRAIGHT,
    )
    expect(events(game)).toEqual(['queen-returned'])
    expect(near(game, 'Q')[0]).toMatchObject({ x: CENTRE, y: CENTRE })
    expect(game.turn).toBe(1)
  })

  it('stays down when covered with the next stroke', () => {
    let game = gameOf({
      pieces: [
        ['Q', ...LINED_UP],
        ['W', ...onLine(0, 540, TOP_RIGHT, 300)],
        ...parked(5, 9),
      ],
    })
    game = play(game, STRAIGHT)
    expect(events(game)).toEqual(['queen-pending'])
    expect(game.queen).toEqual({ state: 'pending', by: 0 })
    expect(game.turn).toBe(0)

    const [tx, ty] = onLine(0, 540, TOP_RIGHT, 300)
    game = play(game, {
      x: 540,
      angle: Math.round(angleTo(0, 540, tx, ty) * 10) / 10,
      power: 30,
    })
    expect(events(game)).toEqual(['queen-covered'])
    expect(game.queen).toEqual({ state: 'covered', by: 0 })
    expect(game.turn).toBe(0)
  })

  it('comes back and passes the turn if not covered', () => {
    const game = play(
      gameOf({
        pieces: parked(6, 9),
        queen: { state: 'pending', by: 0 },
      }),
      MISS,
    )
    expect(events(game)).toEqual(['queen-returned'])
    expect(game.queen).toEqual({ state: 'board' })
    expect(near(game, 'Q')[0]).toMatchObject({ x: CENTRE, y: CENTRE })
    expect(game.turn).toBe(1)
  })

  it('is covered at once alongside your own coin', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['Q', 45, 45, -900, -900],
          ['W', 695, 45, 900, -900],
          ['S', 600, 400],
          ...parked(4, 9),
        ],
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(game.last?.events).toContainEqual({
      kind: 'queen-covered',
      atOnce: true,
    })
    expect(game.queen).toEqual({ state: 'covered', by: 0 })
    expect(game.turn).toBe(0)
  })

  it('returns touching a coin on the centre spot, directly above it', () => {
    const game = play(
      gameOf({
        pieces: [['B', CENTRE, CENTRE], ...parked(6, 8)],
        queen: { state: 'pending', by: 0 },
      }),
      MISS,
    )
    const queen = near(game, 'Q')[0]
    expect(queen.x).toBeCloseTo(CENTRE, 0)
    expect(queen.y).toBeLessThan(CENTRE)
    expect(CENTRE - queen.y).toBeGreaterThanOrEqual(2 * COIN_RADIUS)
    expect(CENTRE - queen.y).toBeLessThan(2 * COIN_RADIUS + 2)
  })
})

describe('fouls and penalties', () => {
  it('returns a pocketed coin for a pocketed striker and passes the turn', () => {
    const game = play(
      gameOf({ pieces: [...parked(6, 9), QUEEN_ON_SPOT] }),
      INTO_TOP_LEFT,
    )
    expect(events(game)).toEqual(['striker-foul', 'penalty-paid'])
    expect(onBoard(game, 'W')).toBe(7)
    expect(game.turn).toBe(1)
  })

  it('returns your coin pocketed with the striker, and a penalty coin', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['S', 45, 45, -900, -900],
          ['W', 695, 45, 900, -900],
          ...parked(5, 9),
          QUEEN_ON_SPOT,
        ],
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(events(game)).toEqual([
      'striker-foul',
      'own-returned',
      'penalty-paid',
    ])
    expect(onBoard(game, 'W')).toBe(7)
    expect(game.turn).toBe(1)
  })

  it('leaves a penalty owed when there is nothing to pay with', () => {
    const game = play(
      gameOf({ pieces: [...parked(9, 9), QUEEN_ON_SPOT] }),
      INTO_TOP_LEFT,
    )
    expect(events(game)).toEqual(['striker-foul', 'penalty-owed'])
    expect(game.due).toEqual([1, 0])
    expect(game.turn).toBe(1)
  })

  it('takes an owed penalty from the next coin, and you strike again', () => {
    const game = play(
      gameOf({
        pieces: [['W', ...LINED_UP], ...parked(8, 9), QUEEN_ON_SPOT],
        due: [1, 0],
      }),
      STRAIGHT,
    )
    expect(events(game)).toEqual(['debt-paid'])
    expect(game.due).toEqual([0, 0])
    expect(onBoard(game, 'W')).toBe(9)
    expect(game.turn).toBe(0)
  })

  it('returns your last coin and a penalty if the queen is uncovered', () => {
    const game = play(
      gameOf({ pieces: [['W', ...LINED_UP], ...parked(0, 9), QUEEN_ON_SPOT] }),
      STRAIGHT,
    )
    expect(events(game)).toEqual(['last-coin-foul'])
    expect(onBoard(game, 'W')).toBe(2)
    expect(game.turn).toBe(1)
    expect(game.boardOver).toBeNull()
  })

  it('returns a queen waiting to be covered on a striker foul', () => {
    const game = runToRest(
      gameOf({
        pieces: [['S', 45, 45, -900, -900], ...parked(6, 9)],
        queen: { state: 'pending', by: 0 },
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(events(game)).toEqual([
      'striker-foul',
      'queen-returned',
      'penalty-paid',
    ])
    expect(game.queen).toEqual({ state: 'board' })
    expect(near(game, 'Q')[0]).toMatchObject({ x: CENTRE, y: CENTRE })
    expect(onBoard(game, 'W')).toBe(7)
    expect(game.turn).toBe(1)
  })

  it('returns the queen pocketed alongside the striker, with no cover', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['S', 45, 45, -900, -900],
          ['Q', 695, 45, 900, -900],
          ...parked(6, 9),
        ],
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(events(game)).toContain('queen-returned')
    expect(game.queen).toEqual({ state: 'board' })
    expect(onBoard(game, 'Q')).toBe(1)
    expect(game.turn).toBe(1)
  })

  it('loses you the board for your opponent’s last coin even on a striker foul', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['S', 45, 45, -900, -900],
          ['B', 695, 45, 900, -900],
          ...parked(5, 0),
          QUEEN_ON_SPOT,
        ],
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(events(game)).toEqual(['opponent-last-coin', 'board-won'])
    expect(game.boardOver).toEqual({ winner: 1, points: 8 })
  })

  it('loses you the board for your opponent’s last coin alongside your own', () => {
    const game = runToRest(
      gameOf({
        pieces: [
          ['W', 45, 45, -900, -900],
          ['B', 695, 45, 900, -900],
          ['S', 600, 400],
        ],
        queen: { state: 'covered', by: 0 },
        stroke: { seat: 0, pocketed: [], touched: true, frames: 0 },
      }),
    )
    expect(events(game)).toEqual(['opponent-last-coin', 'board-won'])
    // No whites left, and no queen points: the loser had covered it.
    expect(game.boardOver).toEqual({ winner: 1, points: 0 })
  })

  it('loses you the board for pocketing your opponent’s last coin', () => {
    const game = play(
      gameOf({ pieces: [['B', ...LINED_UP], ...parked(5, 0), QUEEN_ON_SPOT] }),
      STRAIGHT,
    )
    expect(events(game)).toEqual(['opponent-last-coin', 'board-won'])
    // Five whites left, plus three for the uncovered queen.
    expect(game.boardOver).toEqual({ winner: 1, points: 8 })
    expect(game.scores).toEqual([0, 8])
  })
})

describe('winning a board and the match', () => {
  const lastWhite = (extra: Omit<Partial<Game>, 'pieces'> = {}, blacks = 4) =>
    gameOf({
      pieces: [['W', ...LINED_UP], ...parked(0, blacks)],
      queen: { state: 'covered', by: 0 },
      ...extra,
    })

  it('scores the coins left plus three when you covered the queen', () => {
    const game = play(lastWhite(), STRAIGHT)
    expect(game.boardOver).toEqual({ winner: 0, points: 7 })
    expect(game.scores).toEqual([7, 0])
    expect(game.matchOver).toBeNull()
  })

  it('scores only the coins left when your opponent covered the queen', () => {
    const game = play(
      lastWhite({ queen: { state: 'covered', by: 1 } }),
      STRAIGHT,
    )
    expect(game.boardOver).toEqual({ winner: 0, points: 4 })
  })

  it('stops counting the queen once your score is 22', () => {
    const game = play(lastWhite({ boardNo: 5, scores: [22, 10] }, 2), STRAIGHT)
    expect(game.boardOver?.points).toBe(2)
    expect(game.scores).toEqual([24, 10])
  })

  it('wins the match on reaching 25', () => {
    const game = play(
      lastWhite(
        { boardNo: 5, scores: [20, 12], queen: { state: 'covered', by: 1 } },
        5,
      ),
      STRAIGHT,
    )
    expect(game.scores).toEqual([25, 12])
    expect(game.matchOver).toEqual({ winner: 0, afterEight: false })
    expect(nextBoard(game)).toBe(game)
  })

  const eighth = (whitesLeft: number) =>
    gameOf({
      boardNo: 8,
      scores: [10, 12],
      colour: ['B', 'W'],
      pieces: [['B', ...LINED_UP], ...parked(whitesLeft, 0)],
      queen: { state: 'covered', by: 1 },
      turn: 0,
    })

  it('gives the match to the higher score after eight boards', () => {
    const game = play(eighth(1), STRAIGHT)
    expect(game.scores).toEqual([11, 12])
    expect(game.matchOver).toEqual({ winner: 1, afterEight: true })
  })

  it('plays one deciding board when level after eight', () => {
    let game = play(eighth(2), STRAIGHT)
    expect(game.scores).toEqual([12, 12])
    expect(game.matchOver).toBeNull()
    expect(events(game)).toContain('deciding-board')

    game = nextBoard(game)
    expect(game.boardNo).toBe(9)
    // Player 1 broke board 1, so breaks the odd boards as White.
    expect(game.turn).toBe(0)
    expect(game.colour).toEqual(['W', 'B'])
  })

  it('gives the deciding board to whoever wins it', () => {
    const game = play(
      lastWhite(
        { boardNo: 9, scores: [12, 12], queen: { state: 'covered', by: 1 } },
        1,
      ),
      STRAIGHT,
    )
    expect(game.matchOver).toEqual({ winner: 0, afterEight: false })
  })

  it('sets out a new pack on the next board, the break to the other player', () => {
    let game = play(lastWhite(), STRAIGHT)
    game = nextBoard(game)
    expect(game.boardNo).toBe(2)
    expect(game.pieces).toHaveLength(19)
    expect(game.turn).toBe(1)
    expect(game.colour).toEqual(['B', 'W'])
    expect(game.scores).toEqual([7, 0])
    expect(game.breakDone).toBe(false)
    expect(game.boardOver).toBeNull()
  })

  it('cannot move to the next board mid-board', () => {
    const game = newMatch()
    expect(nextBoard(game)).toBe(game)
  })
})

describe('the baseline', () => {
  it('puts the striker on the striker’s own baseline', () => {
    const struck = strike(newMatch(1), BREAK)
    expect(struck.pieces.find((p) => p.kind === 'S')?.y).toBe(BASE_Y[1])
  })
})
