import type { Rng } from '../shared/difficulty'
import { deal, reshuffle, type DealType } from './deal'
import {
  blockReason,
  freePairs,
  geometryOf,
  layoutOf,
  type Faces,
  type Geometry,
  type LayoutId,
} from './layout'
import { faceInfo, matches, type Face } from './tiles'

/**
 * One deal in play: the faces on the table, the selection, the hint cycle,
 * the shuffles left and the undo history. Every action returns a fresh value
 * and leaves its input alone; an action that changes nothing returns the same
 * object, so a caller can tell a refused click from a real one.
 *
 * Anything random -- the deal and each shuffle -- takes an `Rng`, so tests
 * can pin it down.
 */

export const SHUFFLES = 3

type HistoryEntry =
  | {
      readonly kind: 'pair'
      readonly a: number
      readonly b: number
      readonly fa: Face
      readonly fb: Face
    }
  | { readonly kind: 'shuffle'; readonly before: Faces }

export interface Game {
  readonly layout: LayoutId
  readonly dealType: DealType
  readonly faces: Faces
  readonly selected: number | null
  /** The free pairs a run of Hint presses is cycling through, if any. */
  readonly hints: readonly (readonly [number, number])[] | null
  readonly hintIndex: number
  readonly shufflesLeft: number
  readonly history: readonly HistoryEntry[]
  /** The status line. Kept here because it describes the last action. */
  readonly message: string
}

export type Phase = 'playing' | 'won' | 'over'

const START = 'Pick a free tile, then its match.'

export function geometry(game: Game): Geometry {
  return geometryOf(game.layout)
}

export function tilesLeft(game: Game): number {
  return game.faces.filter((face) => face !== null).length
}

export function pairsAvailable(game: Game): [number, number][] {
  return freePairs(geometry(game), game.faces)
}

/**
 * Won when the table is empty; over when no free pair is left and every
 * shuffle is spent. No free pairs with a shuffle left is still play: the
 * player shuffles or undoes.
 */
export function phase(game: Game): Phase {
  if (tilesLeft(game) === 0) return 'won'
  if (game.shufflesLeft === 0 && pairsAvailable(game).length === 0) {
    return 'over'
  }
  return 'playing'
}

export function canUndo(game: Game): boolean {
  return phase(game) !== 'won' && game.history.length > 0
}

export function canShuffle(game: Game): boolean {
  return phase(game) === 'playing' && game.shufflesLeft > 0
}

export function canHint(game: Game): boolean {
  return phase(game) === 'playing'
}

/** The hinted pair to highlight, if a hint is showing. */
export function hinted(game: Game): readonly number[] {
  return game.hints && game.hintIndex >= 0 ? game.hints[game.hintIndex] : []
}

export function nameAt(game: Game, i: number): string {
  const face = game.faces[i]
  return face ? faceInfo(face).name : 'an empty place'
}

/**
 * Settles the status line after an action. `lead` is what the action itself
 * says; a no-free-pairs or game-over notice goes after it rather than
 * replacing it, so the player still hears what just happened.
 */
function settle(game: Game, lead: string): Game {
  const left = tilesLeft(game)
  if (left === 0) {
    const total = geometry(game).size
    return { ...game, message: `Cleared! All ${total} tiles removed.` }
  }
  if (pairsAvailable(game).length > 0) return { ...game, message: lead }
  // The opening invitation is no use on a table with nothing to take.
  const prefix = lead && lead !== START ? `${lead} ` : ''
  if (game.shufflesLeft === 0) {
    return {
      ...game,
      message:
        `${prefix}No free pairs and no shuffles left. ` +
        `Game over with ${left} tiles left.`,
    }
  }
  return {
    ...game,
    message: `${prefix}No free pairs left. Shuffle (${game.shufflesLeft} left) or Undo.`,
  }
}

/** A game over a prepared arrangement, for tests and for a fresh deal. */
export function gameOf(
  layout: LayoutId,
  dealType: DealType,
  faces: Faces,
  options: { shufflesLeft?: number; message?: string } = {},
): Game {
  if (faces.length !== geometryOf(layout).size) {
    throw new Error(
      `${layoutOf(layout).name} has ${geometryOf(layout).size} places, ` +
        `got ${faces.length} faces`,
    )
  }
  return settle(
    {
      layout,
      dealType,
      faces: faces.slice(),
      selected: null,
      hints: null,
      hintIndex: -1,
      shufflesLeft: options.shufflesLeft ?? SHUFFLES,
      history: [],
      message: '',
    },
    options.message ?? START,
  )
}

/** A fresh deal with three shuffles. */
export function newGame(layout: LayoutId, dealType: DealType, rng: Rng): Game {
  const dealt = deal(layout, dealType, rng)
  return gameOf(layout, dealType, dealt.faces, {
    message: dealt.fellBack
      ? 'This deal could not be made winnable, so it was dealt at random.'
      : START,
  })
}

