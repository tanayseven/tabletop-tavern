import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { pick } from '../shared/difficulty'
import { faceDown, type Game } from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Remembers nothing, and finds pairs only by luck.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Remembers only the two cards turned just before its turn.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Remembers the last four turns, then forgets.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Remembers every card turned. Strong, but the shuffle can beat it.',
  },
]

/**
 * How many card turns, made before the computer's current turn began, each
 * level remembers. Every level also remembers whatever it has turned itself
 * this turn.
 */
export const MEMORY: Readonly<Record<Difficulty, number>> = {
  'very-easy': 0,
  easy: 2,
  medium: 8,
  hard: Infinity,
}

/**
 * What the computer knows: card index to symbol. It sees only what a human at
 * the table saw -- the log of turned cards -- never a face-down card itself.
 * Claimed cards are forgotten, because they no longer matter.
 */
export function memory(
  game: Game,
  difficulty: Difficulty,
): Map<number, number> {
  const window = MEMORY[difficulty]
  const before = game.log.slice(0, game.log.length - game.up.length)
  const recent =
    window === 0 ? [] : window === Infinity ? before : before.slice(-window)
  const known = new Map<number, number>()
  for (const index of [...recent, ...game.up]) {
    if (game.owner[index] === null) known.set(index, game.layout[index])
  }
  return known
}

/**
 * The card the computer turns next. Work is one pass over the remembered
 * cards and one over the board -- at most 36 of each -- so it never stalls.
 *
 * First card: claim a remembered pair if it knows one, choosing the pair whose
 * nearer card comes first in reading order; otherwise explore. Second card:
 * take the first card's partner if it is remembered; otherwise explore.
 * Exploring picks uniformly among face-down cards it doesn't remember, or
 * among all face-down cards if it remembers every one.
 */
export function chooseCard(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  const known = memory(game, difficulty)
  const down = faceDown(game)
  const unknown = down.filter((i) => !known.has(i))
  const explore = () => pick(unknown.length > 0 ? unknown : down, rng)

  if (game.up.length === 0) {
    const firstOf = new Map<number, number>()
    let best: number | null = null
    for (const index of [...known.keys()].sort((a, b) => a - b)) {
      const face = known.get(index)!
      const partner = firstOf.get(face)
      if (partner === undefined) firstOf.set(face, index)
      else if (best === null || partner < best) best = partner
    }
    return best ?? explore()
  }

  const first = game.up[0]
  for (const [index, face] of known) {
    if (index !== first && face === game.layout[first]) return index
  }
  return explore()
}
