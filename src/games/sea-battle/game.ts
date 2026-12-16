import {
  around,
  CELL_COUNT,
  FLEET,
  SHIP_TYPES,
  type Fleet,
  type Ship,
  type ShipKind,
} from './fleet'

/**
 * Shooting: whose turn it is, what each shot found, sinking, the water marked
 * around a sunk ship, and the win.
 *
 * Seats rather than the shared X/O marks: seat 0 is Player 1 (the human, in
 * a game against the computer) and seat 1 is Player 2 or the computer. The
 * toss only decides which of them fires first.
 */
export type Seat = 0 | 1

export function opponent(seat: Seat): Seat {
  return seat === 0 ? 1 : 0
}

/**
 * What the shooter knows about one cell of the other side's sea. This is the
 * whole of the public record: the computer opponent reads nothing else.
 */
export type Mark = 'untried' | 'miss' | 'hit' | 'sunk' | 'water'

export type ShotKind = 'miss' | 'hit' | 'sunk' | 'won'

export interface Shot {
  readonly shooter: Seat
  readonly cell: number
  readonly kind: ShotKind
  /** Only for a sinking (and so a win): which kind of ship went down. */
  readonly sunk: ShipKind | null
}

export interface Game {
  readonly fleets: readonly [Fleet, Fleet]
  /** `marks[seat]` is `seat`'s own sea, as the other side has shot at it. */
  readonly marks: readonly [readonly Mark[], readonly Mark[]]
  readonly turn: Seat
  readonly winner: Seat | null
  /** The shot just taken, for the status line; `null` before the first. */
  readonly lastShot: Shot | null
}

export function newGame(fleets: readonly [Fleet, Fleet], first: Seat): Game {
  const untried = () => Array<Mark>(CELL_COUNT).fill('untried')
  return {
    fleets,
    marks: [untried(), untried()],
    turn: first,
    winner: null,
    lastShot: null,
  }
}

export function isOver(game: Game): boolean {
  return game.winner !== null
}

function shipAt(fleet: Fleet, cell: number): Ship | undefined {
  return fleet.find((ship) => ship.cells.includes(cell))
}

/** Whether `cell` of the other side's sea may be fired at by whoever's turn it is. */
export function canFire(game: Game, cell: number): boolean {
  if (isOver(game)) return false
  if (!(cell >= 0 && cell < CELL_COUNT)) return false
  return game.marks[opponent(game.turn)][cell] === 'untried'
}

/**
 * The game after whoever's turn it is fires at `cell` of the other side's
 * sea. Returns the *same* game if the shot doesn't count — the cell was
 * already tried, or the game is over — so the caller can tell a no-op apart
 * without repeating the guards.
 *
 * A hit or a sinking keeps the turn; a miss passes it. A sinking marks every
 * untried cell around the ship as water, since ships never touch.
 */
export function fire(game: Game, cell: number): Game {
  if (!canFire(game, cell)) return game

  const shooter = game.turn
  const target = opponent(shooter)
  const marks = [...game.marks[target]]
  const ship = shipAt(game.fleets[target], cell)

  let kind: ShotKind
  if (!ship) {
    marks[cell] = 'miss'
    kind = 'miss'
  } else {
    marks[cell] = 'hit'
    if (ship.cells.every((c) => marks[c] === 'hit')) {
      for (const c of ship.cells) marks[c] = 'sunk'
      for (const c of ship.cells) {
        for (const near of around(c)) {
          if (marks[near] === 'untried') marks[near] = 'water'
        }
      }
      const fleetGone = game.fleets[target].every((s) =>
        s.cells.every((c) => marks[c] === 'sunk'),
      )
      kind = fleetGone ? 'won' : 'sunk'
    } else {
      kind = 'hit'
    }
  }

  const allMarks: [readonly Mark[], readonly Mark[]] = [...game.marks]
  allMarks[target] = marks
  return {
    ...game,
    marks: allMarks,
    turn: kind === 'miss' ? target : shooter,
    winner: kind === 'won' ? shooter : null,
    lastShot: {
      shooter,
      cell,
      kind,
      sunk: kind === 'sunk' || kind === 'won' ? ship!.kind : null,
    },
  }
}

/** The ships of `seat`'s fleet not yet sunk. */
export function afloat(game: Game, seat: Seat): Ship[] {
  const marks = game.marks[seat]
  return game.fleets[seat].filter(
    (ship) => !ship.cells.every((c) => marks[c] === 'sunk'),
  )
}

/**
 * The kinds of ship still afloat on a sea, worked out from its marks alone —
 * what any player knows, since every sinking is announced.
 *
 * Ships never touch, so each connected patch of sunk cells is exactly one
 * ship, and its length says which kind.
 */
export function afloatKindsFromMarks(marks: readonly Mark[]): ShipKind[] {
  const remaining = [...FLEET]
  const seen = new Set<number>()
  for (let cell = 0; cell < marks.length; cell++) {
    if (marks[cell] !== 'sunk' || seen.has(cell)) continue
    let size = 0
    const queue = [cell]
    seen.add(cell)
    while (queue.length > 0) {
      const c = queue.pop()!
      size++
      for (const near of around(c)) {
        if (marks[near] === 'sunk' && !seen.has(near)) {
          seen.add(near)
          queue.push(near)
        }
      }
    }
    const index = remaining.findIndex((kind) => SHIP_TYPES[kind].size === size)
    if (index >= 0) remaining.splice(index, 1)
  }
  return remaining
}
