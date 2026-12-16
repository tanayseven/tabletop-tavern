import {
  CELLS,
  DIGITS,
  PEERS,
  UNIT_SUM,
  BOX,
  SIZE,
  UNITS,
  boxOf,
  cageIndex,
  columnOf,
  rowOf,
  type Cages,
  type Digit,
  type Grid,
} from './grid'

/**
 * Solving Killer Sudoku, two ways.
 *
 * `reason` works the way a player does: it only ever writes down what the
 * rules force, and stops when nothing more is forced. It is how the generator
 * proves an Easy or Medium puzzle needs no guessing -- if it reaches the end,
 * the puzzle has exactly one solution *and* can be finished without trial and
 * error.
 *
 * `countSolutions` adds guessing on top: when reasoning stalls it tries each
 * candidate of the tightest cell in turn. It is how Hard puzzles, which are
 * not graded, are still shown to have exactly one answer. Every search is
 * capped, so no layout of cages can freeze the screen.
 *
 * Candidates are bitmasks: bit d set means digit d may still go in the cell.
 */

const ALL = 0b1111111110

function popcount(mask: number): number {
  let n = 0
  for (let m = mask; m; m &= m - 1) n++
  return n
}

function only(mask: number): Digit {
  return (31 - Math.clz32(mask)) as Digit
}

function digitsOf(mask: number): Digit[] {
  return DIGITS.filter((d) => mask & (1 << d))
}

/**
 * Every set of different digits, as a bitmask, keyed by how many digits it
 * has and what they add up to: `COMBINATIONS[3][7]` is the one set {1, 2, 4}.
 */
const COMBINATIONS: readonly (readonly (readonly number[])[])[] = (() => {
  const table = Array.from({ length: 10 }, () =>
    Array.from({ length: UNIT_SUM + 1 }, () => [] as number[]),
  )
  for (let m = 2; m <= ALL; m += 2) {
    let sum = 0
    for (const d of DIGITS) if (m & (1 << d)) sum += d
    table[popcount(m)][sum].push(m)
  }
  return table
})()

/** The sets of `size` different digits that add up to `total`. */
export function combinations(size: number, total: number): Digit[][] {
  return (COMBINATIONS[size]?.[total] ?? []).map(digitsOf)
}

function combinationMasks(size: number, total: number): readonly number[] {
  return COMBINATIONS[size]?.[total] ?? []
}

/**
 * What a solver may use. `cages` is the Sudoku rules plus the digit sets that
 * make each cage's total -- Easy's promise. `sums` adds the 45 rule: each row,
 * column and box adds up to 45, so the cells left over when its whole cages
 * are taken away add up to what is missing -- Medium's.
 */
export type Reasoning = 'cages' | 'sums'

/** A group of cells known to add up to `total`. */
interface SumRule {
  cells: readonly number[]
  total: number
}

/** Everything about a puzzle that never changes while it is being solved. */
interface Context {
  cages: Cages
  /** For each cell, every cell that may not share its digit. */
  related: readonly (readonly number[])[]
  /** related, as an 81x81 lookup. */
  clash: Uint8Array
  /** For each cage, the digit sets that make its total. */
  combos: readonly (readonly number[])[]
  /** The 45-rule groups: what is left of a unit, or sticks out of it. */
  sums: readonly SumRule[]
  cageOf: readonly number[]
  /** For each cell, the 45-rule groups it is in. */
  rulesOf: readonly (readonly number[])[]
}

function contextFor(cages: Cages): Context {
  const cageOf = cageIndex(cages)
  const clash = new Uint8Array(CELLS * CELLS)
  const related = Array.from({ length: CELLS }, (_, i) => {
    const set = new Set([
      ...PEERS[i],
      ...(cages[cageOf[i]]?.cells ?? []).filter((j) => j !== i),
    ])
    for (const j of set) clash[i * CELLS + j] = 1
    return [...set]
  })

  const sums: SumRule[] = []
  for (const unit of UNITS) {
    const inUnit = new Set(unit)
    const touching = [...new Set(unit.map((i) => cageOf[i]))].map(
      (k) => cages[k],
    )
    // Innies: the unit's cells not covered by cages lying wholly inside it.
    const inside = touching.filter((c) => c.cells.every((i) => inUnit.has(i)))
    const covered = new Set(inside.flatMap((c) => c.cells))
    const innies = unit.filter((i) => !covered.has(i))
    const insideTotal = inside.reduce((s, c) => s + c.total, 0)
    if (innies.length > 0 && innies.length < unit.length) {
      sums.push({ cells: innies, total: UNIT_SUM - insideTotal })
    }
    // Outies: the cells of the cages that touch the unit, lying outside it.
    const outies = touching
      .flatMap((c) => c.cells)
      .filter((i) => !inUnit.has(i))
    const touchingTotal = touching.reduce((s, c) => s + c.total, 0)
    if (outies.length > 0) {
      sums.push({ cells: outies, total: touchingTotal - UNIT_SUM })
    }
  }

  const rulesOf = Array.from({ length: CELLS }, () => [] as number[])
  sums.forEach((rule, r) => rule.cells.forEach((i) => rulesOf[i].push(r)))

  return {
    cages,
    related,
    clash,
    combos: cages.map((c) => combinationMasks(c.cells.length, c.total)),
    sums,
    cageOf,
    rulesOf,
  }
}

