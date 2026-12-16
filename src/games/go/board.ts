/**
 * The board level of Go: geometry, chains, placing a stone, and area counting.
 *
 * Nothing here knows about turns, passes or history — that is `game.ts`. A
 * board is a bare `Point[]` read row by row from the top-left, so the same
 * functions serve the real game, the computer's random play-outs and the
 * tests alike.
 */

export type Stone = 'black' | 'white'
export type Point = Stone | null

/** The two sizes the first version offers. 19x19 is out of scope. */
export type Size = 9 | 13
export const SIZES: readonly Size[] = [9, 13]

/** White's compensation for moving second. The half point rules out draws. */
export const KOMI = 7.5

export const STONE_NAME: Record<Stone, string> = {
  black: 'Black',
  white: 'White',
}

export function other(stone: Stone): Stone {
  return stone === 'black' ? 'white' : 'black'
}

export function emptyPoints(size: Size): Point[] {
  return Array<Point>(size * size).fill(null)
}

const NEIGHBOURS = new Map<number, readonly (readonly number[])[]>()

/** The points joined to each point along the lines; cached per size. */
export function neighbours(size: number): readonly (readonly number[])[] {
  const cached = NEIGHBOURS.get(size)
  if (cached) return cached
  const all: number[][] = []
  for (let i = 0; i < size * size; i++) {
    const row = Math.floor(i / size)
    const col = i % size
    const near: number[] = []
    if (row > 0) near.push(i - size)
    if (row < size - 1) near.push(i + size)
    if (col > 0) near.push(i - 1)
    if (col < size - 1) near.push(i + 1)
    all.push(near)
  }
  NEIGHBOURS.set(size, all)
  return all
}

/** Column letters as on a real board: the letter I is skipped. */
const LETTERS = 'ABCDEFGHJKLMNOPQRST'

export function columnLetters(size: Size): string {
  return LETTERS.slice(0, size)
}

/** "E5"-style name: columns lettered from the left, rows from 1 at the bottom. */
export function coordinate(size: number, index: number): string {
  return `${LETTERS[index % size]}${size - Math.floor(index / size)}`
}

/** The inverse of `coordinate`; -1 for anything that is not on the board. */
export function parseCoordinate(size: number, name: string): number {
  const col = LETTERS.indexOf(name[0]?.toUpperCase() ?? '')
  const row = Number(name.slice(1))
  if (col < 0 || col >= size || !Number.isInteger(row)) return -1
  if (row < 1 || row > size) return -1
  return (size - row) * size + col
}

export function centre(size: number): number {
  return Math.floor((size * size) / 2)
}

/** The five guide dots: the centre and one near each corner. */
export function starPoints(size: Size): number[] {
  const names =
    size === 9
      ? ['C3', 'G3', 'C7', 'G7', 'E5']
      : ['D4', 'K4', 'D10', 'K10', 'G7']
  return names.map((name) => parseCoordinate(size, name))
}

/** 1 for the edge, 2 for the line inside it, and so on. */
export function lineFromEdge(size: number, index: number): number {
  const row = Math.floor(index / size)
  const col = index % size
  return Math.min(row, col, size - 1 - row, size - 1 - col) + 1
}

export interface Chain {
  readonly stones: readonly number[]
  readonly liberties: readonly number[]
}

/** The stones joined to `index` along the lines, and the empty points touching them. */
export function chainAt(
  points: readonly Point[],
  size: number,
  index: number,
): Chain {
  const near = neighbours(size)
  const colour = points[index]
  const seen = new Set([index])
  const stones = [index]
  const liberties = new Set<number>()
  for (let k = 0; k < stones.length; k++) {
    for (const j of near[stones[k]]) {
      if (points[j] === null) liberties.add(j)
      else if (points[j] === colour && !seen.has(j)) {
        seen.add(j)
        stones.push(j)
      }
    }
  }
  return { stones, liberties: [...liberties] }
}

export interface Placement {
  readonly points: readonly Point[]
  /** The opposing stones removed, from every chain the stone captured. */
  readonly captured: readonly number[]
}

/**
 * `stone` played at `index`, before any question of repetition. Captures come
 * first and the suicide check after, so a stone with no liberties of its own
 * is legal exactly when it takes some.
 */
export function placeStone(
  points: readonly Point[],
  size: number,
  index: number,
  stone: Stone,
): Placement | 'occupied' | 'suicide' {
  if (points[index] !== null) return 'occupied'
  const next = [...points]
  next[index] = stone
  const captured: number[] = []
  for (const j of neighbours(size)[index]) {
    if (next[j] !== other(stone)) continue
    const chain = chainAt(next, size, j)
    if (chain.liberties.length > 0) continue
    for (const s of chain.stones) {
      next[s] = null
      captured.push(s)
    }
  }
  if (chainAt(next, size, index).liberties.length === 0) return 'suicide'
  return { points: next, captured }
}

/** A position's identity for the no-repetition rule. */
export function positionKey(points: readonly Point[]): string {
  let key = ''
  for (const p of points) key += p === null ? '.' : p === 'black' ? 'b' : 'w'
  return key
}

export interface Count {
  /** Who each point counts for after dead stones are lifted; null for nobody. */
  readonly owner: readonly Point[]
  readonly black: number
  /** Includes komi. */
  readonly white: number
}

/**
 * Area counting: every stone left on the board, plus every empty point whose
 * region touches only one colour. Regions touching both — including the
 * shared liberties of a seki — count for nobody.
 */
export function count(
  points: readonly Point[],
  size: number,
  dead: ReadonlySet<number> = new Set(),
): Count {
  const board = points.map((p, i) => (dead.has(i) ? null : p))
  const near = neighbours(size)
  const owner: Point[] = Array<Point>(board.length).fill(null)
  const seen = new Uint8Array(board.length)

  for (let i = 0; i < board.length; i++) {
    if (board[i] !== null) {
      owner[i] = board[i]
      continue
    }
    if (seen[i]) continue
    const region = [i]
    seen[i] = 1
    let touchesBlack = false
    let touchesWhite = false
    for (let k = 0; k < region.length; k++) {
      for (const j of near[region[k]]) {
        if (board[j] === 'black') touchesBlack = true
        else if (board[j] === 'white') touchesWhite = true
        else if (!seen[j]) {
          seen[j] = 1
          region.push(j)
        }
      }
    }
    const who: Point =
      touchesBlack === touchesWhite ? null : touchesBlack ? 'black' : 'white'
    for (const p of region) owner[p] = who
  }

  let black = 0
  let white = 0
  for (const o of owner) {
    if (o === 'black') black++
    else if (o === 'white') white++
  }
  return { owner, black, white: white + KOMI }
}
