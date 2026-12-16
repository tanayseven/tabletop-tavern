/**
 * The board: its winding numbering, the snakes and ladders on it, and the
 * rules every layout keeps.
 *
 * A layout is nothing but two lists of jumps. Everything else -- the drawing,
 * the square labels, the computer's planning -- is derived from them, so a
 * named layout and a random one are handled identically.
 */

/** The last square. Landing on it exactly wins. */
export const FINISH = 100

/** A token's position before its first move: off the board, below square 1. */
export const START = 0

export const BOARD_SIZE = 10

/** One snake or ladder: where it starts and where it takes a token. */
export interface Jump {
  readonly from: number
  readonly to: number
}

export interface Layout {
  /** Each ladder's foot to its top, so `to > from`. */
  readonly ladders: readonly Jump[]
  /** Each snake's head to its tail, so `to < from`. */
  readonly snakes: readonly Jump[]
}

export type LayoutId = 'classic' | 'long' | 'pit' | 'random'

export interface LayoutOption {
  id: LayoutId
  label: string
  blurb: string
}

export const LAYOUT_OPTIONS: readonly LayoutOption[] = [
  { id: 'classic', label: 'Classic-style', blurb: 'A balanced board.' },
  {
    id: 'long',
    label: 'Long ladders',
    blurb: 'A quick, forgiving game: five long ladders, six short snakes.',
  },
  {
    id: 'pit',
    label: 'Snake pit',
    blurb: 'A long, cruel game: four ladders and eleven snakes.',
  },
  {
    id: 'random',
    label: 'Random',
    blurb: 'A new board made from a seed number.',
  },
]

function jumps(pairs: Record<number, number>): Jump[] {
  return Object.entries(pairs).map(([from, to]) => ({ from: Number(from), to }))
}

/** The three layouts designed for this app, exactly as the design doc lists them. */
export const NAMED_LAYOUTS: Readonly<
  Record<Exclude<LayoutId, 'random'>, Layout>
> = {
  classic: {
    ladders: jumps({
      4: 25,
      9: 31,
      21: 42,
      28: 76,
      36: 57,
      50: 67,
      71: 92,
      80: 99,
    }),
    snakes: jumps({ 32: 10, 47: 26, 62: 18, 74: 53, 88: 24, 95: 56, 98: 79 }),
  },
  long: {
    ladders: jumps({ 2: 38, 7: 53, 15: 64, 33: 84, 41: 96 }),
    snakes: jumps({ 23: 12, 45: 34, 59: 47, 77: 66, 92: 83, 99: 88 }),
  },
  pit: {
    ladders: jumps({ 6: 27, 19: 40, 52: 73, 68: 89 }),
    snakes: jumps({
      17: 3,
      31: 8,
      44: 22,
      49: 11,
      58: 35,
      63: 42,
      79: 57,
      86: 65,
      91: 70,
      94: 51,
      97: 76,
    }),
  },
}

/** Limits that random layouts keep on top of the rules every layout keeps. */
export const RANDOM_LIMITS = {
  fewest: 6,
  most: 9,
  shortest: 10,
  longest: 40,
} as const

export const SEED_MIN = 1
export const SEED_MAX = 999_999

/** Where a square sits on screen: row 0 is the top, column 0 the left. */
export function squarePosition(square: number): {
  row: number
  column: number
} {
  const fromBottom = Math.floor((square - 1) / BOARD_SIZE)
  const along = (square - 1) % BOARD_SIZE
  return {
    row: BOARD_SIZE - 1 - fromBottom,
    // Even rows from the bottom run left to right, odd rows right to left.
    column: fromBottom % 2 === 0 ? along : BOARD_SIZE - 1 - along,
  }
}

/** The ladder whose foot is on `square`, if any. */
export function ladderAt(layout: Layout, square: number): Jump | undefined {
  return layout.ladders.find((jump) => jump.from === square)
}

/** The snake whose head is on `square`, if any. */
export function snakeAt(layout: Layout, square: number): Jump | undefined {
  return layout.snakes.find((jump) => jump.from === square)
}

/** Where a token finishing on `square` ends up after any snake or ladder. */
export function jumpTarget(layout: Layout, square: number): number {
  return (ladderAt(layout, square) ?? snakeAt(layout, square))?.to ?? square
}

/**
 * Every broken layout rule, in words. Empty when the layout is valid.
 *
 * The first three rules bind every layout; `random` adds the three that only
 * generated layouts keep.
 */
