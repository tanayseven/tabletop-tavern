import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  act,
  isFlying,
  isPlacing,
  legalActions,
  MILLS,
  MILLS_AT,
  NEIGHBOURS,
  other,
  piecesLeft,
  POINT_COUNT,
  removable,
  untracked,
  type Action,
  type Game,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Hard's blurb must not promise perfection: the game is solved, but only with
// a table of positions far too large to ship, so this one can be outplayed.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Places and moves completely at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Closes a mill when it can and blocks yours, but looks no further.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Weighs every reply to its move, but misses two-move set-ups.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks several turns ahead. Strong, but not unbeatable.',
  },
]

/**
 * A whole turn as the computer sees it: a placement or move, plus the removal
 * it earns if it closes a mill. While a removal is already pending, the turn
 * is the removal alone and `removal` is `null`.
 */
export interface Turn {
  readonly action: Action
  readonly removal: number | null
  readonly next: Game
}

/**
 * How deep Hard may go, and the cap that keeps it answering in about a
 * second. The cap counts positions generated across every iteration, so a
 * move is bounded in work whatever the position, and deterministic given the
 * rng -- unlike a wall-clock deadline, which would make tests flaky.
 */
export const HARD_MAX_DEPTH = 8
export const HARD_NODE_BUDGET = 100_000
/** Medium looks at a move and every reply: never more than this. */
export const MEDIUM_NODE_BUDGET = 20_000
/** Spread added to Medium's scores, below the value of a single piece. */
const MEDIUM_NOISE = 30

const WIN_SCORE = 100_000

export function turns(game: Game): Turn[] {
  const out: Turn[] = []
  for (const action of legalActions(game)) {
    const next = act(game, action)
    if (action.kind !== 'remove' && next.pendingRemoval) {
      for (const at of removable(next)) {
        out.push({
          action,
          removal: at,
          next: act(next, { kind: 'remove', at }),
        })
      }
    } else {
      out.push({ action, removal: null, next })
    }
  }
  return out
}

/** The points an action names, in order: enough to tell any two apart. */
function pointsOf(action: Action): number[] {
  switch (action.kind) {
    case 'place':
      return [action.to]
    case 'move':
      return [action.from, action.to]
    case 'remove':
      return [action.at]
  }
}

function sameAction(a: Action, b: Action): boolean {
  return a.kind === b.kind && pointsOf(a).join() === pointsOf(b).join()
}

/** The point a placement or move lands on; `null` for a removal. */
function landing(action: Action): number | null {
  return action.kind === 'remove' ? null : action.to
}

/**
 * Points where `side` could close a mill with its next step: the gap in a
 * line holding two of its pieces, if it can reach that gap.
 */
export function threats(game: Game, side: Side): number[] {
  const out = new Set<number>()
  const anywhere = isPlacing(game, side) || isFlying(game, side)
  for (const mill of MILLS) {
    let own = 0
    let gap = -1
    let gaps = 0
    for (const p of mill) {
      if (game.board[p] === side) own++
      else if (game.board[p] === null) {
        gap = p
        gaps++
      }
    }
    if (own !== 2 || gaps !== 1) continue
    if (
      anywhere ||
      NEIGHBOURS[gap].some((n) => game.board[n] === side && !mill.includes(n))
    ) {
      out.add(gap)
    }
  }
  return [...out]
}

/** True if the piece on `point` is one of two in a line whose third is empty. */
function halfOfMill(game: Game, point: number): boolean {
  const side = game.board[point]
  return MILLS_AT[point].some(
    (mill) =>
      mill.filter((p) => game.board[p] === side).length === 2 &&
      mill.some((p) => game.board[p] === null),
  )
}

/**
 * A position from `me`'s side: pieces left above all, then open half-built
 * mills, then freedom to move -- the three things the doc names.
 */
export function evaluate(game: Game, me: Side): number {
  let score = 0
  for (const side of ['light', 'dark'] as const) {
    let value = piecesLeft(game, side) * 100
    for (const mill of MILLS) {
      let own = 0
      let empty = 0
      for (const p of mill) {
        if (game.board[p] === side) own++
        else if (game.board[p] === null) empty++
      }
      if (own === 3) value += 10
      else if (own === 2 && empty === 1) value += 20
    }
    if (!isPlacing(game, side) && !isFlying(game, side)) {
      let mobility = 0
      for (let p = 0; p < POINT_COUNT; p++) {
        if (game.board[p] !== side) continue
        for (const q of NEIGHBOURS[p]) if (game.board[q] === null) mobility++
      }
      value += mobility * 5
    }
    score += side === me ? value : -value
  }
  // The side to move cashes an open mill at once; the other has to wait.
  if (game.turn === me && threats(game, me).length > 0) score += 80
  return score
}

interface Budget {
  nodes: number
}

