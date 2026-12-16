import type { Rng } from '../shared/difficulty'

/**
 * Backgammon's rules, with no knowledge of the screen.
 *
 * Each side counts the points from its own end, as the doc does: its point 1
 * is deepest in its home board and its point 24 the furthest away, so one
 * side's point n is the other side's point 25 - n. Index 25 of a side's array
 * is its bar and index 0 its borne-off tray, which makes "move by d" plain
 * subtraction for both sides and keeps every rule below side-agnostic. Which
 * side is drawn at the bottom is the component's business, not this module's.
 */

export type Side = 'light' | 'dark'

export const BAR = 25
export const OFF = 0
export const CHECKERS = 15

/** Checkers per index: 0 borne off, 1-24 the side's own points, 25 the bar. */
export type Points = readonly number[]

export interface Position {
  readonly light: Points
  readonly dark: Points
}

/** A few checkers by own point number; anything not placed is borne off. */
export type Layout = Readonly<Record<number, number>>

export const START_LAYOUT: Layout = { 24: 2, 13: 5, 8: 3, 6: 5 }

export type Roll = readonly [number, number]

/** One checker moved by one die. `to` is 0 for bearing off. */
export interface Step {
  from: number
  to: number
  die: number
}

export interface PlayedStep extends Step {
  hit: boolean
}

export function other(side: Side): Side {
  return side === 'light' ? 'dark' : 'light'
}

function layoutPoints(layout: Layout): number[] {
  const points = new Array<number>(26).fill(0)
  let placed = 0
  for (const [index, count] of Object.entries(layout)) {
    points[+index] = count
    placed += count
  }
  if (placed > CHECKERS) throw new Error('more than 15 checkers')
  points[OFF] = CHECKERS - placed
  return points
}

/** Builds a position from each side's own numbering, as the doc writes them. */
export function positionOf(light: Layout, dark: Layout): Position {
  return { light: layoutPoints(light), dark: layoutPoints(dark) }
}

export function startPosition(): Position {
  return positionOf(START_LAYOUT, START_LAYOUT)
}

/** The distance a side still has to travel. Information only. */
export function pips(position: Position, side: Side): number {
  const points = position[side]
  let total = 0
  for (let i = 1; i <= BAR; i++) total += i * points[i]
  return total
}

/** All fifteen in the home board or already off: bearing off is allowed. */
export function allHome(points: Points): boolean {
  for (let i = 7; i <= BAR; i++) if (points[i]) return false
  return true
}

/** The furthest-back occupied index (25 for the bar), or 0 if none. */
export function highestPoint(points: Points): number {
  for (let i = BAR; i >= 1; i--) if (points[i]) return i
  return 0
}

/**
 * Where a checker of `side` on `from` lands with `die`: a point, 0 for borne
 * off, or `null` when the move isn't allowed. This is the single-step rule
 * only; using the dice in full is `legalSteps`'s job.
 */
export function target(
  position: Position,
  side: Side,
  from: number,
  die: number,
): number | null {
  const own = position[side]
  if (from < 1 || from > BAR || !own[from]) return null
  // Everything waits while a checker is on the bar.
  if (own[BAR] && from !== BAR) return null
  const to = from - die
  if (to >= 1) {
    // The opponent's checkers on our point `to` sit on their 25 - to.
    return position[other(side)][25 - to] >= 2 ? null : to
  }
  if (!allHome(own)) return null
  if (to === 0) return OFF
  // A higher die only bears off from the furthest-back checker.
  return highestPoint(own) === from ? OFF : null
}

/** Applies one step without checking it. Hits a lone opposing checker. */
export function applyStep(
  position: Position,
  side: Side,
  step: Step,
): { position: Position; hit: boolean } {
  const own = [...position[side]]
  const opp = [...position[other(side)]]
  let hit = false
  own[step.from] -= 1
  if (step.to === OFF) {
    own[OFF] += 1
  } else {
    own[step.to] += 1
    if (opp[25 - step.to] === 1) {
      opp[25 - step.to] = 0
      opp[BAR] += 1
      hit = true
    }
  }
  const next =
    side === 'light' ? { light: own, dark: opp } : { light: opp, dark: own }
  return { position: next, hit }
}

/** The moves a roll gives: two dice, or four of a double. */
export function diceFor(roll: Roll): number[] {
  const [a, b] = roll
  return a === b ? [a, a, a, a] : [a, b]
}

export function rollDie(rng: Rng): number {
  return Math.min(6, 1 + Math.floor(rng() * 6))
}

function removeOne(dice: readonly number[], die: number): number[] {
  const at = dice.indexOf(die)
  return [...dice.slice(0, at), ...dice.slice(at + 1)]
}

function keyOf(position: Position): string {
  return `${position.light.join(',')}|${position.dark.join(',')}`
}

function won(position: Position, side: Side): boolean {
  return position[side][OFF] === CHECKERS
}

/** Every single step `side` could take with one of `dice`, ignoring the rest. */
function candidateSteps(
  position: Position,
  side: Side,
  dice: readonly number[],
): Step[] {
  const steps: Step[] = []
  for (const die of new Set(dice)) {
    for (let from = BAR; from >= 1; from--) {
      const to = target(position, side, from, die)
      if (to !== null) steps.push({ from, to, die })
    }
  }
  return steps
}

