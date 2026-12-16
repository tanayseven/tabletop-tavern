import type { Rng } from '../shared/difficulty'

/**
 * The rules of the two-player Block and Draw games with a double-six set, as
 * described in docs/dominoes.html.
 *
 * Two words need care here. A *round* is one hand of play, from the deal to a
 * domino or a block -- the doc calls it a "hand", but so are the tiles each
 * player holds, and both appear on every line below. So a `Round` has
 * `hands`, and a `Match` is a series of rounds played to a target score.
 *
 * Everything is immutable: each action returns a new round, and an illegal one
 * returns the *same* reference so a caller can detect the no-op without
 * repeating the guards.
 */

/** The two players. Seat 0 is Player 1 (the human, in Player vs Computer). */
export type Seat = 0 | 1

export type Variant = 'block' | 'draw'

export type End = 'left' | 'right'

/** A tile, higher number first: `[6, 4]` is six-four, `[3, 3]` double three. */
export type Tile = readonly [number, number]

export const HIGHEST = 6
export const HAND_SIZE = 7
export const TARGET = 100

/** All 28 tiles of a double-six set, from double-blank up to double-six. */
export const TILES: readonly Tile[] = (() => {
  const tiles: Tile[] = []
  for (let high = 0; high <= HIGHEST; high++) {
    for (let low = 0; low <= high; low++) tiles.push([high, low])
  }
  return tiles
})()

export function other(seat: Seat): Seat {
  return seat === 0 ? 1 : 0
}

/** A tile from its two numbers, in either order. */
export function tileOf(a: number, b: number): Tile {
  return a >= b ? [a, b] : [b, a]
}

/** `'6-4'` (or `'4-6'`) as a tile. Tests and fixed deals are written this way. */
export function parseTile(text: string): Tile {
  const [a, b] = text.split('-').map(Number)
  return tileOf(a, b)
}

/** A stable name for a tile, the same whichever way round it is held. */
export function tileKey(tile: Tile): string {
  const [high, low] = tileOf(tile[0], tile[1])
  return `${high}-${low}`
}

export function sameTile(a: Tile, b: Tile): boolean {
  return tileKey(a) === tileKey(b)
}

export function isDouble(tile: Tile): boolean {
  return tile[0] === tile[1]
}

/** A tile's pip count: the total of its two ends. */
export function pips(tile: Tile): number {
  return tile[0] + tile[1]
}

export function handPips(hand: readonly Tile[]): number {
  return hand.reduce((total, tile) => total + pips(tile), 0)
}

// --- The deal ---------------------------------------------------------------

/** Both hands, then the boneyard in drawing order. */
export interface Dealt {
  readonly hands: readonly [readonly Tile[], readonly Tile[]]
  readonly boneyard: readonly Tile[]
}

/** A shuffled set, seven tiles each and fourteen left in the boneyard. */
export function deal(rng: Rng = Math.random): Dealt {
  const all = shuffle(TILES, rng)
  return {
    hands: [all.slice(0, HAND_SIZE), all.slice(HAND_SIZE, HAND_SIZE * 2)],
    boneyard: all.slice(HAND_SIZE * 2),
  }
}

/** Fisher-Yates, into a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * A fixed deal, for tests: the two hands as written, then the named boneyard
 * tiles in drawing order, then every tile not yet named in set order. Hands
 * need not hold seven tiles, so a test can reach an ending quickly.
 */
export function dealOf(
  first: readonly string[],
  second: readonly string[],
  boneyard: readonly string[] = [],
): Dealt {
  const named = [...first, ...second, ...boneyard].map(parseTile)
  const keys = named.map(tileKey)
  if (new Set(keys).size !== keys.length) {
    throw new Error('a tile is dealt twice')
  }
  const rest = TILES.filter((tile) => !keys.includes(tileKey(tile)))
  return {
    hands: [first.map(parseTile), second.map(parseTile)],
    boneyard: [...boneyard.map(parseTile), ...rest],
  }
}

// --- One round --------------------------------------------------------------

/** A tile on the table, turned so `left` faces the line's left end. */
export interface Laid {
  readonly tile: Tile
  readonly left: number
  readonly right: number
}

/** A tile and the end it would go on. A lead is always listed as `right`. */
export interface Play {
  readonly tile: Tile
  readonly end: End
}

export type Action =
  | { readonly kind: 'play'; readonly tile: Tile; readonly end: End }
  | { readonly kind: 'draw' }
  | { readonly kind: 'pass' }

/** What just happened, for the line under the table. */
export type Done =
  | { readonly seat: Seat; readonly kind: 'lead'; readonly tile: Tile }
  | {
      readonly seat: Seat
      readonly kind: 'play'
      readonly tile: Tile
      readonly end: End
    }
  | { readonly seat: Seat; readonly kind: 'draw'; readonly tile: Tile }
  | { readonly seat: Seat; readonly kind: 'pass' }

