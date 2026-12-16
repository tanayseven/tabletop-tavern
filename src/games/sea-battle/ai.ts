import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  around,
  beside,
  CELL_COUNT,
  columnOf,
  rowOf,
  SHIP_TYPES,
  shipCells,
  SIZE,
  type Orientation,
} from './fleet'
import { afloatKindsFromMarks, type Mark } from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// No level here can play perfectly -- the fleet is hidden -- so Hard's blurb
// promises strength, not a guaranteed win, unlike Tic Tac Toe's.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Fires at random, even straight after a hit.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Fires at random, then next to any hit until the ship sinks.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Hunts on a checkerboard and follows a line of hits.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Fires where ships are most likely to be. Strong, but beatable.',
  },
]

function untried(marks: readonly Mark[]): number[] {
  const cells: number[] = []
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    if (marks[cell] === 'untried') cells.push(cell)
  }
  return cells
}

/** Hits on ships that are still afloat. Sunk cells are marked `sunk`. */
function openHits(marks: readonly Mark[]): number[] {
  const cells: number[] = []
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    if (marks[cell] === 'hit') cells.push(cell)
  }
  return cells
}

/** Untried cells directly above, below, left or right of any of `hits`. */
function untriedBeside(
  marks: readonly Mark[],
  hits: readonly number[],
): number[] {
  const cells = new Set<number>()
  for (const hit of hits) {
    for (const near of beside(hit)) {
      if (marks[near] === 'untried') cells.add(near)
    }
  }
  return [...cells].sort((a, b) => a - b)
}

/**
 * The open hits joined to `start` side by side. Ships never touch, so these
 * are all one ship's.
 */
function shipHits(marks: readonly Mark[], start: number): number[] {
  const found = new Set([start])
  const queue = [start]
  while (queue.length > 0) {
    for (const near of beside(queue.pop()!)) {
      if (marks[near] === 'hit' && !found.has(near)) {
        found.add(near)
        queue.push(near)
      }
    }
  }
  return [...found].sort((a, b) => a - b)
}

function easyShot(marks: readonly Mark[], rng: Rng): number {
  const next = untriedBeside(marks, openHits(marks))
  return pick(next.length > 0 ? next : untried(marks), rng)
}

/** "Same colour as A1" on a checkerboard. */
function isHuntSquare(cell: number): boolean {
  return (rowOf(cell) + columnOf(cell)) % 2 === 0
}

function mediumShot(marks: readonly Mark[], rng: Rng): number {
  const hits = openHits(marks)
  if (hits.length > 0) {
    const ship = shipHits(marks, hits[0])
    if (ship.length >= 2) {
      // `ship` is sorted, so its first and last cells are the two ends of the
      // line; extend from whichever ends are still open.
      const across = rowOf(ship[0]) === rowOf(ship[1])
      const step = across ? 1 : SIZE
      const first = ship[0]
      const last = ship[ship.length - 1]
      const ends: number[] = []
      if ((across ? columnOf(first) : rowOf(first)) > 0) ends.push(first - step)
      if ((across ? columnOf(last) : rowOf(last)) < SIZE - 1) {
        ends.push(last + step)
      }
      const open = ends.filter((cell) => marks[cell] === 'untried')
      if (open.length > 0) return pick(open, rng)
    }
    const next = untriedBeside(marks, ship)
    if (next.length > 0) return pick(next, rng)
  }
  const all = untried(marks)
  const hunt = all.filter(isHuntSquare)
  return pick(hunt.length > 0 ? hunt : all, rng)
}

/**
 * How many ways the ships still afloat could lie across each cell, given the
 * marks. With an open hit, only ways passing through a hit count — weighted
 * by the square of how many hits they cover, so lines of hits pull hardest —
 * which makes Hard finish a ship it has found before looking elsewhere.
 *
 * Bounded: at most ten ships x two orientations x a hundred bows, each
 * checking a handful of cells, so well under a millisecond's work.
 */
export function shipCounts(marks: readonly Mark[]): number[] {
  const counts = Array<number>(CELL_COUNT).fill(0)
  const hunting = openHits(marks).length === 0
  for (const kind of afloatKindsFromMarks(marks)) {
    const { size } = SHIP_TYPES[kind]
    const orientations: Orientation[] =
      size === 1 ? ['across'] : ['across', 'down']
    for (const orientation of orientations) {
      for (let bow = 0; bow < CELL_COUNT; bow++) {
        const cells = shipCells(bow, size, orientation)
        if (!cells) continue
        // Only open sea or hits on an unsunk ship can hold an afloat ship.
        if (cells.some((c) => marks[c] !== 'untried' && marks[c] !== 'hit')) {
          continue
        }
        // A hit right next to the ship must be part of it: ships never touch.
        if (
          cells.some((c) =>
            around(c).some((n) => marks[n] === 'hit' && !cells.includes(n)),
          )
        ) {
          continue
        }
        const covered = cells.filter((c) => marks[c] === 'hit').length
        if (!hunting && covered === 0) continue
        const weight = hunting ? 1 : covered * covered
        for (const c of cells) if (marks[c] === 'untried') counts[c] += weight
      }
    }
  }
  return counts
}

function hardShot(marks: readonly Mark[], rng: Rng): number {
  const counts = shipCounts(marks)
  const all = untried(marks)
  const best = Math.max(...all.map((cell) => counts[cell]))
  if (best > 0)
    return pick(
      all.filter((cell) => counts[cell] === best),
      rng,
    )
  // Unreachable with honest marks, but never leave the computer without a shot.
  return easyShot(marks, rng)
}

/**
 * Picks the computer's next shot on a sea it knows only by `marks` — where it
 * has fired and what each shot returned. It is never shown the fleet, so its
 * choices can't depend on where unhit ships lie.
 *
 * Callers must check the game is still in progress first: a sea with no
 * untried cell left has no shot.
 */
export function chooseShot(
  marks: readonly Mark[],
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  switch (difficulty) {
    case 'very-easy':
      return pick(untried(marks), rng)
    case 'easy':
      return easyShot(marks, rng)
    case 'medium':
      return mediumShot(marks, rng)
    case 'hard':
      return hardShot(marks, rng)
  }
}
