import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'

/**
 * The Fifteen Puzzle's rules: a four-by-four frame of fifteen numbered tiles
 * and one space, slid until they read 1 to 15 with the space bottom-right.
 *
 * Everything here is pure. A board is a flat array of sixteen cells in reading
 * order, `null` for the space, and every move returns a new game rather than
 * changing the one it was given.
 */

export const SIZE = 4
export const CELLS = SIZE * SIZE

/** A tile's number, or `null` for the space. */
export type Cell = number | null

/**
 * The shuffle depths. This game is played alone, so difficulty describes the
 * deal rather than an opponent, and it has no Very Easy: there is no
 * meaningful step below a light shuffle.
 */
export type Level = Exclude<Difficulty, 'very-easy'>

export const LEVELS: readonly (DifficultyOption & { id: Level })[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'A light shuffle: most tiles start at or near home.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'A deeper shuffle, noticeably more scrambled.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Fully scrambled: any solvable arrangement at all.',
  },
]

/**
 * Random slides away from the solved position for the two lighter levels.
 * Starting points to tune by playing; what is fixed is that each level is at
 * least as scrambled as the one before. Hard has no depth -- it is a uniform
 * shuffle over every solvable arrangement.
 */
export const SHUFFLE_SLIDES: Readonly<Record<'easy' | 'medium', number>> = {
  easy: 20,
  medium: 60,
}

export interface Game {
  readonly tiles: readonly Cell[]
  /** Counted per tile shifted, so a three-tile line slide adds three. */
  readonly moves: number
  readonly level: Level
}

export type Direction = 'left' | 'right' | 'up' | 'down'

export function levelLabel(level: Level): string {
  return LEVELS.find((option) => option.id === level)?.label ?? level
}

export function rowOf(index: number): number {
  return Math.floor(index / SIZE)
}

export function columnOf(index: number): number {
  return index % SIZE
}

/** 1 to 15 in reading order, then the space. */
export function solvedTiles(): Cell[] {
  return Array.from({ length: CELLS }, (_, i) => (i < CELLS - 1 ? i + 1 : null))
}

/**
 * Solved means reading order *and* the space bottom-right: the same fifteen
 * tiles in order with the space anywhere else is not solved.
 */
export function isSolved(tiles: readonly Cell[]): boolean {
  return tiles.every((tile, i) => tile === (i < CELLS - 1 ? i + 1 : null))
}

export function spaceIndex(tiles: readonly Cell[]): number {
  return tiles.indexOf(null)
}

/**
 * Whether sliding could ever bring this arrangement home. On an even-width
 * board that is when the tile inversions plus the space's row, counted from
 * the bottom starting at one, come to an odd number. Exactly half of all
 * arrangements fail it.
 */
export function isSolvable(tiles: readonly Cell[]): boolean {
  const numbers = tiles.filter((tile): tile is number => tile !== null)
  let inversions = 0
  for (let i = 0; i < numbers.length; i++) {
    for (let j = i + 1; j < numbers.length; j++) {
      if (numbers[i] > numbers[j]) inversions++
    }
  }
  const rowFromBottom = SIZE - rowOf(spaceIndex(tiles))
  return (inversions + rowFromBottom) % 2 === 1
}

/**
 * True when tapping `index` would move something: it holds a tile in the same
 * row or column as the space. The space itself never can.
 */
export function canSlide(tiles: readonly Cell[], index: number): boolean {
  const space = spaceIndex(tiles)
  if (index === space || tiles[index] === undefined) return false
  return rowOf(index) === rowOf(space) || columnOf(index) === columnOf(space)
}

/**
 * The board after tapping `index`, and how many tiles that shifted. A tile
 * beside the space slides into it; one further along the space's row or column
 * pushes every tile between them one step towards the space, all at once.
 * Returns the *same* array and 0 when the tap does nothing.
 */
export function slideTiles(
  tiles: readonly Cell[],
  index: number,
): { tiles: readonly Cell[]; shifted: number } {
  if (!canSlide(tiles, index)) return { tiles, shifted: 0 }

  const space = spaceIndex(tiles)
  // One step from the space towards the tapped tile, in index terms.
  const step =
    rowOf(index) === rowOf(space)
      ? Math.sign(index - space)
      : Math.sign(index - space) * SIZE

  const next = [...tiles]
  let hole = space
  while (hole !== index) {
    next[hole] = next[hole + step]
    hole += step
  }
  next[index] = null
  return { tiles: next, shifted: Math.abs(index - space) / Math.abs(step) }
}

/**
 * The game after tapping `index`. Returns the *same* game when the tap does
 * nothing -- an unslidable cell, the space, or a puzzle already solved -- so
 * callers can detect a no-op without repeating the guards.
 */