/** Negamax with alpha-beta, scored for the side to move. */
function negamax(
  game: Game,
  depth: number,
  alpha: number,
  beta: number,
  budget: Budget,
): number {
  const result = game.result
  if (result.kind === 'draw') return 0
  // A finished game was always won by the side that just moved; prefer the
  // quicker win and the slower loss.
  if (result.kind === 'won') return -(WIN_SCORE + depth)
  if (depth === 0 || budget.nodes <= 0) return evaluate(game, game.turn)

  const children = orderTurns(turns(game))
  budget.nodes -= children.length
  let best = -Infinity
  for (const child of children) {
    // A removal hands the turn over just like a step without one, so every
    // child is the opponent's to move.
    const value = -negamax(child.next, depth - 1, -beta, -alpha, budget)
    if (value > best) best = value
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** Turns that take a piece first: they are the likeliest to cut the search. */
function orderTurns(list: Turn[]): Turn[] {
  return list.sort(
    (a, b) => Number(b.removal !== null) - Number(a.removal !== null),
  )
}

function veryEasyTurn(game: Game, rng: Rng): Turn {
  // Pick a step first, then a removal for it, so a step that closes a mill is
  // no likelier than any other just because it has several removals.
  const steps = legalActions(game)
  const step = pick(steps, rng)
  const same = turns(game).filter((turn) => sameAction(turn.action, step))
  return pick(same, rng)
}

function easyTurn(game: Game, rng: Rng, all: Turn[]): Turn {
  const foe = other(game.turn)

  // A pending removal is a turn of its own: take a half-built mill if any.
  const taking = game.pendingRemoval
    ? all
    : all.filter((turn) => turn.removal !== null)
  if (taking.length > 0) {
    const threatening = taking.filter((turn) => {
      const at =
        turn.removal ?? (turn.action.kind === 'remove' ? turn.action.at : -1)
      const before = game.pendingRemoval ? game : act(game, turn.action)
      return before.board[at] === foe && halfOfMill(before, at)
    })
    return pick(threatening.length > 0 ? threatening : taking, rng)
  }

  const gaps = threats(game, foe)
  const blocks = all.filter((turn) => {
    const to = landing(turn.action)
    return to !== null && gaps.includes(to)
  })
  return pick(blocks.length > 0 ? blocks : all, rng)
}

function mediumTurn(game: Game, rng: Rng, all: Turn[]): Turn {
  const budget: Budget = { nodes: MEDIUM_NODE_BUDGET }
  let best = -Infinity
  let choice = all[0]
  for (const turn of all) {
    const value =
      -negamax(turn.next, 1, -Infinity, Infinity, budget) + rng() * MEDIUM_NOISE
    if (value > best) {
      best = value
      choice = turn
    }
  }
  return choice
}

export interface SearchResult {
  turn: Turn
  score: number
  /** The deepest search that finished inside the budget. */
  depth: number
  nodes: number
}

/**
 * Hard: iterative deepening, one level at a time until the budget runs out,
 * keeping the answer from the deepest search that finished. The turns are
 * shuffled once up front so equal moves vary between games; no noise goes
 * into the scores, which would corrupt the pruning bounds.
 */
export function search(
  game: Game,
  rng: Rng,
  budgetNodes = HARD_NODE_BUDGET,
): SearchResult {
  const shuffled = turns(untracked(game))
    .map((turn) => ({ turn, key: rng() }))
    .sort((a, b) => a.key - b.key)
    .map(({ turn }) => turn)
  const order = orderTurns(shuffled)

  const budget: Budget = { nodes: budgetNodes }
  let result: SearchResult = { turn: order[0], score: 0, depth: 0, nodes: 0 }
  for (let depth = 1; depth <= HARD_MAX_DEPTH; depth++) {
    let best = -Infinity
    let choice = order[0]
    let alpha = -Infinity
    for (const turn of order) {
      const value = -negamax(turn.next, depth - 1, -Infinity, -alpha, budget)
      if (value > best) {
        best = value
        choice = turn
      }
      if (best > alpha) alpha = best
      if (budget.nodes <= 0) break
    }
    // An unfinished iteration may have missed the best reply entirely.
    if (budget.nodes <= 0 && depth > 1) break
    result = {
      turn: choice,
      score: best,
      depth,
      nodes: budgetNodes - budget.nodes,
    }
    if (budget.nodes <= 0 || best >= WIN_SCORE) break
    // Search the previous best first next time: it tightens alpha soonest.
    order.splice(order.indexOf(choice), 1)
    order.unshift(choice)
  }
  return result
}

/**
 * The computer's whole turn at `difficulty`. Deterministic given `rng`, and
 * never called on a finished game, which has no turns.
 */
export function chooseTurn(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Turn {
  if (difficulty === 'very-easy') return veryEasyTurn(game, rng)
  if (difficulty === 'hard') return search(game, rng).turn

  // The look-ahead never needs the repetition history; dropping it saves a
  // copy of it at every node.
  const all = turns(untracked(game))
  if (difficulty === 'easy') return easyTurn(game, rng, all)
  return mediumTurn(game, rng, all)
}

/**
 * Plays a chosen turn on the real game. A turn's `next` comes from the
 * look-ahead, which skips the repetition history, so it is never used as the
 * game itself: the steps are replayed through the rules instead.
 */
export function applyTurn(game: Game, turn: Turn): Game {
  const after = act(game, turn.action)
  return turn.removal === null
    ? after
    : act(after, { kind: 'remove', at: turn.removal })
}
