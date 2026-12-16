import type { Rng } from '../shared/difficulty'

/**
 * The rules of Minesweeper: a single player, a rectangular grid, and mines
 * that are only placed once the first cell is revealed.
 *
 * Nothing here is three-by-three, so none of `shared/grid3` applies, and there
 * is no opponent, so neither does the shared setup flow. The one shared piece
 * this game does use is the `Rng` type, which keeps mine placement testable.
 */

export type Level = 'beginner' | 'intermediate'

export interface LevelOption {
  readonly id: Level
  readonly label: string
  readonly blurb: string
  readonly width: number
  readonly height: number
  readonly mines: number
}

/**
 * The two boards offered. Expert (30 by 16, 99 mines) is deliberately absent:
 * it is wide, and this app's window is tall — see the design doc.
 */
export const LEVELS: readonly LevelOption[] = [
  {
    id: 'beginner',
    label: 'Beginner',
    blurb: '9 × 9, 10 mines',
    width: 9,
    height: 9,
    mines: 10,
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    blurb: '16 × 16, 40 mines',
    width: 16,
    height: 16,
    mines: 40,
  },
]

export function levelOf(id: Level): LevelOption {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0]
}

/** The board's shape, independent of where its mines are. */
export interface Size {
  readonly width: number
  readonly height: number
  readonly mines: number
}

/**
 * `ready` is the board before the first reveal: no mines placed yet, and the
 * timer not running.
 */
export type Status = 'ready' | 'playing' | 'won' | 'lost'

/**
 * A game, as flat per-cell arrays indexed `row * width + column`.
 *
 * `mines` and `numbers` stay empty until the first reveal places the mines, so
 * a board in `ready` state genuinely has nothing to leak.
 */
export interface Game extends Size {
  readonly status: Status
  readonly mine: readonly boolean[]
  /** Mines among each cell's neighbours, 0–8. Meaningless on a mine. */
  readonly numbers: readonly number[]
  readonly revealed: readonly boolean[]
  readonly flagged: readonly boolean[]
  /** The mine that ended the game, on a loss. */
  readonly exploded: number | null
}

export function newGame(size: Size): Game {
  const cells = size.width * size.height
  return {
    width: size.width,
    height: size.height,
    mines: size.mines,
    status: 'ready',
    mine: Array<boolean>(cells).fill(false),
    numbers: Array<number>(cells).fill(0),
    revealed: Array<boolean>(cells).fill(false),
    flagged: Array<boolean>(cells).fill(false),
    exploded: null,
  }
}

export function cellCount(size: Size): number {
  return size.width * size.height
}

export function rowOf(size: Size, index: number): number {
  return Math.floor(index / size.width)
}

export function columnOf(size: Size, index: number): number {
  return index % size.width
}

/** The up-to-eight cells touching `index`, fewer on an edge or corner. */
export function neighbours(size: Size, index: number): number[] {
  const row = rowOf(size, index)
  const column = columnOf(size, index)
  const result: number[] = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const r = row + dr
      const c = column + dc
      if (r < 0 || r >= size.height || c < 0 || c >= size.width) continue
      result.push(r * size.width + c)
    }
  }
  return result
}

/** Every cell's count of neighbouring mines. */
export function countNumbers(size: Size, mine: readonly boolean[]): number[] {
  return mine.map(
    (_, index) => neighbours(size, index).filter((n) => mine[n]).length,
  )
}

/**
 * Scatters `size.mines` mines over every cell except `safe` and its
 * neighbours, so the first reveal always opens an area.
 *
 * A partial Fisher–Yates shuffle over the allowed cells: exactly the right
 * number of mines, never two in one cell, and a bounded amount of work however
 * unlucky the rng is.
 */
export function placeMines(size: Size, safe: number, rng: Rng): boolean[] {
  const keepClear = new Set([safe, ...neighbours(size, safe)])
  const candidates: number[] = []
  for (let i = 0; i < cellCount(size); i++) {
    if (!keepClear.has(i)) candidates.push(i)
  }
  if (size.mines > candidates.length) {
    throw new RangeError(
      `${size.mines} mines don't fit round a safe first reveal on a ` +
        `${size.width} × ${size.height} board`,
    )
  }

  const mine = Array<boolean>(cellCount(size)).fill(false)
  for (let i = 0; i < size.mines; i++) {
    // Clamped, because an rng is allowed to return values a hair under 1 that
    // would otherwise round up past the end.
    const j =
      i +
      Math.min(
        Math.floor(rng() * (candidates.length - i)),
        candidates.length - i - 1,
      )
    ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
    mine[candidates[i]] = true
  }
  return mine
}

/**
 * Builds a game in progress from a known mine layout, for tests and anything
 * else that needs a fixed board. The numbers are always recomputed, so they
 * can't disagree with the mines.
 */
export function gameOf(
  size: Omit<Size, 'mines'>,
  mine: readonly boolean[],
  options: { revealed?: readonly boolean[]; flagged?: readonly boolean[] } = {},
): Game {
  const cells = size.width * size.height
  const full: Size = { ...size, mines: mine.filter(Boolean).length }
  return {
    ...full,
    status: 'playing',
    mine: [...mine],
    numbers: countNumbers(full, mine),
    revealed: options.revealed
      ? [...options.revealed]
      : Array<boolean>(cells).fill(false),
    flagged: options.flagged
      ? [...options.flagged]
      : Array<boolean>(cells).fill(false),
    exploded: null,
  }
}

