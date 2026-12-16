import type { Rng } from '../shared/difficulty'

export type { Rng } from '../shared/difficulty'

/**
 * Memory Match's rules: a shuffled grid of face-down pairs, turned two at a
 * time. Everything here is pure and immutable -- every move returns a new game
 * -- so the component, the computer and the tests all drive the same code.
 */

/** Small is 4x4 (8 pairs), Large is 6x6 (18 pairs). */
export type Size = 4 | 6

/** Seat 0 is Player 1 (or the human against the computer); seat 1 the other. */
export type Seat = 0 | 1

export type Mode = 'solo' | 'pvp' | 'pvc'

export interface Face {
  /** Drawn on the card. Each is a distinct shape, never just a colour. */
  readonly glyph: string
  /** Spoken and printed name. */
  readonly name: string
  readonly plural: string
}

// U+FE0E asks for the plain text form of the few symbols that some platforms
// otherwise draw as coloured emoji, so every card stays a single-ink shape.
const TEXT = '︎'

/** Eighteen symbols: enough for the Large board, the first eight for Small. */
export const FACES: readonly Face[] = [
  { glyph: '★', name: 'Star', plural: 'Stars' },
  { glyph: '☾', name: 'Moon', plural: 'Moons' },
  { glyph: `☀${TEXT}`, name: 'Sun', plural: 'Suns' },
  { glyph: `♥${TEXT}`, name: 'Heart', plural: 'Hearts' },
  { glyph: `♠${TEXT}`, name: 'Spade', plural: 'Spades' },
  { glyph: `♣${TEXT}`, name: 'Club', plural: 'Clubs' },
  { glyph: `♦${TEXT}`, name: 'Diamond', plural: 'Diamonds' },
  { glyph: `⚓${TEXT}`, name: 'Anchor', plural: 'Anchors' },
  { glyph: '✿', name: 'Flower', plural: 'Flowers' },
  { glyph: `❄${TEXT}`, name: 'Snowflake', plural: 'Snowflakes' },
  { glyph: '♪', name: 'Note', plural: 'Notes' },
  { glyph: '♛', name: 'Crown', plural: 'Crowns' },
  { glyph: '✚', name: 'Plus', plural: 'Pluses' },
  { glyph: '●', name: 'Circle', plural: 'Circles' },
  { glyph: '■', name: 'Square', plural: 'Squares' },
  { glyph: '▲', name: 'Triangle', plural: 'Triangles' },
  { glyph: `☂${TEXT}`, name: 'Umbrella', plural: 'Umbrellas' },
  { glyph: `☘${TEXT}`, name: 'Clover', plural: 'Clovers' },
]

/** The two cards of the turn that just ended, and how it went. */
export interface LastPair {
  readonly a: number
  readonly b: number
  readonly match: boolean
  readonly by: Seat
}

export interface Game {
  readonly size: Size
  /** The symbol (an index into `FACES`) under each card, in reading order. */
  readonly layout: readonly number[]
  /** 1 for Solo, 2 otherwise. */
  readonly players: 1 | 2
  /** Who claimed each card, or `null` while it is still in play. */
  readonly owner: readonly (Seat | null)[]
  /** Cards face up in the current turn: none, one, or a mismatched two. */
  readonly up: readonly number[]
  /**
   * True while a mismatch is showing. No card can be turned until `resolve`
   * turns the pair back, which is what passes the turn.
   */
  readonly pending: boolean
  readonly turn: Seat
  readonly scores: readonly [number, number]
  /** Completed turns (pairs of cards turned), match or not. Solo's score. */
  readonly turns: number
  /** Every card turned, by anyone, in order. The computer's memory reads it. */
  readonly log: readonly number[]
  readonly last: LastPair | null
}

/**
 * Shuffles `size * size / 2` pairs with Fisher-Yates, so every arrangement is
 * equally likely for a uniform `rng`.
 */
export function deal(size: Size, rng: Rng = Math.random): number[] {
  const cards: number[] = []
  for (let face = 0; face < (size * size) / 2; face++) cards.push(face, face)
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

/** A fresh game over `layout`, all face down, with `starter` to play first. */
export function newGame(
  layout: readonly number[],
  players: 1 | 2,
  starter: Seat = 0,
): Game {
  const size = Math.round(Math.sqrt(layout.length))
  if ((size !== 4 && size !== 6) || size * size !== layout.length) {
    throw new Error(`Not a 4x4 or 6x6 layout: ${layout.length} cards`)
  }
  return {
    size,
    layout: [...layout],
    players,
    owner: layout.map(() => null),
    up: [],
    pending: false,
    turn: players === 1 ? 0 : starter,
    scores: [0, 0],
    turns: 0,
    log: [],
    last: null,
  }
}

export function pairCount(game: Game): number {
  return game.layout.length / 2
}

/** The game ends the moment the last pair is claimed. */
export function isOver(game: Game): boolean {
  return game.owner.every((o) => o !== null)
}

/**
 * Whether `index` may be turned now: in range, still in play, not already up
 * this turn, and neither a mismatch pause nor the end of the game in the way.
 */
export function canTurn(game: Game, index: number): boolean {
  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index < game.layout.length &&
    !game.pending &&
    !isOver(game) &&
    game.owner[index] === null &&
    !game.up.includes(index) &&
    game.up.length < 2
  )
}

/**
 * Turns `index` face up for whoever's turn it is. A second card completes the
 * turn: a match is claimed at once and the same seat goes again; a mismatch
 * stays up, `pending`, until `resolve`. Returns the *same* game if the card
 * can't be turned, so callers can detect a no-op, as Tic Tac Toe's `place`
 * does.
 */