export interface RoundResult {
  readonly reason: 'domino' | 'blocked'
  /** `null` only for a blocked round with equal pip counts. */
  readonly winner: Seat | null
  /** What the winner scores: the pips left in the loser's hand. */
  readonly points: number
  /** Each hand's pip count when the round ended. */
  readonly pips: readonly [number, number]
}

export interface Round {
  readonly variant: Variant
  readonly hands: readonly [readonly Tile[], readonly Tile[]]
  readonly boneyard: readonly Tile[]
  readonly line: readonly Laid[]
  /** Tiles laid on the left end so far, which is where the lead now sits. */
  readonly laidLeft: number
  readonly leader: Seat
  readonly turn: Seat
  /** Passes in a row; two means nobody can ever play again. */
  readonly passes: number
  /**
   * The numbers each player has shown they hold no tile for, by passing or
   * drawing on them. Public knowledge -- it is what the computer may use.
   */
  readonly lacks: readonly [readonly number[], readonly number[]]
  readonly last: Done | null
  readonly result: RoundResult | null
}

export function newRound(variant: Variant, leader: Seat, dealt: Dealt): Round {
  return {
    variant,
    hands: [[...dealt.hands[0]], [...dealt.hands[1]]],
    boneyard: [...dealt.boneyard],
    line: [],
    laidLeft: 0,
    leader,
    turn: leader,
    passes: 0,
    lacks: [[], []],
    last: null,
    result: null,
  }
}

/** The numbers showing at the left and right ends, or `null` before the lead. */
export function ends(round: Round): readonly [number, number] | null {
  if (round.line.length === 0) return null
  return [round.line[0].left, round.line[round.line.length - 1].right]
}

/**
 * Every play `seat` could make with their tiles, ignoring whose turn it is. A
 * tile that fits both ends is listed twice, once per end -- including when the
 * two ends show the same number, since the player still chooses.
 */
export function playsFor(round: Round, seat: Seat): Play[] {
  const open = ends(round)
  const plays: Play[] = []
  for (const tile of round.hands[seat]) {
    if (open === null) {
      plays.push({ tile, end: 'right' })
      continue
    }
    if (tile.includes(open[0])) plays.push({ tile, end: 'left' })
    if (tile.includes(open[1])) plays.push({ tile, end: 'right' })
  }
  return plays
}

/** The plays open to the player whose turn it is; none once the round ends. */
export function legalPlays(round: Round): Play[] {
  return round.result ? [] : playsFor(round, round.turn)
}

/** The ends `tile` could go on this turn: none, one, or both. */
export function endsFor(round: Round, tile: Tile): End[] {
  return legalPlays(round)
    .filter((play) => sameTile(play.tile, tile))
    .map((play) => play.end)
}

/** Draw game only, and only with no tile that fits and tiles left to draw. */
export function canDraw(round: Round): boolean {
  return (
    round.result === null &&
    round.variant === 'draw' &&
    round.boneyard.length > 0 &&
    legalPlays(round).length === 0
  )
}

/** Only with no tile that fits, and in the Draw game only once it's empty. */
export function canPass(round: Round): boolean {
  return (
    round.result === null &&
    legalPlays(round).length === 0 &&
    (round.variant === 'block' || round.boneyard.length === 0)
  )
}

/** The ends after `play`, without playing it. The computer weighs these. */
export function endsAfter(round: Round, play: Play): [number, number] {
  const open = ends(round)
  const [a, b] = play.tile
  if (open === null) return [a, b]
  if (play.end === 'left') return [a === open[0] ? b : a, open[1]]
  return [open[0], a === open[1] ? b : a]
}

function settle(
  reason: RoundResult['reason'],
  hands: Round['hands'],
): RoundResult {
  const counts: [number, number] = [handPips(hands[0]), handPips(hands[1])]
  if (reason === 'domino') {
    const winner: Seat = hands[0].length === 0 ? 0 : 1
    return { reason, winner, points: counts[other(winner)], pips: counts }
  }
  const winner: Seat | null =
    counts[0] < counts[1] ? 0 : counts[1] < counts[0] ? 1 : null
  return {
    reason,
    winner,
    points: winner === null ? 0 : counts[other(winner)],
    pips: counts,
  }
}

function withHand(
  hands: Round['hands'],
  seat: Seat,
  hand: readonly Tile[],
): Round['hands'] {
  return seat === 0 ? [hand, hands[1]] : [hands[0], hand]
}

function withLacks(
  lacks: Round['lacks'],
  seat: Seat,
  numbers: readonly number[],
): Round['lacks'] {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  return seat === 0 ? [sorted, lacks[1]] : [lacks[0], sorted]
}