export function isOver(game: Game): boolean {
  return game.status === 'won' || game.status === 'lost'
}

export function flagCount(game: Game): number {
  return game.flagged.filter(Boolean).length
}

/** Mines minus flags. Goes negative rather than implying the flags are right. */
export function minesRemaining(game: Game): number {
  return game.mines - flagCount(game)
}

/**
 * Reveals `start`, opening outwards through every connected empty cell. The
 * opening stops at numbers, and passes around flags without touching them.
 * Mutates the arrays it is handed; callers pass copies.
 */
function open(game: Game, revealed: boolean[], start: number): void {
  const stack = [start]
  while (stack.length > 0) {
    const index = stack.pop()!
    if (revealed[index] || game.flagged[index]) continue
    revealed[index] = true
    if (game.mine[index] || game.numbers[index] !== 0) continue
    for (const n of neighbours(game, index)) {
      if (!revealed[n] && !game.flagged[n]) stack.push(n)
    }
  }
}

/** Applies a set of reveals and settles the outcome: lost, won, or neither. */
function revealAll(game: Game, cells: readonly number[]): Game {
  const revealed = [...game.revealed]
  let exploded: number | null = null
  for (const index of cells) {
    if (game.mine[index] && !game.flagged[index]) {
      exploded ??= index
      revealed[index] = true
    } else {
      open(game, revealed, index)
    }
  }

  if (exploded !== null) {
    return { ...game, revealed, status: 'lost', exploded }
  }

  const safeLeft = revealed.some((r, i) => !r && !game.mine[i])
  if (!safeLeft) {
    // Won: every remaining mine is flagged so the board reads as complete,
    // which is also what brings the counter to exactly zero.
    return { ...game, revealed, flagged: [...game.mine], status: 'won' }
  }
  return { ...game, revealed, status: 'playing' }
}

/**
 * Reveals a hidden, unflagged cell. The first reveal of a game places the
 * mines first, clear of this cell and its neighbours. Anything else — a flag,
 * a revealed cell, a finished game — is returned unchanged.
 */
export function reveal(
  game: Game,
  index: number,
  rng: Rng = Math.random,
): Game {
  if (isOver(game) || game.revealed[index] || game.flagged[index]) return game

  let current = game
  if (game.status === 'ready') {
    const mine = placeMines(game, index, rng)
    current = {
      ...game,
      mine,
      numbers: countNumbers(game, mine),
      status: 'playing',
    }
  }
  return revealAll(current, [index])
}

/** Flags or unflags a hidden cell. Allowed before the first reveal. */
export function toggleFlag(game: Game, index: number): Game {
  if (isOver(game) || game.revealed[index]) return game
  const flagged = [...game.flagged]
  flagged[index] = !flagged[index]
  return { ...game, flagged }
}

/**
 * Clicking a revealed number whose neighbours carry exactly that many flags
 * reveals every other hidden neighbour. If the flags were wrong that reveals a
 * mine, and the game is lost. Otherwise — the wrong number of flags, an empty
 * cell, a hidden cell — nothing happens.
 */
export function chord(game: Game, index: number): Game {
  if (game.status !== 'playing' || !game.revealed[index]) return game
  const number = game.numbers[index]
  if (number === 0 || game.mine[index]) return game

  const around = neighbours(game, index)
  const flags = around.filter((n) => game.flagged[n]).length
  if (flags !== number) return game

  const targets = around.filter((n) => !game.revealed[n] && !game.flagged[n])
  if (targets.length === 0) return game
  return revealAll(game, targets)
}

export type TapMode = 'reveal' | 'flag'

/**
 * What a plain click or tap does, which depends on the cell and the mode: a
 * revealed number chords in either mode; a hidden cell is revealed or flagged.
 */
export function tap(
  game: Game,
  index: number,
  mode: TapMode,
  rng: Rng = Math.random,
): Game {
  if (game.revealed[index]) return chord(game, index)
  return mode === 'flag' ? toggleFlag(game, index) : reveal(game, index, rng)
}

/** What the player can see of a cell — everything the screen draws from. */
export type CellView =
  | { kind: 'hidden' }
  | { kind: 'flag' }
  | { kind: 'number'; count: number }
  | { kind: 'mine' }
  /** The mine that ended the game. */
  | { kind: 'exploded' }
  /** A flag that turned out to be on a safe cell; shown only on a loss. */
  | { kind: 'wrong-flag' }

export function viewOf(game: Game, index: number): CellView {
  if (game.status === 'lost') {
    if (index === game.exploded) return { kind: 'exploded' }
    if (game.mine[index]) {
      // Correct flags stay as they are.
      return game.flagged[index] ? { kind: 'flag' } : { kind: 'mine' }
    }
    if (game.flagged[index]) return { kind: 'wrong-flag' }
  }
  if (game.flagged[index]) return { kind: 'flag' }
  if (!game.revealed[index]) return { kind: 'hidden' }
  return { kind: 'number', count: game.numbers[index] }
}

/** The whole seconds the timer shows, held at 999 rather than overflowing. */
export const TIMER_MAX = 999

export function timerSeconds(elapsedMs: number): number {
  return Math.min(TIMER_MAX, Math.max(0, Math.floor(elapsedMs / 1000)))
}