export function turnCard(game: Game, index: number): Game {
  if (!canTurn(game, index)) return game
  const up = [...game.up, index]
  const log = [...game.log, index]
  if (up.length < 2) return { ...game, up, log }

  const [a, b] = up
  const turns = game.turns + 1
  if (game.layout[a] !== game.layout[b]) {
    return {
      ...game,
      up,
      log,
      turns,
      pending: true,
      last: { a, b, match: false, by: game.turn },
    }
  }

  const owner = [...game.owner]
  owner[a] = owner[b] = game.turn
  const scores: [number, number] = [...game.scores]
  scores[game.turn] += 1
  return {
    ...game,
    owner,
    scores,
    up: [],
    log,
    turns,
    last: { a, b, match: true, by: game.turn },
  }
}

/**
 * Ends a mismatch pause: both cards turn face down where they were, and the
 * turn passes (in Solo the same player simply goes again). Returns the same
 * game when nothing is pending.
 */
export function resolve(game: Game): Game {
  if (!game.pending) return game
  return {
    ...game,
    up: [],
    pending: false,
    turn: game.players === 2 ? ((1 - game.turn) as Seat) : game.turn,
  }
}

/** Cards that are face down right now, in reading order. */
export function faceDown(game: Game): number[] {
  const down: number[] = []
  game.layout.forEach((_, i) => {
    if (game.owner[i] === null && !game.up.includes(i)) down.push(i)
  })
  return down
}

export type Outcome =
  | { kind: 'in-progress' }
  | { kind: 'solo'; turns: number }
  | { kind: 'won'; winner: Seat; scores: readonly [number, number] }
  | { kind: 'draw'; scores: readonly [number, number] }

export function outcome(game: Game): Outcome {
  if (!isOver(game)) return { kind: 'in-progress' }
  if (game.players === 1) return { kind: 'solo', turns: game.turns }
  const [p, q] = game.scores
  if (p === q) return { kind: 'draw', scores: game.scores }
  return { kind: 'won', winner: p > q ? 0 : 1, scores: game.scores }
}

/** Applies card turns in order, ending any mismatch pause in between. */
export function replay(game: Game, cards: readonly number[]): Game {
  let state = game
  for (const index of cards) {
    state = resolve(state)
    const next = turnCard(state, index)
    if (next === state) throw new Error(`Card ${index} cannot be turned`)
    state = next
  }
  return state
}

// --- Words -----------------------------------------------------------------

/** How a seat is named in sentences: the status line and spoken labels. */
export function seatName(mode: Mode, seat: Seat): string {
  if (mode === 'pvp') return seat === 0 ? 'Player 1' : 'Player 2'
  if (mode === 'pvc') return seat === 0 ? 'You' : 'The computer'
  return 'You'
}

/** The short name in the corner of a claimed card. */
export function badge(mode: Mode, seat: Seat): string {
  if (mode === 'pvp') return seat === 0 ? 'P1' : 'P2'
  if (mode === 'pvc') return seat === 0 ? 'You' : 'CPU'
  return 'Found'
}

export function faceOf(game: Game, index: number): Face {
  return FACES[game.layout[index]]
}

function pairs(n: number): string {
  return `${n} ${n === 1 ? 'pair' : 'pairs'}`
}

export function statusText(game: Game, mode: Mode): string {
  const result = outcome(game)
  switch (result.kind) {
    case 'solo':
      return `All ${pairCount(game)} pairs found in ${result.turns} turns.`
    case 'draw':
      return `It's a draw, ${result.scores[0]} pairs each.`
    case 'won': {
      const hi = Math.max(...result.scores)
      const lo = Math.min(...result.scores)
      const who = seatName(mode, result.winner)
      return `${who} ${who === 'You' ? 'win' : 'wins'}, ${hi} pairs to ${lo}.`
    }
  }

  const who = seatName(mode, game.turn)
  if (game.pending && game.last) {
    const a = faceOf(game, game.last.a).name
    const b = faceOf(game, game.last.b).name
    const next =
      game.players === 1
        ? 'Turning them back.'
        : `Next: ${seatName(mode, (1 - game.turn) as Seat)}.`
    return `${a} and ${b} don't match. ${next}`
  }
  if (game.up.length === 0 && game.last?.match) {
    const found = faceOf(game, game.last.a).plural
    return who === 'You'
      ? `You found a pair of ${found}. Pick another card.`
      : `${who} found a pair of ${found} and goes again.`
  }
  const lead = who === 'You' ? 'Your turn' : `${who}'s turn`
  return game.up.length === 0
    ? `${lead}: pick a card.`
    : `${lead}: pick a second card.`
}

export function scoreText(game: Game, mode: Mode): string {
  if (game.players === 1) {
    return `Pairs: ${game.scores[0]} of ${pairCount(game)} · Turns: ${game.turns}`
  }
  return (
    `${seatName(mode, 0)}: ${pairs(game.scores[0])} · ` +
    `${seatName(mode, 1)}: ${pairs(game.scores[1])}`
  )
}

/** The card's spoken label: position, state, symbol if visible, claimer. */
export function cardLabel(game: Game, index: number, mode: Mode): string {
  const where = `Row ${Math.floor(index / game.size) + 1}, card ${(index % game.size) + 1}`
  const owner = game.owner[index]
  const name = faceOf(game, index).name
  if (owner !== null) {
    return mode === 'solo'
      ? `${where}, ${name}, found`
      : `${where}, ${name}, claimed by ${seatName(mode, owner)}`
  }
  if (game.up.includes(index)) return `${where}, ${name}, face up`
  return `${where}, face down`
}
