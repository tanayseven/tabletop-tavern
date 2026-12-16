import type { Rng } from '../shared/difficulty'

/**
 * The traditional twelve-box game of Yacht: five dice, up to three rolls a
 * turn, and one box of the score sheet filled every turn until all twelve are
 * used. No bonuses of any kind — those are a later rule set, per the design
 * doc.
 *
 * Every function here is pure and returns a fresh game, or the very same game
 * when the action is not allowed, so a caller can spot an illegal action by
 * identity. Randomness never happens in here: a roll is handed the faces it
 * lands on, which is what lets the tests fix the dice.
 */

export const DICE = 5
export const FACES = 6
export const MAX_ROLLS = 3
export const MAX_PLAYERS = 4

export type PlayerCount = 1 | 2 | 3 | 4

export type Box =
  | 'ones'
  | 'twos'
  | 'threes'
  | 'fours'
  | 'fives'
  | 'sixes'
  | 'full-house'
  | 'four-of-a-kind'
  | 'little-straight'
  | 'big-straight'
  | 'choice'
  | 'yacht'

export interface BoxInfo {
  readonly id: Box
  readonly name: string
  /** What the sheet shows when the window is too narrow for `name`. */
  readonly short: string
}

/** The sheet, top to bottom. "Earlier on the sheet" means earlier in here. */
export const BOXES: readonly BoxInfo[] = [
  { id: 'ones', name: 'Ones', short: 'Ones' },
  { id: 'twos', name: 'Twos', short: 'Twos' },
  { id: 'threes', name: 'Threes', short: 'Threes' },
  { id: 'fours', name: 'Fours', short: 'Fours' },
  { id: 'fives', name: 'Fives', short: 'Fives' },
  { id: 'sixes', name: 'Sixes', short: 'Sixes' },
  { id: 'full-house', name: 'Full House', short: 'Full House' },
  { id: 'four-of-a-kind', name: 'Four of a Kind', short: '4 of a Kind' },
  { id: 'little-straight', name: 'Little Straight', short: 'Little Str.' },
  { id: 'big-straight', name: 'Big Straight', short: 'Big Str.' },
  { id: 'choice', name: 'Choice', short: 'Choice' },
  { id: 'yacht', name: 'Yacht', short: 'Yacht' },
]

export const BOX_IDS: readonly Box[] = BOXES.map((b) => b.id)

export function boxName(box: Box): string {
  return BOXES.find((b) => b.id === box)!.name
}

/** The face each of the six upper boxes counts. */
const FACE_OF: Partial<Record<Box, number>> = {
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6,
}

/** How many dice show each face; index 0 is unused so faces index directly. */
export function faceCounts(dice: readonly number[]): number[] {
  const counts = Array<number>(FACES + 1).fill(0)
  for (const face of dice) counts[face]++
  return counts
}

function sum(dice: readonly number[]): number {
  return dice.reduce((total, face) => total + face, 0)
}

function isRun(counts: readonly number[], from: number): boolean {
  for (let face = from; face < from + DICE; face++) {
    if (counts[face] !== 1) return false
  }
  return true
}

/** What five dice are worth in `box`. Dice that fit nothing score 0. */
export function score(box: Box, dice: readonly number[]): number {
  const counts = faceCounts(dice)
  const face = FACE_OF[box]
  if (face !== undefined) return face * counts[face]
  switch (box) {
    case 'full-house':
      // Three and two of different faces; five of a kind is not one.
      return counts.includes(3) && counts.includes(2) ? sum(dice) : 0
    case 'four-of-a-kind': {
      // Only the four matching dice count, so five of a kind scores four.
      const four = counts.findIndex((n, f) => f > 0 && n >= 4)
      return four > 0 ? 4 * four : 0
    }
    case 'little-straight':
      return isRun(counts, 1) ? 30 : 0
    case 'big-straight':
      return isRun(counts, 2) ? 30 : 0
    case 'choice':
      return sum(dice)
    case 'yacht':
      return counts.includes(DICE) ? 50 : 0
    default:
      return 0
  }
}

/** One player's column: `null` for an empty box. */
export type Sheet = Readonly<Record<Box, number | null>>

export function emptySheet(): Sheet {
  return Object.fromEntries(BOX_IDS.map((box) => [box, null])) as Record<
    Box,
    null
  >
}

export function openBoxes(sheet: Sheet): Box[] {
  return BOX_IDS.filter((box) => sheet[box] === null)
}

