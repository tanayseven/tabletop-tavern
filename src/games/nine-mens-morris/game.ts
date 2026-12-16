/**
 * The rules of Nine Men's Morris, as specified in docs/nine-mens-morris.html.
 *
 * Points are numbered in reading order, top-left first, and each has a place
 * on a seven-by-seven grid and a name in the usual a-g / 1-7 notation (columns
 * from the left, rows from the bottom). A game is immutable: every function
 * that changes it returns a new one, and returns the *same* reference when the
 * action is illegal, so callers can detect a no-op without repeating the
 * guards -- the same contract as Tic Tac Toe's `place`.
 */

export type Side = 'light' | 'dark'
export type Cell = Side | null

export const POINT_COUNT = 24
export const PIECES_PER_SIDE = 9
/** Moves in a row without a removal, after placing, that draw the game. */
export const INACTIVITY_LIMIT = 100
/** The occurrence of one position that draws the game. */
export const REPETITION_LIMIT = 3

/** Grid position of each point: [column, row], row 0 at the top. */
// prettier-ignore
export const COORDS: readonly (readonly [number, number])[] = [
  [0, 0], [3, 0], [6, 0],
  [1, 1], [3, 1], [5, 1],
  [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3],
  [2, 4], [3, 4], [4, 4],
  [1, 5], [3, 5], [5, 5],
  [0, 6], [3, 6], [6, 6],
]

export const NAMES: readonly string[] = COORDS.map(
  ([column, row]) => 'abcdefg'[column] + (7 - row),
)

/**
 * The 16 lines of three: each side of each square, then the four joining
 * lines. Three points round a corner are not a line, and none is listed.
 */
// prettier-ignore
export const MILLS: readonly (readonly [number, number, number])[] = [
  // Rows.
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11],
  [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  // Columns.
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7],
  [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
]

/**
 * Points joined by a line with no point between. Every such pair is adjacent
 * within one of the mills, so the mills are the only geometry written out.
 */
export const NEIGHBOURS: readonly (readonly number[])[] = (() => {
  const out: number[][] = COORDS.map(() => [])
  for (const [a, b, c] of MILLS) {
    out[a].push(b)
    out[b].push(a, c)
    out[c].push(b)
  }
  return out.map((list) => list.sort((p, q) => p - q))
})()

/** The two mills through each point. */
export const MILLS_AT: readonly (readonly (readonly number[])[])[] = COORDS.map(
  (_, point) => MILLS.filter((mill) => mill.includes(point)),
)

export function other(side: Side): Side {
  return side === 'light' ? 'dark' : 'light'
}

/** The point named `name` ("d7"), or -1 if there is none. */
export function pointOf(name: string): number {
  return NAMES.indexOf(name)
}

export type Action =
  | { readonly kind: 'place'; readonly to: number }
  | { readonly kind: 'move'; readonly from: number; readonly to: number }
  | { readonly kind: 'remove'; readonly at: number }

/** What the side to move must do next. */
export type Task = 'place' | 'move' | 'fly' | 'remove'

export type Result =
  | { readonly kind: 'in-progress' }
  | {
      readonly kind: 'won'
      readonly winner: Side
      readonly reason: 'reduced' | 'blocked'
    }
  | { readonly kind: 'draw'; readonly reason: 'repetition' | 'inactivity' }

/** The last placement or move, outlined on the board, and what it took. */
export interface LastMove {
  readonly side: Side
  readonly from: number | null
  readonly to: number
  readonly removed: number | null
}

export interface Game {
  readonly board: readonly Cell[]
  readonly hand: Readonly<Record<Side, number>>
  readonly turn: Side
  /** The mover closed a mill and must remove a piece before the turn passes. */
  readonly pendingRemoval: boolean
  /** Moves since the last removal, counted only once placing has finished. */
  readonly quietMoves: number
  /**
   * Position keys seen since placing finished, oldest first. Cleared by a
   * removal, since a position with more pieces can never come back. `null`
   * when repetition is not tracked -- the computer's look-ahead, which would
   * otherwise copy this list at every node it visits.
   */
  readonly history: readonly string[] | null
  readonly lastMove: LastMove | null
  readonly result: Result
}

const IN_PROGRESS: Result = { kind: 'in-progress' }

export function newGame(): Game {
  return {
    board: Array<Cell>(POINT_COUNT).fill(null),
    hand: { light: PIECES_PER_SIDE, dark: PIECES_PER_SIDE },
    turn: 'light',
    pendingRemoval: false,
    quietMoves: 0,
    history: [],
    lastMove: null,
    result: IN_PROGRESS,
  }
}

