import type {
  Board,
  Digit,
  Puzzle,
  PuzzleDifficulty,
  Run,
  Value,
} from './puzzle'

/**
 * A puzzle in play: the board the player sees and their entries on it.
 *
 * Deliberately no copy of the solution here. Entries are never checked against
 * the answer -- the game only reports what the player could see for
 * themselves -- and keeping the answer out of the state makes that a property
 * of the types rather than a promise. There are no givens: every white square
 * starts empty.
 */
export interface Game {
  readonly board: Board
  /** One per square; always `null` on a dark one. */
  readonly entries: readonly Value[]
  readonly difficulty: PuzzleDifficulty
}

export function newGame(puzzle: Puzzle): Game {
  return {
    board: puzzle.board,
    entries: Array<Value>(puzzle.board.size ** 2).fill(null),
    difficulty: puzzle.difficulty,
  }
}

/** Builds a game straight from a board and entries -- for tests. */
export function gameOf(
  puzzle: Puzzle,
  entries: readonly Value[] = Array<Value>(puzzle.board.size ** 2).fill(null),
): Game {
  return {
    ...newGame(puzzle),
    entries: entries.map((v, i) => (puzzle.board.white[i] ? v : null)),
  }
}

export function isWhite(game: Game, square: number): boolean {
  return game.board.white[square] === true
}

export function rowOf(game: Game, square: number): number {
  return Math.floor(square / game.board.size)
}

export function columnOf(game: Game, square: number): number {
  return square % game.board.size
}

/** The across run and the down run a white square belongs to. */
export function runsThrough(
  game: Game,
  square: number,
): { across: Run; down: Run } | null {
  if (!isWhite(game, square)) return null
  const { runs, across, down } = game.board
  return { across: runs[across[square]], down: runs[down[square]] }
}

/** The runs whose total a dark square shows: none, one or both. */
export function cluesAt(
  game: Game,
  square: number,
): { across?: Run; down?: Run } {
  const out: { across?: Run; down?: Run } = {}
  for (const run of game.board.runs) {
    if (run.clue === square) out[run.direction] = run
  }
  return out
}

/**
 * Every clue square, with the index in the board's runs of the across and
 * down totals it shows -- one or both. Dark squares that start no run are
 * blank and not in the map.
 */
export function clueSquares(
  game: Game,
): ReadonlyMap<number, { across?: number; down?: number }> {
  const map = new Map<number, { across?: number; down?: number }>()
  game.board.runs.forEach((run, index) => {
    map.set(run.clue, { ...map.get(run.clue), [run.direction]: index })
  })
  return map
}

/**
 * Every white square whose digit appears again in its across run or its down
 * run. Both squares of a pair are marked. The same digit in different runs --
 * even two runs in one row, split by a dark square -- is not a repeat.
 */
export function repeats(game: Game): ReadonlySet<number> {
  const out = new Set<number>()
  for (const run of game.board.runs) {
    const seen = new Map<Digit, number>()
    for (const square of run.cells) {
      const v = game.entries[square]
      if (v === null) continue
      const first = seen.get(v)
      if (first === undefined) {
        seen.set(v, square)
      } else {
        out.add(first)
        out.add(square)
      }
    }
  }
  return out
}

/**
 * - `wrong`: the digits already in the run add up to more than its total, or
 *   it is full and adds up to anything else. Never for a run that is still
 *   short and under its total, even if nothing could complete it: working
 *   that out is the puzzle.
 * - `done`: full, adds up, and no digit twice. That is arithmetic only -- it
 *   does not say the digits are the solution's.
 * - `open`: anything else.
 */
export type RunState = 'wrong' | 'done' | 'open'

export function runState(game: Game, run: Run): RunState {
  let sum = 0
  let filled = 0
  const seen = new Set<Digit>()
  for (const square of run.cells) {
    const v = game.entries[square]
    if (v === null) continue
    sum += v
    filled += 1
    seen.add(v)
  }
  const full = filled === run.cells.length
  if (sum > run.total || (full && sum !== run.total)) return 'wrong'
  if (full && seen.size === filled) return 'done'
  return 'open'
}

/** Every run's state, in the board's run order. */
export function runStates(game: Game): RunState[] {
  return game.board.runs.map((run) => runState(game, run))
}

export function squaresLeft(game: Game): number {
  return game.entries.filter((v, i) => isWhite(game, i) && v === null).length
}

/**
 * Solved the moment every white square is filled, no run repeats a digit and
 * every run makes its total. With exactly one solution, that grid *is* the
 * solution, so there is nothing to compare with.
 */
export function isSolved(game: Game): boolean {
  return (
    squaresLeft(game) === 0 &&
    repeats(game).size === 0 &&
    runStates(game).every((s) => s === 'done')
  )
}

