import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { geometryOf, type Game, type Geometry } from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Draws any line at random, and often leaves boxes for you.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Takes every box it can, otherwise draws at random.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb:
      "Avoids drawing a box's third side and gives away as little as it can, but doesn't play the chains.",
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Plays the chain game and keeps control late on. Strong, but beatable by a player who counts chains early.',
  },
]

/**
 * Hard looks ahead through the safe lines only once this few remain. Earlier
 * than that the tree is far too wide to search in the time a move is allowed.
 */
export const HARD_SEARCH_FROM = 12

/**
 * Positions Hard may examine in one look-ahead. Past this it gives up and
 * draws any safe line, so a move is never slower than this many visits.
 */
export const HARD_NODE_BUDGET = 20_000

/**
 * The computer players work on the drawn lines alone, so they can try lines
 * on a scratch copy without building whole `Game`s. Who owns a claimed box
 * never matters to the next line.
 */
type Lines = readonly boolean[]

function openSides(g: Geometry, drawn: Lines, box: number): number {
  let open = 0
  for (const l of g.boxLines[box]) if (!drawn[l]) open += 1
  return open
}

function openLinesOf(g: Geometry, drawn: Lines, box: number): number[] {
  return g.boxLines[box].filter((l) => !drawn[l])
}

function allOpen(drawn: Lines): number[] {
  const open: number[] = []
  drawn.forEach((d, i) => {
    if (!d) open.push(i)
  })
  return open
}

function freeBoxesOf(g: Geometry, drawn: Lines): number[] {
  const free: number[] = []
  for (let b = 0; b < g.boxLines.length; b++) {
    if (openSides(g, drawn, b) === 1) free.push(b)
  }
  return free
}

/** A line that draws no box's third side, so it hands nothing over. */
function isSafe(g: Geometry, drawn: Lines, line: number): boolean {
  return g.lines[line].boxes.every((b) => openSides(g, drawn, b) >= 3)
}

function safeLinesOf(g: Geometry, drawn: Lines): number[] {
  return allOpen(drawn).filter((l) => isSafe(g, drawn, l))
}

/** Boxes with three sides drawn, which anyone may take. */
export function freeBoxes(game: Game): number[] {
  return freeBoxesOf(geometryOf(game.size), game.drawn)
}

export function safeLines(game: Game): number[] {
  return safeLinesOf(geometryOf(game.size), game.drawn)
}

/**
 * How many boxes the next player could take, one after another, if `line` is
 * drawn now. Counts greedily, which is exactly right for the chains and loops
 * the late game is made of.
 */
function giveawayOf(g: Geometry, drawn: Lines, line: number): number {
  const t = [...drawn]
  t[line] = true
  let gain = 0
  for (;;) {
    const box = freeBoxesOf(g, t)[0]
    if (box === undefined) return gain
    const take = openLinesOf(g, t, box)[0]
    t[take] = true
    gain += g.lines[take].boxes.filter((b) => openSides(g, t, b) === 0).length
  }
}

export function giveaway(game: Game, line: number): number {
  return giveawayOf(geometryOf(game.size), game.drawn, line)
}

function fewestGiven(g: Geometry, drawn: Lines, rng: Rng): number {
  const scored = allOpen(drawn).map((l) => ({
    line: l,
    given: giveawayOf(g, drawn, l),
  }))
  const least = Math.min(...scored.map((s) => s.given))
  return pick(
    scored.filter((s) => s.given === least).map((s) => s.line),
    rng,
  )
}

/** A run of boxes the late game is made of: open at the ends, or a loop. */
export interface Component {
  readonly kind: 'chain' | 'loop'
  readonly length: number
  readonly lines: readonly number[]
  /** A chain's open lines on the board's edge — where it is opened. */
  readonly ends: readonly number[]
}

/**
 * Splits a position where every unclaimed box has exactly two open sides into
 * its chains and loops. `null` if any box has more or fewer — several chains
 * meeting at one box, which this simple model can't value.
 */