/**
 * The round after the player whose turn it is takes `action`. Returns the same
 * reference if the action is illegal: the round is over, the tile isn't theirs
 * or doesn't fit that end, or they draw or pass while holding a tile that fits.
 */
export function act(round: Round, action: Action): Round {
  if (round.result) return round
  const seat = round.turn
  const open = ends(round)

  switch (action.kind) {
    case 'play': {
      const hand = round.hands[seat]
      const index = hand.findIndex((tile) => sameTile(tile, action.tile))
      if (index === -1) return round
      const tile = hand[index]
      if (open !== null && !tile.includes(open[action.end === 'left' ? 0 : 1]))
        return round

      const [newLeft, newRight] = endsAfter(round, {
        tile,
        end: action.end,
      })
      let line: Laid[]
      let done: Done
      if (open === null) {
        line = [{ tile, left: tile[0], right: tile[1] }]
        done = { seat, kind: 'lead', tile }
      } else if (action.end === 'left') {
        line = [{ tile, left: newLeft, right: open[0] }, ...round.line]
        done = { seat, kind: 'play', tile, end: 'left' }
      } else {
        line = [...round.line, { tile, left: open[1], right: newRight }]
        done = { seat, kind: 'play', tile, end: 'right' }
      }

      const hands = withHand(
        round.hands,
        seat,
        hand.filter((_, i) => i !== index),
      )
      const result = hands[seat].length === 0 ? settle('domino', hands) : null
      return {
        ...round,
        hands,
        line,
        laidLeft:
          round.laidLeft +
          (done.kind === 'play' && done.end === 'left' ? 1 : 0),
        passes: 0,
        last: done,
        result,
        turn: result ? seat : other(seat),
      }
    }

    case 'draw': {
      if (!canDraw(round)) return round
      const [tile, ...boneyard] = round.boneyard
      return {
        ...round,
        hands: withHand(round.hands, seat, [...round.hands[seat], tile]),
        boneyard,
        // Drawing brings in unseen tiles, so whatever was known before no
        // longer holds. What is known now: nothing held, and nothing drawn
        // before a tile that fits, shows either end.
        lacks: withLacks(round.lacks, seat, open ?? []),
        last: { seat, kind: 'draw', tile },
      }
    }

    case 'pass': {
      if (!canPass(round)) return round
      const passes = round.passes + 1
      const lacks = withLacks(round.lacks, seat, [
        ...round.lacks[seat],
        ...(open ?? []),
      ])
      const last: Done = { seat, kind: 'pass' }
      if (passes >= 2) {
        return {
          ...round,
          passes,
          lacks,
          last,
          result: settle('blocked', round.hands),
        }
      }
      return { ...round, passes, lacks, last, turn: other(seat) }
    }
  }
}

/**
 * Who leads the round after `round`: its winner, or after a tied block the
 * player who did not lead the tied round.
 */
export function nextLeader(round: Round): Seat {
  const winner = round.result?.winner ?? null
  return winner ?? other(round.leader)
}

// --- The match --------------------------------------------------------------

export interface Match {
  readonly variant: Variant
  readonly target: number
  /** Who led the first round -- the coin-toss decision Play Again keeps. */
  readonly firstLeader: Seat
  readonly scores: readonly [number, number]
  /** Counts from 1. */
  readonly roundNumber: number
  readonly round: Round
  /** Set the moment a score reaches the target. */
  readonly winner: Seat | null
}

export function newMatch(
  variant: Variant,
  firstLeader: Seat,
  dealt: Dealt,
  target: number = TARGET,
): Match {
  return {
    variant,
    target,
    firstLeader,
    scores: [0, 0],
    roundNumber: 1,
    round: newRound(variant, firstLeader, dealt),
    winner: null,
  }
}

/**
 * The match after `action` in the current round. Scoring happens here, the
 * moment a round ends. Only the round's winner scores, so the two players can
 * never reach the target together. Same reference if the action is illegal.
 */
export function play(match: Match, action: Action): Match {
  if (match.winner !== null) return match
  const round = act(match.round, action)
  if (round === match.round) return match
  if (!round.result || round.result.winner === null) {
    return { ...match, round }
  }

  const { winner, points } = round.result
  const scores: [number, number] = [...match.scores] as [number, number]
  scores[winner] += points
  return {
    ...match,
    round,
    scores,
    winner: scores[winner] >= match.target ? winner : null,
  }
}

/**
 * Deals the next round once the current one has ended. Same reference while
 * the round is still in play or once the match is won.
 */
export function nextRound(match: Match, dealt: Dealt): Match {
  if (!match.round.result || match.winner !== null) return match
  return {
    ...match,
    roundNumber: match.roundNumber + 1,
    round: newRound(match.variant, nextLeader(match.round), dealt),
  }
}
