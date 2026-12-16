import type { Rng } from '../shared/difficulty'
import { SHAPE, type Cell, type Grid, type Shape } from './grid'

/**
 * Solving, used only to *make* puzzles: the game itself never checks an entry
 * against the answer.
 *
 * Two solvers live here. `search` is a complete backtracking search, used to
 * build full grids and to prove a puzzle has exactly one solution.
 * `solvableBySingles` is the opposite -- deliberately weak, using only the two
 * simplest deductions a person makes -- and is what grades Easy and Medium.
 */

/** Fisher-Yates over a copy. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Backtracking search that always fills the cell with the fewest candidates
 * next, which on a 6x6 board finishes in well under a millisecond. Calls
 * `found` with each solution; stops as soon as it returns `true`. Digits are
 * tried in a shuffled order when `rng` is given, which is how a random full
 * grid is built.
 *
 * Digits seen in each row, column and box are kept as bitmasks, so asking
 * which digits a cell allows is three ORs rather than a scan of its peers.
 */
function search(
  grid: Grid,
  shape: Shape,
  found: (solution: number[]) => boolean,
  rng?: Rng,
): void {
  const { size, rowOf, colOf, boxOf } = shape
  const g = grid.map((c) => c ?? 0)
  const rows = Array<number>(size).fill(0)
  const cols = Array<number>(size).fill(0)
  const boxes = Array<number>(size).fill(0)

  for (let i = 0; i < g.length; i++) {
    if (!g[i]) continue
    const bit = 1 << g[i]
    // A grid that already clashes has no solutions at all.
    if ((rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]]) & bit) return
    rows[rowOf[i]] |= bit
    cols[colOf[i]] |= bit
    boxes[boxOf[i]] |= bit
  }

  const all = (1 << (size + 1)) - 2
  const digits = Array.from({ length: size }, (_, d) => d + 1)

  function next(): boolean {
    let best = -1
    let bestMask = 0
    let bestCount = size + 1
    for (let i = 0; i < g.length; i++) {
      if (g[i]) continue
      const mask = all & ~(rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]])
      let count = 0
      for (let m = mask; m; m &= m - 1) count++
      if (count === 0) return false // dead end
      if (count < bestCount) {
        best = i
        bestMask = mask
        bestCount = count
        if (count === 1) break
      }
    }
    if (best < 0) return found([...g])

    for (const d of rng ? shuffle(digits, rng) : digits) {
      const bit = 1 << d
      if (!(bestMask & bit)) continue
      g[best] = d
      rows[rowOf[best]] |= bit
      cols[colOf[best]] |= bit
      boxes[boxOf[best]] |= bit
      const stop = next()
      g[best] = 0
      rows[rowOf[best]] &= ~bit
      cols[colOf[best]] &= ~bit
      boxes[boxOf[best]] &= ~bit
      if (stop) return true
    }
    return false
  }

  next()
}

/**
 * How many solutions `grid` has, counting no further than `limit`. Asking for
 * a limit of 2 is how "exactly one solution" is proved cheaply: the search
 * stops at the second one rather than enumerating them all.
 */
export function countSolutions(
  grid: Grid,
  limit: number,
  shape: Shape = SHAPE,
): number {
  let count = 0
  search(grid, shape, () => ++count >= limit)
  return count
}

/** The first solution found, or `null` if there is none. */
export function solve(grid: Grid, shape: Shape = SHAPE): number[] | null {
  let solution: number[] | null = null
  search(grid, shape, (g) => {
    solution = g
    return true
  })
  return solution
}

/** A random, completely filled valid grid. */
export function randomFullGrid(rng: Rng, shape: Shape = SHAPE): number[] {
  let solution: number[] | null = null
  search(
    Array<Cell>(shape.cellCount).fill(null),
    shape,
    (g) => {
      solution = g
      return true
    },
    rng,
  )
  // An empty grid always has a solution, so the search always finds one.
  return solution!
}

/**
 * True when the puzzle can be finished using only the two simplest
 * deductions, applied over and over: a cell where only one digit fits (a
 * "naked single"), or a digit that fits in only one place in its row, column
 * or box (a "hidden single"). That is the promise Easy and Medium make.
 */
export function solvableBySingles(grid: Grid, shape: Shape = SHAPE): boolean {
  const { size, peers, units } = shape
  const g = grid.map((c) => c ?? 0)
  const allows = (i: number, d: number) => peers[i].every((j) => g[j] !== d)

  let progress = true
  while (progress) {
    progress = false

    for (let i = 0; i < g.length; i++) {
      if (g[i]) continue
      let only = 0
      let options = 0
      for (let d = 1; d <= size; d++) {
        if (allows(i, d)) {
          only = d
          options++
        }
      }
      if (options === 0) return false
      if (options === 1) {
        g[i] = only
        progress = true
      }
    }

    for (const unit of units) {
      for (let d = 1; d <= size; d++) {
        if (unit.some((i) => g[i] === d)) continue
        const spots = unit.filter((i) => !g[i] && allows(i, d))
        if (spots.length === 1) {
          g[spots[0]] = d
          progress = true
        }
      }
    }
  }

  return g.every(Boolean)
}