function decompose(g: Geometry, drawn: Lines): Component[] | null {
  const live: number[] = []
  for (let b = 0; b < g.boxLines.length; b++) {
    const open = openSides(g, drawn, b)
    if (open === 0) continue
    if (open !== 2) return null
    live.push(b)
  }

  const seen = new Set<number>()
  const components: Component[] = []
  for (const start of live) {
    if (seen.has(start)) continue
    seen.add(start)
    const stack = [start]
    const lines = new Set<number>()
    let length = 0
    while (stack.length > 0) {
      const box = stack.pop()!
      length += 1
      for (const l of openLinesOf(g, drawn, box)) {
        lines.add(l)
        for (const next of g.lines[l].boxes) {
          if (!seen.has(next)) {
            seen.add(next)
            stack.push(next)
          }
        }
      }
    }
    // Every box here has two open sides, so the component is a path or a
    // cycle, and a path can only end on the edge: a line into a claimed box
    // would already be drawn.
    const ends = [...lines].filter((l) => g.lines[l].boxes.length === 1)
    components.push({
      kind: ends.length > 0 ? 'chain' : 'loop',
      length,
      lines: [...lines],
      ends,
    })
  }
  return components
}

/**
 * What the player who is handed an opened `c` nets from here, if both sides
 * play the rest perfectly: either take it all and open the next one
 * themselves, or keep control — take all but the last two boxes (four, for a
 * loop), hand those back, and make the other side open the next one. `rest`
 * is the value of the remaining components to whoever must open them.
 */
function replyValue(c: Component, rest: number): number {
  if (c.kind === 'loop') return Math.max(c.length + rest, c.length - 8 - rest)
  if (c.length >= 3) return Math.max(c.length + rest, c.length - 4 - rest)
  return c.length + rest
}

/**
 * Net boxes for the player who must open one of `components`, both sides
 * playing perfectly. Depends only on the kinds and lengths, which is what the
 * memo is keyed by.
 */
function chainValue(
  components: readonly Component[],
  memo: Map<string, number>,
): number {
  if (components.length === 0) return 0
  const key = components
    .map((c) => `${c.kind[0]}${c.length}`)
    .sort()
    .join()
  const cached = memo.get(key)
  if (cached !== undefined) return cached

  let best = -Infinity
  components.forEach((c, i) => {
    const rest = chainValue(
      components.filter((_, j) => j !== i),
      memo,
    )
    best = Math.max(best, -replyValue(c, rest))
  })
  memo.set(key, best)
  return best
}

/**
 * The line that opens `c` giving away the least control. A two-box chain is
 * opened in the middle, so the other side can't hand the pair back.
 */
function openingLine(g: Geometry, c: Component): number {
  if (c.kind === 'chain' && c.length === 2) {
    return c.lines.find((l) => g.lines[l].boxes.length === 2) ?? c.ends[0]
  }
  if (c.kind === 'chain') return c.ends[0]
  return c.lines[0]
}

/**
 * Looks along the chain starting at free box `box`. Usually the answer is just
 * to take it (`take`). When exactly two boxes of a chain are left — or four of
 * a loop — it also offers `deal`: the line that leaves them for the other side
 * instead, keeping control.
 */
function run(
  g: Geometry,
  drawn: Lines,
  box: number,
): { take: number; deal?: number; size?: number; boxes?: number[] } {
  const l = openLinesOf(g, drawn, box)[0]
  const next = g.lines[l].boxes.find((b) => b !== box)
  if (next === undefined || openSides(g, drawn, next) !== 2) return { take: l }
  const l2 = openLinesOf(g, drawn, next).find((x) => x !== l)!
  const after = g.lines[l2].boxes.find((b) => b !== next)
  if (after === undefined) {
    return { take: l, deal: l2, size: 2, boxes: [box, next] }
  }
  if (openSides(g, drawn, after) === 2) {
    const l3 = openLinesOf(g, drawn, after).find((x) => x !== l2)!
    const last = g.lines[l3].boxes.find((b) => b !== after)
    if (last !== undefined && last !== box && openSides(g, drawn, last) === 1) {
      return { take: l, deal: l2, size: 4, boxes: [box, next, after, last] }
    }
  }
  return { take: l }
}