export function tap(game: Game, index: number): Game {
  if (isSolved(game.tiles)) return game
  const { tiles, shifted } = slideTiles(game.tiles, index)
  if (shifted === 0) return game
  return { ...game, tiles, moves: game.moves + shifted }
}

/**
 * The cell an arrow key moves: the tile on the opposite side of the space, so
 * that it travels in the arrow's direction. `null` when the space is against
 * that edge and there is no such tile.
 */
export function arrowTarget(
  tiles: readonly Cell[],
  direction: Direction,
): number | null {
  const space = spaceIndex(tiles)
  const row = rowOf(space)
  const column = columnOf(space)
  switch (direction) {
    case 'left':
      return column < SIZE - 1 ? space + 1 : null
    case 'right':
      return column > 0 ? space - 1 : null
    case 'up':
      return row < SIZE - 1 ? space + SIZE : null
    case 'down':
      return row > 0 ? space - SIZE : null
  }
}

/** An arrow key always moves exactly one tile, or nothing. */
export function arrow(game: Game, direction: Direction): Game {
  const target = arrowTarget(game.tiles, direction)
  return target === null ? game : tap(game, target)
}

/** The cells beside `index`, above, below, left and right. */
export function neighbours(index: number): number[] {
  const row = rowOf(index)
  const column = columnOf(index)
  const result: number[] = []
  if (row > 0) result.push(index - SIZE)
  if (row < SIZE - 1) result.push(index + SIZE)
  if (column > 0) result.push(index - 1)
  if (column < SIZE - 1) result.push(index + 1)
  return result
}

/**
 * `slides` random single-tile slides from the solved position, never sliding
 * straight back the tile just moved. Every slide is legal, so the result can
 * be solved in `slides` moves or fewer -- `path` lists the cells tapped, so a
 * test can retrace them.
 */
export function randomWalk(
  slides: number,
  rng: Rng,
): { tiles: readonly Cell[]; path: number[] } {
  let tiles: readonly Cell[] = solvedTiles()
  let previousSpace = -1
  const path: number[] = []
  for (let k = 0; k < slides; k++) {
    const space = spaceIndex(tiles)
    const options = neighbours(space).filter((n) => n !== previousSpace)
    const chosen = options[Math.floor(rng() * options.length)]
    tiles = slideTiles(tiles, chosen).tiles
    path.push(chosen)
    previousSpace = space
  }
  return { tiles, path }
}

/**
 * Every solvable arrangement equally likely. A uniform shuffle of all sixteen
 * cells lands on an unsolvable one half the time; swapping its first two tiles
 * flips that, and since the swap pairs each unsolvable arrangement with exactly
 * one solvable one, the result stays uniform.
 */
export function uniformShuffle(rng: Rng): readonly Cell[] {
  const tiles = solvedTiles()
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  if (!isSolvable(tiles)) {
    const [a, b] = tiles.flatMap((tile, i) => (tile === null ? [] : [i]))
    ;[tiles[a], tiles[b]] = [tiles[b], tiles[a]]
  }
  return tiles
}

/** Redeals before giving up on a shuffle that keeps landing back home. */
const MAX_DEALS = 50

/**
 * A fresh, solvable, unsolved deal at `level`. A shuffle that lands back on
 * the solved position is thrown away and redone. A degenerate `rng` (a test's
 * `() => 0`) could land there every time, so after a bounded number of tries
 * the deal is nudged one slide away from home instead -- never solved, still
 * solvable, and the loop always ends.
 */
export function deal(level: Level, rng: Rng = Math.random): readonly Cell[] {
  for (let attempt = 0; attempt < MAX_DEALS; attempt++) {
    const tiles =
      level === 'hard'
        ? uniformShuffle(rng)
        : randomWalk(SHUFFLE_SLIDES[level], rng).tiles
    if (!isSolved(tiles)) return tiles
  }
  return slideTiles(solvedTiles(), CELLS - 2).tiles
}

export function newGame(level: Level, rng: Rng = Math.random): Game {
  return { tiles: deal(level, rng), moves: 0, level }
}

/**
 * Sum of every tile's distance from home, in rows plus columns: a rough
 * measure of how scrambled a deal is, and a lower bound on the moves left.
 */
export function scramble(tiles: readonly Cell[]): number {
  let total = 0
  tiles.forEach((tile, i) => {
    if (tile === null) return
    const home = tile - 1
    total +=
      Math.abs(rowOf(home) - rowOf(i)) + Math.abs(columnOf(home) - columnOf(i))
  })
  return total
}