export function total(sheet: Sheet): number {
  return BOX_IDS.reduce((acc, box) => acc + (sheet[box] ?? 0), 0)
}

/** The last box filled, for the status line. */
export interface Scored {
  readonly seat: number
  readonly box: Box
  readonly points: number
  readonly rolls: number
}

export interface Game {
  /** One column per seat, in seat order. */
  readonly sheets: readonly Sheet[]
  /** The seat to play. Left on the last scorer once the game is over. */
  readonly turn: number
  /** Who opened this game; Play Again passes it to the next seat. */
  readonly first: number
  /** Faces 1–6, or 0 for a die not rolled yet this turn. */
  readonly dice: readonly number[]
  readonly held: readonly boolean[]
  /** Rolls used this turn, 0 to 3. */
  readonly rolls: number
  readonly last: Scored | null
}

export function newGame(players: PlayerCount, first = 0): Game {
  return {
    sheets: Array.from({ length: players }, emptySheet),
    turn: first,
    first,
    dice: Array<number>(DICE).fill(0),
    held: Array<boolean>(DICE).fill(false),
    rolls: 0,
    last: null,
  }
}

/** Over once every box on every sheet is filled — twelve turns each. */
export function isOver(game: Game): boolean {
  return game.sheets.every((sheet) => openBoxes(sheet).length === 0)
}

export function canRoll(game: Game): boolean {
  return !isOver(game) && game.rolls < MAX_ROLLS
}

/** Holding is only meaningful between rolls: after the first, before the third. */
export function canHold(game: Game): boolean {
  return !isOver(game) && game.rolls > 0 && game.rolls < MAX_ROLLS
}

/** A box can be filled after any roll, never before the first. */
export function canScore(game: Game): boolean {
  return !isOver(game) && game.rolls > 0
}

/** Five random faces. Only the ones landing on unheld dice are used. */
export function rollFaces(rng: Rng = Math.random): number[] {
  return Array.from({ length: DICE }, () => 1 + Math.floor(rng() * FACES))
}

/**
 * Rolls every die that is not held — all five on a turn's first roll — and
 * each one lands on the face in its own position of `faces`. Held dice keep
 * their value whatever `faces` says.
 */
export function roll(game: Game, faces: readonly number[]): Game {
  if (!canRoll(game)) return game
  const fresh = game.rolls === 0
  return {
    ...game,
    dice: game.dice.map((face, i) =>
      fresh || !game.held[i] ? faces[i] : face,
    ),
    held: fresh ? Array<boolean>(DICE).fill(false) : game.held,
    rolls: game.rolls + 1,
  }
}

/** Holds or releases one die. Any hold can be changed until the next roll. */
export function toggleHold(game: Game, die: number): Game {
  if (!canHold(game) || die < 0 || die >= DICE) return game
  return { ...game, held: game.held.map((h, i) => (i === die ? !h : h)) }
}

/** Sets every hold at once, as a computer player does. */
export function setHolds(game: Game, held: readonly boolean[]): Game {
  if (!canHold(game)) return game
  return { ...game, held: [...held] }
}

/**
 * Writes the dice into an empty box of the player to move and ends the turn.
 * A box the dice don't fit takes a 0; a filled box can never be chosen again.
 */
export function choose(game: Game, box: Box): Game {
  if (!canScore(game)) return game
  const sheet = game.sheets[game.turn]
  if (sheet[box] !== null) return game
  const points = score(box, game.dice)
  const sheets = game.sheets.map((s, seat) =>
    seat === game.turn ? { ...s, [box]: points } : s,
  )
  const next: Game = {
    ...game,
    sheets,
    dice: Array<number>(DICE).fill(0),
    held: Array<boolean>(DICE).fill(false),
    rolls: 0,
    last: { seat: game.turn, box, points, rolls: game.rolls },
  }
  if (isOver(next)) return next
  return { ...next, turn: (game.turn + 1) % sheets.length }
}

/** Every seat on the highest total; several means a shared win. */
export function leaders(game: Game): number[] {
  const totals = game.sheets.map(total)
  const top = Math.max(...totals)
  return totals.flatMap((t, seat) => (t === top ? [seat] : []))
}

/** Same seats on a clean sheet, the first turn moving on to the next seat. */
export function playAgain(game: Game): Game {
  const players = game.sheets.length as PlayerCount
  return newGame(players, (game.first + 1) % players)
}