function removePair(game: Game, a: number, b: number): Game {
  const fa = game.faces[a]!
  const fb = game.faces[b]!
  const faces = game.faces.slice()
  faces[a] = null
  faces[b] = null
  const lead =
    fa === fb
      ? `Removed a pair of ${faceInfo(fa).name}.`
      : `Removed ${faceInfo(fa).name} and ${faceInfo(fb).name}.`
  return settle(
    {
      ...game,
      faces,
      selected: null,
      hints: null,
      hintIndex: -1,
      history: [...game.history, { kind: 'pair', a, b, fa, fb }],
    },
    lead,
  )
}

/**
 * A click on place `i`. Blocked tiles are refused with the reason and leave
 * any selection alone; the selected tile deselects; a matching free tile
 * removes the pair; a different free tile takes over the selection. Nothing
 * happens once the game has ended.
 */
export function clickTile(game: Game, i: number): Game {
  if (phase(game) !== 'playing' || game.faces[i] === null) return game
  const cleared = { ...game, hints: null, hintIndex: -1 }
  const faces = game.faces
  const reason = blockReason(geometry(game), i, (j) => faces[j] !== null)
  const name = nameAt(game, i)

  if (reason) {
    const why =
      reason === 'top'
        ? 'a tile is on top of it'
        : 'tiles touch both its left and right sides'
    const still =
      game.selected !== null
        ? ` Still selected: ${nameAt(game, game.selected)}.`
        : ''
    return { ...cleared, message: `${name} is blocked: ${why}.${still}` }
  }
  if (game.selected === i) {
    return { ...cleared, selected: null, message: `Deselected ${name}.` }
  }
  if (game.selected === null) {
    return {
      ...cleared,
      selected: i,
      message: `Selected ${name}. Pick its match.`,
    }
  }
  if (matches(faces[game.selected]!, faces[i]!)) {
    return removePair(game, game.selected, i)
  }
  return {
    ...cleared,
    selected: i,
    message: `${nameAt(game, game.selected)} and ${name} don't match. Selected ${name}.`,
  }
}

/**
 * Shows a free matching pair, and the next one on every further press,
 * wrapping round. The pairs are fixed at the first press, so the cycle is
 * stable until some other action clears it.
 */
export function hint(game: Game): Game {
  if (!canHint(game)) return game
  const hints = game.hints ?? pairsAvailable(game)
  if (hints.length === 0) {
    return {
      ...game,
      selected: null,
      hints: null,
      hintIndex: -1,
      message: 'Hint: there are no free pairs. Shuffle or Undo.',
    }
  }
  const hintIndex = game.hints ? (game.hintIndex + 1) % hints.length : 0
  const [a, b] = hints[hintIndex]
  return {
    ...game,
    selected: null,
    hints,
    hintIndex,
    message: `Hint ${hintIndex + 1} of ${hints.length}: ${nameAt(game, a)} and ${nameAt(game, b)}.`,
  }
}

/**
 * Rearranges what is left among the same places and spends a shuffle. In a
 * Winnable deal the new arrangement can be cleared whenever the shape of what
 * is left allows it; when it can't, the tiles move anyway and the status line
 * says so.
 */
export function shuffle(game: Game, rng: Rng): Game {
  if (!canShuffle(game)) return game
  const result = reshuffle(geometry(game), game.faces, game.dealType, rng)
  const shufflesLeft = game.shufflesLeft - 1
  return settle(
    {
      ...game,
      faces: result.faces,
      selected: null,
      hints: null,
      hintIndex: -1,
      shufflesLeft,
      history: [...game.history, { kind: 'shuffle', before: game.faces }],
    },
    result.guaranteed
      ? `Shuffled. Shuffles left: ${shufflesLeft}.`
      : `Shuffled, but what is left cannot all be cleared. Shuffles left: ${shufflesLeft}.`,
  )
}

/**
 * Takes back the last action, as far as the start of the deal: a pair goes
 * back to exactly where it was, a shuffle is reversed. Undoing a shuffle does
 * not give it back. Not available once the table is cleared, but available
 * after game over -- and undoing a move reopens play.
 */
export function undo(game: Game): Game {
  if (!canUndo(game)) return game
  const last = game.history[game.history.length - 1]
  const history = game.history.slice(0, -1)
  const base = { ...game, history, selected: null, hints: null, hintIndex: -1 }
  if (last.kind === 'pair') {
    const faces = game.faces.slice()
    faces[last.a] = last.fa
    faces[last.b] = last.fb
    return settle(
      { ...base, faces },
      `Undid: ${faceInfo(last.fa).name} and ${faceInfo(last.fb).name} are back.`,
    )
  }
  return settle(
    { ...base, faces: last.before },
    `Undid the shuffle. Shuffles left: ${game.shufflesLeft}.`,
  )
}

/** A new deal of the same layout and type, with three fresh shuffles. */
export function dealAgain(game: Game, rng: Rng): Game {
  return newGame(game.layout, game.dealType, rng)
}
