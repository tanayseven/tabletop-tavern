import { other, type Player } from '../shared/grid3'

export { other }
export type { Player } from '../shared/grid3'

/** Boxes along one side. The board is always square. */
export type BoardSize = 3 | 4 | 5

export const LETTERS = 'ABCDEFGH'

/**
 * One gap between neighbouring dots. `row`/`col` are the dot the line starts
 * from (its left or top end), counted from the top-left dot.
 */
export interface LineInfo {
  readonly horizontal: boolean
  readonly row: number
  readonly col: number
  /** The one or two boxes this line is a side of. */
  readonly boxes: readonly number[]
  /** Its two dots, for example "A1–B1". */
  readonly name: string
}

/**
 * Everything about a board that never changes during a game: which lines
 * exist and which boxes they bound. Built once per size and shared.
 *
 * Lines are numbered horizontals first, row by row, then verticals row by row.
 * Boxes are numbered row by row from the top left.
 */
export interface Geometry {
  readonly size: BoardSize
  readonly lines: readonly LineInfo[]
  /** The four lines around each box. */
  readonly boxLines: readonly (readonly number[])[]
}

/** The index of the horizontal line from dot (row, col) to (row, col + 1). */
export function horizontal(size: number, row: number, col: number): number {
  return row * size + col
}

/** The index of the vertical line from dot (row, col) to (row + 1, col). */
export function vertical(size: number, row: number, col: number): number {
  return (size + 1) * size + row * (size + 1) + col
}

function dotName(row: number, col: number): string {
  return `${LETTERS[col]}${row + 1}`
}

/** A box is named by its top-left dot. */
export function boxName(size: number, box: number): string {
  return dotName(Math.floor(box / size), box % size)
}

function build(size: BoardSize): Geometry {
  const lines: LineInfo[] = []
  const boxLines: number[][] = Array.from({ length: size * size }, () => [])
  const add = (horizontalLine: boolean, row: number, col: number) => {
    const boxes = horizontalLine
      ? [
          row > 0 ? (row - 1) * size + col : -1,
          row < size ? row * size + col : -1,
        ]
      : [
          col > 0 ? row * size + col - 1 : -1,
          col < size ? row * size + col : -1,
        ]
    const kept = boxes.filter((b) => b >= 0)
    for (const b of kept) boxLines[b].push(lines.length)
    const end = horizontalLine ? dotName(row, col + 1) : dotName(row + 1, col)
    lines.push({
      horizontal: horizontalLine,
      row,
      col,
      boxes: kept,
      name: `${dotName(row, col)}–${end}`,
    })
  }
  for (let r = 0; r <= size; r++) for (let c = 0; c < size; c++) add(true, r, c)
  for (let r = 0; r < size; r++)
    for (let c = 0; c <= size; c++) add(false, r, c)
  return { size, lines, boxLines }
}

const GEOMETRIES = new Map<BoardSize, Geometry>()

export function geometryOf(size: BoardSize): Geometry {
  let geometry = GEOMETRIES.get(size)
  if (!geometry) {
    geometry = build(size)
    GEOMETRIES.set(size, geometry)
  }
  return geometry
}

/**
 * The index of a line from its name, in either direction and with either a
 * hyphen or an en dash: "A1-B1", "B1–A1". `undefined` if no such line exists.
 */
export function lineByName(size: BoardSize, name: string): number | undefined {
  const [a, b] = name.split(/[-–]/)
  const lines = geometryOf(size).lines
  const index = lines.findIndex(
    (l) => l.name === `${a}–${b}` || l.name === `${b}–${a}`,
  )
  return index < 0 ? undefined : index
}

export interface Game {
  readonly size: BoardSize
  readonly drawn: readonly boolean[]
  readonly owners: readonly (Player | null)[]
  /** Whose line it is. Stays put after a line that completes a box. */
  readonly turn: Player
  /** The mark the toss winner chose. Kept so Play Again can reuse it. */
  readonly startingPlayer: Player
  /** The line drawn most recently, highlighted and named on screen. */
  readonly last: number | null
  /** How many boxes `last` completed: 0, 1 or 2. */
  readonly lastClaimed: number
}

export type Status =
  { kind: 'in-progress' } | { kind: 'won'; winner: Player } | { kind: 'draw' }

/** A fresh board with no lines drawn, where `startingPlayer` draws first. */
export function emptyGame(
  size: BoardSize = 4,
  startingPlayer: Player = 'X',
): Game {
  const geometry = geometryOf(size)
  return {
    size,
    drawn: Array<boolean>(geometry.lines.length).fill(false),
    owners: Array<Player | null>(size * size).fill(null),
    turn: startingPlayer,
    startingPlayer,
    last: null,
    lastClaimed: 0,
  }
}

/** How many of `box`'s four sides are drawn. */
export function sidesDrawn(game: Game, box: number): number {
  return geometryOf(game.size).boxLines[box].filter((l) => game.drawn[l]).length
}

export function openLines(game: Game): number[] {
  const open: number[] = []
  game.drawn.forEach((d, i) => {
    if (!d) open.push(i)
  })
  return open
}

export function scores(game: Game): Record<Player, number> {
  const result = { X: 0, O: 0 }
  for (const owner of game.owners) if (owner) result[owner] += 1
  return result
}

export function status(game: Game): Status {
  if (game.drawn.some((d) => !d)) return { kind: 'in-progress' }
  const { X, O } = scores(game)
  if (X === O) return { kind: 'draw' }
  return { kind: 'won', winner: X > O ? 'X' : 'O' }
}

/**
 * Returns the game after whoever's turn it is draws `line`. Completing a box
 * claims it and keeps the turn — however many boxes the line completed, it
 * earns only the one extra line. Returns the *same* game if the line is
 * already drawn, doesn't exist, or the game is over, so callers can detect a
 * no-op without duplicating the guards.
 */
export function draw(game: Game, line: number): Game {
  if (line < 0 || line >= game.drawn.length || game.drawn[line]) return game

  const drawn = [...game.drawn]
  drawn[line] = true
  const owners = [...game.owners]
  const geometry = geometryOf(game.size)
  let claimed = 0
  for (const box of geometry.lines[line].boxes) {
    if (geometry.boxLines[box].every((l) => drawn[l])) {
      owners[box] = game.turn
      claimed += 1
    }
  }
  return {
    ...game,
    drawn,
    owners,
    turn: claimed > 0 ? game.turn : other(game.turn),
    last: line,
    lastClaimed: claimed,
  }
}

/**
 * Builds a position directly, for tests and fixtures: `drawn` lines by index
 * and the owner of every completed box. Throws if a completed box is given no
 * owner, or an owner is given for a box that isn't complete, so a fixture
 * can't describe a position the rules could never reach.
 */
export function gameOf(spec: {
  size: BoardSize
  drawn: readonly number[]
  owners?: Readonly<Record<number, Player>>
  turn?: Player
}): Game {
  const base = emptyGame(spec.size, spec.turn ?? 'X')
  const drawn = [...base.drawn]
  for (const line of spec.drawn) drawn[line] = true
  const geometry = geometryOf(spec.size)
  const owners = base.owners.map((_, box) => {
    const complete = geometry.boxLines[box].every((l) => drawn[l])
    const owner = spec.owners?.[box] ?? null
    if (complete && owner === null) {
      throw new Error(`box ${boxName(spec.size, box)} is complete but unowned`)
    }
    if (!complete && owner !== null) {
      throw new Error(`box ${boxName(spec.size, box)} is owned but incomplete`)
    }
    return owner
  })
  return { ...base, drawn, owners }
}