export function layoutProblems(layout: Layout, random = false): string[] {
  const problems: string[] = []
  const all = [...layout.ladders, ...layout.snakes]

  for (const { from, to } of layout.ladders) {
    if (to <= from) problems.push(`ladder ${from} to ${to} goes down`)
  }
  for (const { from, to } of layout.snakes) {
    if (to >= from) problems.push(`snake ${from} to ${to} goes up`)
  }

  // Rule 1: no square starts more than one snake or ladder.
  const starts = all.map((jump) => jump.from)
  for (const square of new Set(starts)) {
    if (starts.filter((s) => s === square).length > 1) {
      problems.push(`square ${square} starts more than one`)
    }
  }

  // Rule 2: nothing starts or ends on 1 or 100.
  for (const { from, to } of all) {
    if ([from, to].some((s) => s <= 1 || s >= FINISH)) {
      problems.push(`${from} to ${to} touches square 1 or ${FINISH}`)
    }
  }

  // Rule 3: no chains.
  for (const { from, to } of all) {
    if (starts.includes(to)) problems.push(`${from} to ${to} chains`)
  }

  if (!random) return problems

  // Rule 4: between 6 and 9 of each.
  for (const [name, list] of [
    ['ladders', layout.ladders],
    ['snakes', layout.snakes],
  ] as const) {
    if (
      list.length < RANDOM_LIMITS.fewest ||
      list.length > RANDOM_LIMITS.most
    ) {
      problems.push(`${list.length} ${name}`)
    }
  }

  // Rule 5: every span between 10 and 40 squares.
  for (const { from, to } of all) {
    const span = Math.abs(to - from)
    if (span < RANDOM_LIMITS.shortest || span > RANDOM_LIMITS.longest) {
      problems.push(`${from} to ${to} spans ${span}`)
    }
  }

  // Rule 6: no square used at either end by more than one.
  const ends = all.flatMap(({ from, to }) => [from, to])
  if (new Set(ends).size !== ends.length) {
    problems.push('a square is shared by two snakes or ladders')
  }

  return problems
}

/**
 * A small, fast seeded generator (mulberry32). The board must be reproducible
 * from its seed on any device, so this can't be `Math.random`.
 */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** True for a whole number the seed box accepts. */
export function isValidSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= SEED_MIN && seed <= SEED_MAX
}

/** A fresh seed for "New random layout". */
export function newSeed(rng: () => number = Math.random): number {
  return SEED_MIN + Math.floor(rng() * (SEED_MAX - SEED_MIN + 1))
}

/** How many placements to try before starting the whole board again. */
const PLACEMENT_TRIES = 2000

/**
 * The layout a seed always produces, keeping every layout rule.
 *
 * Construction keeps rule 6 (no square used twice), which implies rules 1 and
 * 3. Spans are drawn within the limits and ends are kept inside 2..99, which
 * covers rules 2 and 5. If the board fills up before both counts are reached
 * -- vanishingly rare with at most 36 of the 98 usable squares taken -- it
 * starts again from the same generator, so the result is still a function of
 * the seed alone.
 */
export function randomLayout(seed: number): Layout {
  const rng = seededRng(seed)
  const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))
  const { fewest, most, shortest, longest } = RANDOM_LIMITS

  for (;;) {
    const used = new Set<number>()
    const ladders: Jump[] = []
    const snakes: Jump[] = []
    const wantLadders = int(fewest, most)
    const wantSnakes = int(fewest, most)

    for (let tries = 0; ladders.length < wantLadders; tries++) {
      if (tries >= PLACEMENT_TRIES) break
      const span = int(shortest, longest)
      const from = int(2, FINISH - 1 - span)
      const to = from + span
      if (used.has(from) || used.has(to)) continue
      ladders.push({ from, to })
      used.add(from).add(to)
    }

    for (let tries = 0; snakes.length < wantSnakes; tries++) {
      if (tries >= PLACEMENT_TRIES) break
      const span = int(shortest, longest)
      const from = int(2 + span, FINISH - 1)
      const to = from - span
      if (used.has(from) || used.has(to)) continue
      snakes.push({ from, to })
      used.add(from).add(to)
    }

    if (ladders.length === wantLadders && snakes.length === wantSnakes) {
      const byStart = (a: Jump, b: Jump) => a.from - b.from
      return { ladders: ladders.sort(byStart), snakes: snakes.sort(byStart) }
    }
  }
}

/** The layout a setup choice stands for. */
export function layoutFor(id: LayoutId, seed: number): Layout {
  return id === 'random' ? randomLayout(seed) : NAMED_LAYOUTS[id]
}