/**
 * The most dice `side` can use from here. Bearing off the last checker counts
 * as using everything: the game ends at once, "even with dice left unplayed",
 * so a winning step must never lose out to a longer non-winning one.
 */
function maxUse(
  position: Position,
  side: Side,
  dice: readonly number[],
  memo: Map<string, number>,
): number {
  if (dice.length === 0) return 0
  const key = `${[...dice].sort().join('')}:${keyOf(position)}`
  const seen = memo.get(key)
  if (seen !== undefined) return seen

  let best = 0
  for (const step of candidateSteps(position, side, dice)) {
    const next = applyStep(position, side, step).position
    const used = won(next, side)
      ? dice.length
      : 1 + maxUse(next, side, removeOne(dice, step.die), memo)
    if (used > best) best = used
    if (best === dice.length) break
  }
  memo.set(key, best)
  return best
}

/**
 * The steps `side` may take now: those that keep a full use of the dice
 * possible. When either die could be played but not both, only the larger is
 * offered if it can be played at all.
 */
export function legalSteps(
  position: Position,
  side: Side,
  dice: readonly number[],
): Step[] {
  const memo = new Map<string, number>()
  const most = maxUse(position, side, dice, memo)
  if (most === 0) return []

  let steps = candidateSteps(position, side, dice).filter((step) => {
    const next = applyStep(position, side, step).position
    if (won(next, side)) return true
    return 1 + maxUse(next, side, removeOne(dice, step.die), memo) === most
  })

  if (most === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const larger = Math.max(dice[0], dice[1])
    if (steps.some((s) => s.die === larger)) {
      steps = steps.filter((s) => s.die === larger)
    }
  }
  return steps
}

/** One complete turn's worth of steps and where it leaves the board. */
export interface Play {
  steps: readonly PlayedStep[]
  position: Position
  hits: number
}

/** Counts the positions a search visits, so a caller can cap its work. */
export interface Budget {
  nodes: number
}

/**
 * Every distinct finished position `side` can reach with `dice`, each with one
 * way of getting there. Built by walking all orders once and then keeping only
 * the plays that use the dice in full -- cheaper than asking `legalSteps` at
 * every node, which matters because the computer calls this hundreds of times.
 */
export function allPlays(
  position: Position,
  side: Side,
  dice: readonly number[],
  budget: Budget = { nodes: 0 },
): Play[] {
  const leaves = new Map<string, Play & { used: number }>()
  const visited = new Set<string>()
  const total = dice.length

  const walk = (
    at: Position,
    left: readonly number[],
    steps: PlayedStep[],
    hits: number,
  ) => {
    budget.nodes += 1
    const key = `${keyOf(at)}#${[...left].sort().join('')}`
    if (visited.has(key)) return
    visited.add(key)

    const candidates =
      left.length && !won(at, side) ? candidateSteps(at, side, left) : []
    if (candidates.length === 0) {
      const used = won(at, side) ? total : total - left.length
      const leafKey = keyOf(at)
      const known = leaves.get(leafKey)
      if (!known || known.used < used) {
        leaves.set(leafKey, { steps, position: at, hits, used })
      }
      return
    }
    for (const step of candidates) {
      const { position: next, hit } = applyStep(at, side, step)
      walk(
        next,
        removeOne(left, step.die),
        [...steps, { ...step, hit }],
        hits + (hit ? 1 : 0),
      )
    }
  }
  walk(position, dice, [], 0)

  const all = [...leaves.values()]
  const most = Math.max(0, ...all.map((p) => p.used))
  if (most === 0) return []

  let plays = all.filter((p) => p.used === most)
  if (most === 1 && total === 2 && dice[0] !== dice[1]) {
    const larger = Math.max(dice[0], dice[1])
    const big = plays.filter((p) => p.steps[0].die === larger)
    if (big.length) plays = big
  }
  return plays.map(({ steps, position: end, hits }) => ({
    steps,
    position: end,
    hits,
  }))
}

/** 1 for a single game, 2 for a gammon, 3 for a backgammon. */
export function resultOf(position: Position, winner: Side): 1 | 2 | 3 {
  const loser = position[other(winner)]
  if (loser[OFF] > 0) return 1
  if (loser[BAR]) return 3
  // The winner's home board is the loser's points 19 to 24.
  for (let i = 19; i <= 24; i++) if (loser[i]) return 3
  return 2
}

// ---- The game: turns, dice and undo on top of the rules above ----

export type Phase = 'opening' | 'roll' | 'move' | 'over'

/** The last thing that happened, for the status line to describe. */
export type GameEvent =
  | { kind: 'opening-tie'; die: number }
  | { kind: 'opening'; light: number; dark: number; first: Side }
  | {
      kind: 'played'
      side: Side
      roll: Roll
      steps: readonly PlayedStep[]
      unused: readonly number[]
    }
  | { kind: 'no-move'; side: Side; roll: Roll }