export function onBoard(game: Game, side: Side): number {
  let count = 0
  for (const cell of game.board) if (cell === side) count++
  return count
}

/** Pieces in hand and on the board together. */
export function piecesLeft(game: Game, side: Side): number {
  return onBoard(game, side) + game.hand[side]
}

export function isPlacing(game: Game, side: Side = game.turn): boolean {
  return game.hand[side] > 0
}

/** Down to exactly three pieces with none in hand: may move anywhere. */
export function isFlying(game: Game, side: Side = game.turn): boolean {
  return !isPlacing(game, side) && onBoard(game, side) === 3
}

/** True once both hands are empty: phases two and three. */
export function placingFinished(game: Game): boolean {
  return game.hand.light === 0 && game.hand.dark === 0
}

export function task(game: Game): Task {
  if (game.pendingRemoval) return 'remove'
  if (isPlacing(game)) return 'place'
  return isFlying(game) ? 'fly' : 'move'
}

/** True when the piece on `point` stands in a mill of its own side. */
export function inMill(board: readonly Cell[], point: number): boolean {
  const side = board[point]
  if (side === null) return false
  return MILLS_AT[point].some((mill) => mill.every((p) => board[p] === side))
}

/**
 * The opponent's pieces the mover may take: every one outside a mill, or any
 * of them when every one stands in a mill. Empty unless a removal is pending.
 */
export function removable(game: Game): number[] {
  if (!game.pendingRemoval || game.result.kind !== 'in-progress') return []
  const foe = other(game.turn)
  const pieces: number[] = []
  game.board.forEach((cell, point) => {
    if (cell === foe) pieces.push(point)
  })
  const loose = pieces.filter((point) => !inMill(game.board, point))
  return loose.length > 0 ? loose : pieces
}

function emptyDestinations(game: Game, side: Side, from: number): number[] {
  const out: number[] = []
  if (isFlying(game, side)) {
    for (let p = 0; p < POINT_COUNT; p++)
      if (game.board[p] === null) out.push(p)
    return out
  }
  for (const p of NEIGHBOURS[from]) if (game.board[p] === null) out.push(p)
  return out
}

/** Where the piece on `from` may go this turn; empty if it may not move. */
export function destinations(game: Game, from: number): number[] {
  if (
    game.result.kind !== 'in-progress' ||
    game.pendingRemoval ||
    isPlacing(game) ||
    game.board[from] !== game.turn
  ) {
    return []
  }
  return emptyDestinations(game, game.turn, from)
}

/** The mover's pieces that have somewhere to go. */
export function movablePieces(game: Game): number[] {
  const out: number[] = []
  for (let p = 0; p < POINT_COUNT; p++) {
    if (destinations(game, p).length > 0) out.push(p)
  }
  return out
}

/** Whether `side` could make a move, ignoring whose turn it is. */
function canMove(game: Game, side: Side): boolean {
  if (isFlying(game, side)) return true // 24 points never all fill
  for (let p = 0; p < POINT_COUNT; p++) {
    if (game.board[p] !== side) continue
    for (const q of NEIGHBOURS[p]) if (game.board[q] === null) return true
  }
  return false
}

/** Every legal action for the side to move: one step, never a whole turn. */
export function legalActions(game: Game): Action[] {
  if (game.result.kind !== 'in-progress') return []
  if (game.pendingRemoval) {
    return removable(game).map((at) => ({ kind: 'remove', at }))
  }
  const out: Action[] = []
  if (isPlacing(game)) {
    game.board.forEach((cell, to) => {
      if (cell === null) out.push({ kind: 'place', to })
    })
    return out
  }
  for (let from = 0; from < POINT_COUNT; from++) {
    for (const to of destinations(game, from))
      out.push({ kind: 'move', from, to })
  }
  return out
}

/** Identifies a position for the repetition rule: the board and the mover. */
export function positionKey(board: readonly Cell[], turn: Side): string {
  let key = turn === 'light' ? 'L' : 'D'
  for (const cell of board)
    key += cell === null ? '.' : cell === 'light' ? 'l' : 'd'
  return key
}

/**
 * Passes the turn and settles whether that ends the game. Checked in the
 * order the doc lists them, so a removal that leaves the opponent with two
 * pieces wins even on the move that would also have drawn by inactivity.
 */