/** Hard with a free box: take it, unless handing the last ones back pays. */
function hardCapture(g: Geometry, drawn: Lines, free: number[]): number {
  const runs = free.map((b) => run(g, drawn, b))
  const plain = runs.find((r) => r.deal === undefined)
  if (plain) return plain.take

  const distinct = new Set(runs.map((r) => [...r.boxes!].sort().join()))
  if (distinct.size > 1) return runs[0].take

  const r = runs[0]
  const t = [...drawn]
  for (const b of r.boxes!) for (const l of openLinesOf(g, t, b)) t[l] = true
  if (freeBoxesOf(g, t).length > 0 || safeLinesOf(g, t).length > 0) {
    return r.take
  }
  const components = decompose(g, t)
  if (!components || components.length === 0) return r.take

  // Whoever ends up with the move after this must open what is left.
  const rest = chainValue(components, new Map())
  const size = r.size!
  return -size - rest > size + rest ? r.deal! : r.take
}

/**
 * Hard with safe lines left: when few remain, search them all — both sides
 * drawing only safe lines — for the one that leaves the other player to open
 * the first chain. Gives up and draws at random if the search runs over
 * budget.
 */
function hardSafe(g: Geometry, drawn: Lines, safe: number[], rng: Rng): number {
  if (safe.length > HARD_SEARCH_FROM) return pick(safe, rng)

  const memo = new Map<string, number>()
  const values = new Map<string, number>()
  let nodes = 0

  /** Net boxes to the player to move, or `null` once over budget. */
  function value(position: boolean[]): number | null {
    const key = position.map((d) => (d ? 1 : 0)).join('')
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    if (++nodes > HARD_NODE_BUDGET) return null

    const next = safeLinesOf(g, position)
    let v: number
    if (next.length === 0) {
      const components = decompose(g, position)
      v = components ? chainValue(components, values) : 0
    } else {
      v = -Infinity
      for (const l of next) {
        position[l] = true
        const child = value(position)
        position[l] = false
        if (child === null) return null
        v = Math.max(v, -child)
      }
    }
    memo.set(key, v)
    return v
  }

  const scored: { line: number; score: number }[] = []
  const position = [...drawn]
  for (const l of safe) {
    position[l] = true
    const v = value(position)
    position[l] = false
    if (v === null) return pick(safe, rng)
    scored.push({ line: l, score: -v })
  }
  const best = Math.max(...scored.map((s) => s.score))
  return pick(
    scored.filter((s) => s.score === best).map((s) => s.line),
    rng,
  )
}

function hardMove(g: Geometry, drawn: Lines, rng: Rng): number {
  const free = freeBoxesOf(g, drawn)
  if (free.length > 0) return hardCapture(g, drawn, free)

  const safe = safeLinesOf(g, drawn)
  if (safe.length > 0) return hardSafe(g, drawn, safe, rng)

  const components = decompose(g, drawn)
  if (!components) return fewestGiven(g, drawn, rng)

  const values = new Map<string, number>()
  const scored = components.map((c, i) => ({
    c,
    score: -replyValue(
      c,
      chainValue(
        components.filter((_, j) => j !== i),
        values,
      ),
    ),
  }))
  const best = Math.max(...scored.map((s) => s.score))
  return openingLine(
    g,
    pick(
      scored.filter((s) => s.score === best),
      rng,
    ).c,
  )
}

/**
 * Picks the next line for whoever's turn it is, at the given difficulty.
 * Callers must check the game is still in progress first — a finished board
 * has no line left to draw.
 */
export function chooseLine(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  const g = geometryOf(game.size)
  const drawn = game.drawn
  switch (difficulty) {
    case 'very-easy':
      return pick(allOpen(drawn), rng)
    case 'easy': {
      const free = freeBoxesOf(g, drawn)
      if (free.length > 0) return openLinesOf(g, drawn, free[0])[0]
      return pick(allOpen(drawn), rng)
    }
    case 'medium': {
      const free = freeBoxesOf(g, drawn)
      if (free.length > 0) return openLinesOf(g, drawn, free[0])[0]
      const safe = safeLinesOf(g, drawn)
      if (safe.length > 0) return pick(safe, rng)
      return fewestGiven(g, drawn, rng)
    }
    case 'hard':
      return hardMove(g, drawn, rng)
  }
}