/** Candidates and placed digits (0 for empty). Copied, never shared, when branching. */
interface State {
  cand: number[]
  placed: number[]
}

function freshState(): State {
  return { cand: Array<number>(CELLS).fill(ALL), placed: Array(CELLS).fill(0) }
}

/** Thrown inside propagation when the position has no solution. */
const BROKEN = Symbol('broken')

/**
 * A 45-rule group with this many cells or fewer still to fill is worked
 * through exhaustively. Larger ones say little and cost a lot.
 */
const SUM_RULE_CELLS = 4

/**
 * Applies every deduction `reasoning` allows until none changes anything.
 * Returns false when the position turns out to have no solution.
 */
function propagate(ctx: Context, s: State, reasoning: Reasoning): boolean {
  const { cand, placed } = s
  let changed = true
  // Cages and 45-rule groups are only worked through again once one of their
  // cells has changed -- they are by far the costliest steps.
  const staleCage = new Uint8Array(ctx.cages.length).fill(1)
  const staleRule = new Uint8Array(ctx.sums.length).fill(1)
  const touch = (i: number) => {
    changed = true
    staleCage[ctx.cageOf[i]] = 1
    for (const r of ctx.rulesOf[i]) staleRule[r] = 1
  }

  const narrow = (i: number, mask: number) => {
    const next = cand[i] & mask
    if (next === cand[i]) return
    if (next === 0) throw BROKEN
    cand[i] = next
    touch(i)
  }

  const place = (i: number, d: number) => {
    const bit = 1 << d
    placed[i] = d
    cand[i] = bit
    touch(i)
    for (const j of ctx.related[i]) {
      if (placed[j] === d) throw BROKEN
      if (!placed[j]) narrow(j, ~bit)
    }
  }

  /**
   * `d` must go in one of `cells`, so it is ruled out of the rest of any row,
   * column or box that holds them all.
   */
  const confine = (cells: readonly number[], d: number) => {
    for (const u of commonUnits(cells)) {
      for (const j of UNITS[u]) {
        if (!placed[j] && !cells.includes(j)) narrow(j, ~(1 << d))
      }
    }
  }

  try {
    while (changed) {
      changed = false

      // A cell with one candidate left takes it.
      for (let i = 0; i < CELLS; i++) {
        if (!placed[i] && popcount(cand[i]) === 1) place(i, only(cand[i]))
      }

      // A digit with one place left in a row, column or box goes there.
      // Pointing: a digit confined to one line of a box (or one box of a
      // line) is ruled out of the rest of that line (or box).
      for (const unit of UNITS) {
        for (let d = 1; d <= SIZE; d++) {
          const bit = 1 << d
          let count = 0
          let done = false
          for (const i of unit) {
            if (!(cand[i] & bit)) continue
            if (placed[i] === d) done = true
            count++
          }
          if (count === 0) throw BROKEN
          if (done) continue
          // Only a handful of spots can all share a second unit.
          if (count > BOX) continue
          const spots = unit.filter((i) => cand[i] & bit)
          if (count === 1) place(spots[0], d)
          else confine(spots, d)
        }
      }

      // Cage digit sets: each cell keeps only digits some set allows, with
      // the cage's other cells still fillable. A digit every remaining set
      // needs is confined to the cage's cells that can take it.
      ctx.cages.forEach((cage, k) => {
        if (!staleCage[k]) return
        staleCage[k] = 0
        const empties = cage.cells.filter((i) => !placed[i])
        let used = 0
        let sum = 0
        for (const i of cage.cells) {
          if (placed[i]) {
            used |= 1 << placed[i]
            sum += placed[i]
          }
        }
        if (empties.length === 0) {
          if (sum !== cage.total) throw BROKEN
          return
        }
        const allowed = Array<number>(empties.length).fill(0)
        let forced = ALL
        let any = false
        for (const set of ctx.combos[k]) {
          if ((set & used) !== used) continue
          const rest = set & ~used
          const got = Array<number>(empties.length).fill(0)
          if (!assign(empties, rest, cand, got)) continue
          any = true
          forced &= rest
          got.forEach((m, e) => (allowed[e] |= m))
        }
        if (!any) throw BROKEN
        empties.forEach((i, e) => narrow(i, allowed[e]))
        for (const d of digitsOf(forced)) {
          confine(
            empties.filter((i) => cand[i] & (1 << d)),
            d,
          )
        }
      })

      if (reasoning === 'sums' && !changed) {
        ctx.sums.forEach((rule, r) => {
          if (!staleRule[r]) return
          staleRule[r] = 0
          const empties = rule.cells.filter((i) => !placed[i])
          const total = rule.cells.reduce((t, i) => t - placed[i], rule.total)
          if (empties.length === 0) {
            if (total !== 0) throw BROKEN
            return
          }
          if (empties.length > SUM_RULE_CELLS) return
          const allowed = Array<number>(empties.length).fill(0)
          if (!sumTo(ctx, empties, total, cand, allowed)) throw BROKEN
          empties.forEach((i, e) => narrow(i, allowed[e]))
        })
      }
    }
  } catch (e) {
    if (e === BROKEN) return false
    throw e
  }
  return true
}