function endTurn(game: Game): Game {
  const mover = game.turn
  const next = other(mover)
  const passed: Game = { ...game, turn: next }

  if (piecesLeft(passed, next) < 3) {
    return {
      ...passed,
      result: { kind: 'won', winner: mover, reason: 'reduced' },
    }
  }
  if (!isPlacing(passed, next) && !canMove(passed, next)) {
    return {
      ...passed,
      result: { kind: 'won', winner: mover, reason: 'blocked' },
    }
  }
  if (passed.quietMoves >= INACTIVITY_LIMIT) {
    return { ...passed, result: { kind: 'draw', reason: 'inactivity' } }
  }
  if (passed.history !== null && placingFinished(passed)) {
    const key = positionKey(passed.board, next)
    let seen = 1
    for (const earlier of passed.history) if (earlier === key) seen++
    const history = [...passed.history, key]
    if (seen >= REPETITION_LIMIT) {
      return {
        ...passed,
        history,
        result: { kind: 'draw', reason: 'repetition' },
      }
    }
    return { ...passed, history }
  }
  return passed
}

/** After a placement or move: a removal if it closed a mill, else the turn passes. */
function afterStep(game: Game, to: number): Game {
  if (inMill(game.board, to) && onBoard(game, other(game.turn)) > 0) {
    return { ...game, pendingRemoval: true }
  }
  return endTurn(game)
}

export function place(game: Game, to: number): Game {
  if (game.result.kind !== 'in-progress' || game.pendingRemoval) return game
  if (!isPlacing(game) || game.board[to] !== null) return game

  const board = [...game.board]
  board[to] = game.turn
  return afterStep(
    {
      ...game,
      board,
      hand: { ...game.hand, [game.turn]: game.hand[game.turn] - 1 },
      lastMove: { side: game.turn, from: null, to, removed: null },
    },
    to,
  )
}

export function move(game: Game, from: number, to: number): Game {
  if (!destinations(game, from).includes(to)) return game

  const board = [...game.board]
  board[from] = null
  board[to] = game.turn
  return afterStep(
    {
      ...game,
      board,
      quietMoves: game.quietMoves + 1,
      lastMove: { side: game.turn, from, to, removed: null },
    },
    to,
  )
}

export function remove(game: Game, at: number): Game {
  if (!removable(game).includes(at)) return game

  const board = [...game.board]
  board[at] = null
  return endTurn({
    ...game,
    board,
    pendingRemoval: false,
    quietMoves: 0,
    history: game.history === null ? null : [],
    lastMove: game.lastMove && { ...game.lastMove, removed: at },
  })
}

export function act(game: Game, action: Action): Game {
  switch (action.kind) {
    case 'place':
      return place(game, action.to)
    case 'move':
      return move(game, action.from, action.to)
    case 'remove':
      return remove(game, action.at)
  }
}

/** The same game without repetition tracking, for the computer's search. */
export function untracked(game: Game): Game {
  return game.history === null ? game : { ...game, history: null }
}

/**
 * Builds a game in a given position, for tests and nothing else: a real game
 * is only ever reached through `act`. Pieces are listed by point name.
 */
export function gameOf(init: {
  light: readonly string[]
  dark: readonly string[]
  hand?: Partial<Record<Side, number>>
  turn?: Side
  pendingRemoval?: boolean
  quietMoves?: number
}): Game {
  const board = Array<Cell>(POINT_COUNT).fill(null)
  for (const name of init.light) board[pointOf(name)] = 'light'
  for (const name of init.dark) board[pointOf(name)] = 'dark'
  return {
    ...newGame(),
    board,
    hand: { light: init.hand?.light ?? 0, dark: init.hand?.dark ?? 0 },
    turn: init.turn ?? 'light',
    pendingRemoval: init.pendingRemoval ?? false,
    quietMoves: init.quietMoves ?? 0,
  }
}

/**
 * Replays steps from a fresh game: a point name places or removes, whichever
 * the game is waiting for, and a pair moves. Throws on an illegal step, so a
 * fixture that has drifted from the rules fails loudly.
 */
export function replay(
  steps: readonly (string | readonly [string, string])[],
): Game {
  let game = newGame()
  for (const step of steps) {
    let action: Action
    if (typeof step === 'string') {
      const point = pointOf(step)
      action = game.pendingRemoval
        ? { kind: 'remove', at: point }
        : { kind: 'place', to: point }
    } else {
      action = { kind: 'move', from: pointOf(step[0]), to: pointOf(step[1]) }
    }
    const next = act(game, action)
    if (next === game) throw new Error(`Illegal step: ${String(step)}`)
    game = next
  }
  return game
}