export interface Result {
  winner: Side
  points: 1 | 2 | 3
}

interface Snapshot {
  position: Position
  dice: readonly number[]
  played: readonly PlayedStep[]
}

export interface Game {
  position: Position
  phase: Phase
  /** `null` only before the opening roll has decided who starts. */
  turn: Side | null
  /** The dice thrown for the current (or last) turn, for display. */
  roll: Roll | null
  /** The dice still to play this turn. */
  dice: readonly number[]
  /** The steps taken so far this turn, in order. */
  played: readonly PlayedStep[]
  /** One entry per step this turn, so Undo can take it back. */
  history: readonly Snapshot[]
  last: GameEvent | null
  result: Result | null
}

export function newGame(position: Position = startPosition()): Game {
  return {
    position,
    phase: 'opening',
    turn: null,
    roll: null,
    dice: [],
    played: [],
    history: [],
    last: null,
    result: null,
  }
}

function passTo(game: Game, side: Side, last: GameEvent): Game {
  return {
    ...game,
    phase: 'roll',
    turn: side,
    dice: [],
    played: [],
    history: [],
    last,
  }
}

/** Starts `side`'s turn with `roll`, passing at once if nothing can move. */
function beginTurn(game: Game, side: Side, roll: Roll): Game {
  const dice = diceFor(roll)
  const started: Game = {
    ...game,
    phase: 'move',
    turn: side,
    roll,
    dice,
    played: [],
    history: [],
  }
  if (legalSteps(game.position, side, dice).length === 0) {
    return passTo(started, other(side), { kind: 'no-move', side, roll })
  }
  return started
}

/**
 * Each side throws one die; a tie throws again, otherwise the higher die
 * starts and plays both numbers as its first roll.
 */
export function openingRoll(game: Game, light: number, dark: number): Game {
  if (game.phase !== 'opening') return game
  if (light === dark) {
    return { ...game, roll: null, last: { kind: 'opening-tie', die: light } }
  }
  const first: Side = light > dark ? 'light' : 'dark'
  const roll: Roll = [Math.max(light, dark), Math.min(light, dark)]
  return beginTurn(
    { ...game, last: { kind: 'opening', light, dark, first } },
    first,
    roll,
  )
}

/** The side to move rolls both dice. */
export function rollDice(game: Game, roll: Roll): Game {
  if (game.phase !== 'roll' || game.turn === null) return game
  return beginTurn(game, game.turn, roll)
}

/** A test and preset helper: `side` to move with `roll` from `position`. */
export function gameAt(position: Position, side: Side, roll: Roll): Game {
  return beginTurn(newGame(position), side, roll)
}

/** The steps the side to move may take right now. */
export function currentSteps(game: Game): Step[] {
  if (game.phase !== 'move' || game.turn === null) return []
  return legalSteps(game.position, game.turn, game.dice)
}

/**
 * Moves a checker from `from` to `to` (own numbering of the side to move).
 * When two dice would both do -- only possible when bearing off -- the smaller
 * is spent, keeping the larger for later. An illegal move returns `game`
 * unchanged, which is how the caller tells.
 */
export function move(game: Game, from: number, to: number): Game {
  const options = currentSteps(game).filter(
    (s) => s.from === from && s.to === to,
  )
  if (options.length === 0) return game
  return moveStep(
    game,
    options.reduce((a, b) => (b.die < a.die ? b : a)),
  )
}

/** Takes exactly `step`, die included, if it is legal now. */
export function moveStep(game: Game, step: Step): Game {
  const side = game.turn
  if (game.phase !== 'move' || side === null) return game
  const legal = currentSteps(game).some(
    (s) => s.from === step.from && s.to === step.to && s.die === step.die,
  )
  if (!legal) return game

  const { position, hit } = applyStep(game.position, side, step)
  const played = [...game.played, { ...step, hit }]
  const dice = removeOne(game.dice, step.die)
  const moved: Game = {
    ...game,
    position,
    dice,
    played,
    history: [
      ...game.history,
      { position: game.position, dice: game.dice, played: game.played },
    ],
  }

  if (won(position, side)) {
    return {
      ...moved,
      phase: 'over',
      dice: [],
      history: [],
      result: { winner: side, points: resultOf(position, side) },
    }
  }
  if (legalSteps(position, side, dice).length === 0) {
    return passTo(moved, other(side), {
      kind: 'played',
      side,
      roll: game.roll ?? [step.die, step.die],
      steps: played,
      unused: dice,
    })
  }
  return moved
}

/** Plays a whole turn's steps in order, as the computer does. */
export function playSteps(game: Game, steps: readonly Step[]): Game {
  let next = game
  for (const step of steps) {
    const after = moveStep(next, step)
    if (after === next) break
    next = after
  }
  return next
}

/** Takes back the last step of this turn. A finished turn can't be undone. */
export function undo(game: Game): Game {
  if (game.phase !== 'move' || game.history.length === 0) return game
  const previous = game.history[game.history.length - 1]
  return {
    ...game,
    position: previous.position,
    dice: previous.dice,
    played: previous.played,
    history: game.history.slice(0, -1),
  }
}