/** Indices into `UNITS` of every row, column and box holding all of `cells`. */
function commonUnits(cells: readonly number[]): number[] {
  const out: number[] = []
  if (cells.length === 0) return out
  const [first] = cells
  if (cells.every((i) => rowOf(i) === rowOf(first))) out.push(rowOf(first))
  if (cells.every((i) => columnOf(i) === columnOf(first))) {
    out.push(SIZE + columnOf(first))
  }
  if (cells.every((i) => boxOf(i) === boxOf(first))) {
    out.push(2 * SIZE + boxOf(first))
  }
  return out
}

/**
 * Whether the digits in `rest` can go one each into `cells`, each digit in a
 * cell that still allows it. Every digit that some arrangement puts in cell
 * `e` is added to `got[e]`.
 */
function assign(
  cells: readonly number[],
  rest: number,
  cand: readonly number[],
  got: number[],
): boolean {
  const pick: number[] = []
  let found = false
  const go = (e: number, left: number) => {
    if (e === cells.length) {
      found = true
      pick.forEach((d, k) => (got[k] |= 1 << d))
      return
    }
    for (let m = left & cand[cells[e]]; m; m &= m - 1) {
      const d = 31 - Math.clz32(m & -m)
      pick[e] = d
      go(e + 1, left & ~(1 << d))
    }
  }
  go(0, rest)
  return found
}

/**
 * Whether `cells` can add up to `total`, with no digit repeated between two
 * cells that may not share one. Records every digit that fits each cell.
 */
function sumTo(
  ctx: Context,
  cells: readonly number[],
  total: number,
  cand: readonly number[],
  allowed: number[],
): boolean {
  const pick: number[] = []
  let found = false
  const go = (e: number, left: number) => {
    const remaining = cells.length - e
    if (remaining === 0) {
      if (left !== 0) return
      found = true
      pick.forEach((d, k) => (allowed[k] |= 1 << d))
      return
    }
    if (left < remaining || left > remaining * 9) return
    const cell = cells[e]
    for (let m = cand[cell]; m; m &= m - 1) {
      const d = 31 - Math.clz32(m & -m)
      if (d > left) break
      let ok = true
      for (let k = 0; k < e; k++) {
        if (pick[k] === d && ctx.clash[cell * CELLS + cells[k]]) {
          ok = false
          break
        }
      }
      if (!ok) continue
      pick[e] = d
      go(e + 1, left - d)
    }
  }
  go(0, total)
  return found
}

function toGrid(placed: readonly number[]): Grid {
  return placed.map((d) => (d === 0 ? null : (d as Digit)))
}