/**
 * Places `digit` in `square`, replacing any entry there. Returns the *same*
 * game when nothing may change -- a dark square, the digit already there, or
 * a solved puzzle -- so callers can spot a no-op. A repeat or an impossible
 * total is allowed; the game points it out rather than refusing it.
 */
export function enter(game: Game, square: number, digit: Digit): Game {
  if (!isWhite(game, square) || isSolved(game)) return game
  if (game.entries[square] === digit) return game
  const entries = [...game.entries]
  entries[square] = digit
  return { ...game, entries }
}

/** Empties `square`. Dark squares, empty ones and a solved board are left alone. */
export function erase(game: Game, square: number): Game {
  if (!isWhite(game, square) || isSolved(game)) return game
  if (game.entries[square] === null) return game
  const entries = [...game.entries]
  entries[square] = null
  return { ...game, entries }
}

/**
 * The digit a key stands for, or `null` for every other key. Only 1 to 9 do
 * anything -- 0 is never used in Kakuro.
 */
export function digitForKey(key: string): Digit | null {
  return /^[1-9]$/.test(key) ? (Number(key) as Digit) : null
}

export type Direction = 'up' | 'down' | 'left' | 'right'

const STEPS: Record<Direction, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
}

/**
 * The next white square from `square` in `direction`, along the same row or
 * column, jumping any dark squares on the way. Stays put when there is none.
 */
export function move(game: Game, square: number, direction: Direction): number {
  const { size } = game.board
  const [dr, dc] = STEPS[direction]
  let r = rowOf(game, square) + dr
  let c = columnOf(game, square) + dc
  while (r >= 0 && c >= 0 && r < size && c < size) {
    const next = r * size + c
    if (isWhite(game, next)) return next
    r += dr
    c += dc
  }
  return square
}

export function directionForKey(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
      return 'up'
    case 'ArrowDown':
      return 'down'
    case 'ArrowLeft':
      return 'left'
    case 'ArrowRight':
      return 'right'
    default:
      return null
  }
}

/**
 * How `square` is lit given the selection: the selected square itself, a
 * faint tint for the rest of its across and down runs, or an outline on
 * either run's clue. Unlike Sudoku, other squares holding the same digit are
 * not lit: in Kakuro the same digit is all over the board legitimately.
 */
export type Highlight = 'selected' | 'run' | 'clue' | null

export function highlight(
  game: Game,
  selected: number | null,
  square: number,
): Highlight {
  if (selected === null) return null
  if (square === selected) return 'selected'
  const own = runsThrough(game, selected)
  if (!own) return null
  if (square === own.across.clue || square === own.down.clue) return 'clue'
  if (own.across.cells.includes(square) || own.down.cells.includes(square)) {
    return 'run'
  }
  return null
}

/**
 * The status line in two halves: the count, which a screen may draw as a tile
 * instead, and what is worth saying besides. They join up as `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  if (isSolved(game)) return { count: '', note: 'Solved!' }
  const problems: string[] = []
  if (repeats(game).size > 0) problems.push('a digit repeats in a run')
  if (runStates(game).includes('wrong'))
    problems.push('a total does not add up')
  const note = problems.join(' and ')

  const left = squaresLeft(game)
  // A full board that isn't solved says why, rather than counting zero.
  if (left === 0) {
    return { count: '', note: `Every square is filled, but ${note}.` }
  }
  const count = `${left} ${left === 1 ? 'square' : 'squares'} left`
  return { count: note ? `${count} — ` : count, note }
}

/** The status line, in the same words at every difficulty. */
export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

/**
 * What a screen reader hears for one white square: where it is, what it
 * holds, and the totals of its two runs. Takes the repeat set so a caller
 * labelling every square computes it once.
 */
export function describeSquare(
  game: Game,
  square: number,
  repeating: ReadonlySet<number> = repeats(game),
): string {
  const own = runsThrough(game, square)
  const where = `Row ${rowOf(game, square) + 1}, column ${columnOf(game, square) + 1}`
  const v = game.entries[square]
  const flag = repeating.has(square) ? ', repeats' : ''
  if (!own) return where
  return (
    `${where}: ${v ?? 'empty'}${flag}. ` +
    `Across total ${own.across.total}, down total ${own.down.total}.`
  )
}

/** What a screen reader hears for one clue square, both totals in turn. */
export function describeClue(
  game: Game,
  square: number,
  states: readonly RunState[] = runStates(game),
): string {
  const clues = cluesAt(game, square)
  const parts = (['across', 'down'] as const).flatMap((direction) => {
    const run = clues[direction]
    if (!run) return []
    const state = states[game.board.runs.indexOf(run)]
    const extra =
      state === 'wrong'
        ? ', does not add up'
        : state === 'done'
          ? ', adds up'
          : ''
    return [`${direction} ${run.total}${extra}`]
  })
  return `Clue: ${parts.join('; ')}`
}
