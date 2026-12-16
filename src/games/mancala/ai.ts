import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  legalMoves,
  other,
  play,
  rowTotal,
  store,
  storeOf,
  type Game,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Advanced Tic Tac Toe's, and unlike Tic Tac Toe's, Hard here can be
// outplayed: Mancala is far too large to search to the end inside the app, so
// the blurb must not promise perfection.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  { id: 'very-easy', label: 'Very Easy', blurb: 'Sows a pit at random.' },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Grabs extra turns and captures, but never looks ahead.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Checks your best reply before it moves.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks many turns ahead. Strong, but not unbeatable.',
  },
]

/**
 * Hard's thinking cap, counted in positions visited rather than time. Roughly
 * a third of a second of search on a laptop, seven or eight turns deep in a
 * busy middle game.
 */
export const HARD_NODE_BUDGET = 250_000
/** Deep enough to reach the end of the game once few seeds are left. */
export const HARD_MAX_DEPTH = 30

/** Medium looks at its own turn and the opponent's reply: two turns. */
const MEDIUM_DEPTH = 2
/** Medium's tree is tiny, but extra-turn chains have no fixed length. */
const MEDIUM_NODE_BUDGET = 50_000

/** Any decided game outranks any position still in play. */
const WIN_SCORE = 1_000_000

export interface SearchResult {
  move: number
  score: number
  /** The deepest search completed, in turns. */
  depth: number
  nodes: number
}

/**
 * A position from `me`'s point of view. Medium counts the stores alone. Hard
 * (`deep`) also counts the seeds on each row at a quarter of the weight, since
 * those go to the row's owner if the game ends — but can still be captured or
 * sown across before then.
 */
export function evaluate(game: Game, me: Side, deep = true): number {
  const lead = store(game, me) - store(game, other(me))
  if (game.over) {
    return lead === 0 ? 0 : Math.sign(lead) * WIN_SCORE + lead
  }
  if (!deep) return 4 * lead
  return 4 * lead + (rowTotal(game, me) - rowTotal(game, other(me)))
}

/** The moves that end in the mover's store, earning (or ending in) a turn. */
function storeMoves(game: Game): number[] {
  const own = storeOf(game.turn)
  return legalMoves(game).filter(
    (hole) => play(game, hole).lastMove?.last === own,
  )
}

function easyMove(game: Game, rng: Rng): number {
  const moves = legalMoves(game)

  // Legal moves come in sowing order, so the last is nearest the store.
  const extras = storeMoves(game)
  if (extras.length > 0) return extras[extras.length - 1]

  let biggest = 0
  let captures: number[] = []
  for (const hole of moves) {
    const count = play(game, hole).lastMove?.capture?.count ?? 0
    if (count === 0 || count < biggest) continue
    if (count > biggest) captures = []
    biggest = count
    captures.push(hole)
  }
  if (captures.length > 0) return pick(captures, rng)

  return pick(moves, rng)
}

/**
 * Pits nearest the store first: those are the ones most likely to end in it,
 * and an extra turn found early makes the alpha-beta cutoffs bite.
 */
function ordered(game: Game): number[] {
  return legalMoves(game).reverse()
}

interface Budget {
  nodes: number
  limit: number
}

class BudgetExhausted extends Error {}

/**
 * Plain minimax with alpha-beta, from `me`'s side. Depth is counted in
 * *turns*: an extra turn continues the same turn and costs no depth, so a
 * chain of them is always followed to its end. The node budget is what keeps
 * an unusually long chain from running away.
 */
function minimax(
  game: Game,
  me: Side,
  depth: number,
  alpha: number,
  beta: number,
  deep: boolean,
  budget: Budget,
): number {
  if (++budget.nodes > budget.limit) throw new BudgetExhausted()
  if (game.over || depth === 0) return evaluate(game, me, deep)

  const maximizing = game.turn === me
  let best = maximizing ? -Infinity : Infinity
  let a = alpha
  let b = beta
  for (const hole of ordered(game)) {
    const next = play(game, hole)
    const d = next.turn === game.turn && !next.over ? depth : depth - 1
    const value = minimax(next, me, d, a, b, deep, budget)
    if (maximizing) {
      if (value > best) best = value
      if (best > a) a = best
    } else {
      if (value < best) best = value
      if (best < b) b = best
    }
    if (a >= b) break
  }
  return best
}

/**
 * Iteratively deepened search, bounded by a *node* count rather than a clock.
 * A node budget is machine-independent, so the same position yields the same
 * move on CI and on a laptop. When the budget runs out mid-iteration that
 * iteration is abandoned and the best move from the last completed depth
 * stands; if not even depth 1 completes, the moves are ranked by the position
 * each leaves.
 */
export function search(
  game: Game,
  opts: {
    depth?: number
    nodeBudget?: number
    deep?: boolean
    rng?: Rng
  } = {},
): SearchResult {
  const me = game.turn
  const maxDepth = opts.depth ?? HARD_MAX_DEPTH
  const deep = opts.deep ?? true
  const rng = opts.rng ?? Math.random
  const budget: Budget = {
    nodes: 0,
    limit: opts.nodeBudget ?? HARD_NODE_BUDGET,
  }
  const moves = legalMoves(game)

  const pickTop = (scored: { move: number; value: number }[]) => {
    const top = Math.max(...scored.map((s) => s.value))
    // Randomness only ever breaks ties between equally-rated moves; the
    // search itself is deterministic.
    const move = pick(
      scored.filter((s) => s.value === top).map((s) => s.move),
      rng,
    )
    return { move, top }
  }

  const fallback = pickTop(
    moves.map((move) => ({
      move,
      value: evaluate(play(game, move), me, deep),
    })),
  )
  let best: SearchResult = {
    move: fallback.move,
    score: fallback.top,
    depth: 0,
    nodes: 0,
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const scored = moves.map((move) => {
        const next = play(game, move)
        const d = next.turn === me && !next.over ? depth : depth - 1
        return {
          move,
          value: minimax(next, me, d, -Infinity, Infinity, deep, budget),
        }
      })
      const { move, top } = pickTop(scored)
      best = { move, score: top, depth, nodes: budget.nodes }
      // A forced result is already in view; deeper search cannot change it.
      if (Math.abs(top) >= WIN_SCORE / 2) break
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
  }

  return { ...best, nodes: budget.nodes }
}

/**
 * Picks the side to move's next pit at the given difficulty. Callers must
 * check the game is still in progress first — a finished game has no move.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  switch (difficulty) {
    case 'very-easy':
      return pick(legalMoves(game), rng)
    case 'easy':
      return easyMove(game, rng)
    case 'medium':
      return search(game, {
        depth: MEDIUM_DEPTH,
        nodeBudget: MEDIUM_NODE_BUDGET,
        deep: false,
        rng,
      }).move
    case 'hard':
      return search(game, { rng }).move
  }
}