/** True when `cages` cover every cell exactly once. */
function coversBoard(cages: Cages): boolean {
  const seen = new Set<number>()
  for (const cage of cages) {
    for (const i of cage.cells) {
      if (seen.has(i)) return false
      seen.add(i)
    }
  }
  return seen.size === CELLS
}

export interface Reasoned {
  /** True when reasoning alone filled every cell. */
  solved: boolean
  /** True when the cages contradict themselves. */
  broken: boolean
  /** Every digit reasoning could place; `null` where it got stuck. */
  grid: Grid
}

/**
 * Fills in what `reasoning` can prove, and nothing else. Reaching the end
 * means the puzzle has exactly one solution and needs no guessing.
 */
export function reason(cages: Cages, reasoning: Reasoning): Reasoned {
  const s = freshState()
  if (!coversBoard(cages)) {
    return { solved: false, broken: true, grid: toGrid(s.placed) }
  }
  const ok = propagate(contextFor(cages), s, reasoning)
  return {
    solved: ok && s.placed.every((d) => d !== 0),
    broken: !ok,
    grid: toGrid(s.placed),
  }
}

/**
 * The most positions any one count may visit. Each is a full round of
 * reasoning, so even a sprawling Hard layout is usually settled in a few
 * dozen; the cap only exists so that no layout, however bad, can freeze the
 * screen. Running out is reported as "not known to be unique".
 */
export const SEARCH_BUDGET = 400

export interface Counted {
  /** The solutions found, up to the limit. */
  solutions: Grid[]
  /** True when the search ran out of budget before it could finish. */
  exhausted: boolean
  /** How many positions it visited -- what the search cost. */
  visited: number
}

/**
 * Up to `limit` solutions of `cages`: reasoning with the 45 rule, then
 * guessing at the cell with the fewest candidates when it stalls.
 */
export function search(
  cages: Cages,
  limit = 2,
  budget = SEARCH_BUDGET,
): Counted {
  const solutions: Grid[] = []
  if (!coversBoard(cages)) return { solutions, exhausted: false, visited: 0 }
  const ctx = contextFor(cages)
  let visited = 0
  let exhausted = false

  const go = (s: State): boolean => {
    if (++visited > budget) {
      exhausted = true
      return true
    }
    if (!propagate(ctx, s, 'sums')) return false
    let best = -1
    for (let i = 0; i < CELLS; i++) {
      if (s.placed[i]) continue
      if (best < 0 || popcount(s.cand[i]) < popcount(s.cand[best])) best = i
    }
    if (best < 0) {
      solutions.push(toGrid(s.placed))
      return solutions.length >= limit
    }
    for (const d of digitsOf(s.cand[best])) {
      const next = { cand: [...s.cand], placed: [...s.placed] }
      next.cand[best] = 1 << d
      if (go(next)) return true
    }
    return false
  }

  go(freshState())
  return { solutions, exhausted, visited: Math.min(visited, budget) }
}

/**
 * How many solutions `cages` have, counting no further than `limit`. Returns
 * `limit` when the search ran out of budget, so a puzzle that cannot be shown
 * to have one solution is never mistaken for one that does.
 */
export function countSolutions(cages: Cages, limit = 2): number {
  const { solutions, exhausted } = search(cages, limit)
  return exhausted ? Math.max(limit, solutions.length) : solutions.length
}

/** The first solution found, or `null` if there is none. */
export function solve(cages: Cages): Grid | null {
  return search(cages, 1).solutions[0] ?? null
}

// --- Full grids ------------------------------------------------------------

/**
 * A full, valid Sudoku grid filled at random: always the cell with the fewest
 * options next, digits tried in a shuffled order. A 9x9 grid never needs
 * much backtracking this way.
 */
export function randomGrid(rng: () => number): Grid {
  const g = Array<number>(CELLS).fill(0)
  const fill = (): boolean => {
    let best = -1
    let bestMask = 0
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue
      let mask = ALL
      for (const j of PEERS[i]) if (g[j]) mask &= ~(1 << g[j])
      if (best < 0 || popcount(mask) < popcount(bestMask)) {
        best = i
        bestMask = mask
        if (mask === 0) return false
      }
    }
    if (best < 0) return true
    const options = digitsOf(bestMask)
    for (let k = options.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1))
      ;[options[k], options[j]] = [options[j], options[k]]
    }
    for (const d of options) {
      g[best] = d
      if (fill()) return true
    }
    g[best] = 0
    return false
  }
  fill()
  return toGrid(g)
}
