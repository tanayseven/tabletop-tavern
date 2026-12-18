import type { NetGame } from '../../lib/net/protocol'
import { pick, type Difficulty, type Rng } from '../shared/difficulty'
import {
  CATEGORIES,
  checkWord,
  DIFFICULTIES,
  guess,
  keyState,
  misses,
  newRound,
  outcome,
  slots,
  spokenWord,
  toLetter,
  wordsAt,
  DICTIONARY,
  type KeyState,
  type Outcome,
  type Round,
  type Slot,
} from './game'
import { chooseGuess } from './guesser'

/**
 * Hangman as the host runs it online, for two to ten players.
 *
 * Each round one player sets a word and everyone else guesses it, taking
 * turns one letter at a time in seat order from the setter's left. As at one
 * device, solving it scores a point for each guesser and running out of
 * guesses scores one for the setter; Play Again passes the setter's role to
 * the next seat. The host's device flips for the first setter.
 *
 * The word lives only in the host's state. Guessers and watchers see the
 * slots, never the word, until the round ends; the setter sees it throughout.
 *
 * A computer seat sets a word from the list at its difficulty, as it does at
 * one device, and guesses from what any guesser can see.
 */

export interface OnlineState {
  players: number
  setter: number
  /** `null` while the setter is choosing the word. */
  round: Round | null
  /** The guesser whose turn it is; meaningless before the word is set. */
  guesser: number
  scores: number[]
  /** Every word set so far, so a computer setter doesn't repeat one. */
  used: string[]
}

export type Action =
  | { type: 'word'; word: string; category: string | null }
  | { type: 'guess'; letter: string }
  | { type: 'again' }

export interface OnlineView {
  phase: 'set' | 'guess' | 'over'
  setter: number
  /** Whose turn it is to guess, during the guessing. */
  guesser: number | null
  /** The word: for the setter, and for everyone once the round is over. */
  word: string | null
  /** The setter's word length is public once set; null while choosing. */
  slots: Slot[] | null
  spoken: string | null
  category: string | null
  /** The state of each letter tried so far. */
  keys: Record<string, KeyState>
  misses: string[]
  outcome: Outcome | null
  scores: number[]
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'word') {
    if (typeof a.word !== 'string' || a.word.length > 40) return null
    if (
      a.category !== null &&
      !(typeof a.category === 'string' && CATEGORIES.includes(a.category))
    ) {
      return null
    }
    return { type: 'word', word: a.word, category: a.category }
  }
  if (a.type === 'guess' && typeof a.letter === 'string') {
    const letter = a.letter.length === 1 ? toLetter(a.letter) : null
    return letter ? { type: 'guess', letter } : null
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The guesser after `player`, skipping the setter. */
function nextGuesser(state: OnlineState, player: number): number {
  const next = (player + 1) % state.players
  return next === state.setter ? (next + 1) % state.players : next
}

function fresh(state: OnlineState, setter: number): OnlineState {
  return {
    ...state,
    setter,
    round: null,
    guesser: (setter + 1) % state.players,
  }
}

export function phaseOf(state: OnlineState): OnlineView['phase'] {
  if (!state.round) return 'set'
  return outcome(state.round) ? 'over' : 'guess'
}

export const hangman: NetGame<OnlineState, OnlineView> = {
  seats: { min: 2, max: 10 },

  init(players, rng) {
    const setter = Math.floor(rng() * players) % players
    return fresh(
      {
        players,
        setter,
        round: null,
        guesser: 0,
        scores: Array.from({ length: players }, () => 0),
        used: [],
      },
      setter,
    )
  },

  toAct(state) {
    switch (phaseOf(state)) {
      case 'set':
        return [state.setter]
      case 'guess':
        return [state.guesser]
      case 'over':
        return Array.from({ length: state.players }, (_, i) => i)
    }
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null
    const phase = phaseOf(state)

    if (action.type === 'word') {
      if (phase !== 'set' || player !== state.setter) return null
      const check = checkWord(action.word)
      if (!check.ok) return null
      return {
        ...state,
        round: newRound(check.word, action.category),
        used: [...state.used, check.word],
      }
    }

    if (action.type === 'again') {
      if (phase !== 'over') return null
      return fresh(state, (state.setter + 1) % state.players)
    }

    if (phase !== 'guess' || player !== state.guesser) return null
    const round = guess(state.round!, action.letter)
    if (round === state.round) return null
    const result = outcome(round)
    let scores = state.scores
    if (result === 'won') {
      scores = scores.map((s, i) => (i === state.setter ? s : s + 1))
    } else if (result === 'lost') {
      scores = scores.map((s, i) => (i === state.setter ? s + 1 : s))
    }
    // A right letter keeps the turn, as it would at one device; a wrong one
    // passes it on.
    const right = round.word.includes(action.letter)
    return {
      ...state,
      round,
      scores,
      guesser: right ? state.guesser : nextGuesser(state, player),
    }
  },

  view(state, player) {
    const phase = phaseOf(state)
    const round = state.round
    const keys: Record<string, KeyState> = {}
    if (round) for (const l of round.guessed) keys[l] = keyState(round, l)
    const seesWord = phase === 'over' || player === state.setter
    return {
      phase,
      setter: state.setter,
      guesser: phase === 'guess' ? state.guesser : null,
      word: round && seesWord ? round.word : null,
      slots: round ? slots(round) : null,
      spoken: round ? spokenWord(round) : null,
      category: round ? round.category : null,
      keys,
      misses: round ? misses(round) : [],
      outcome: round ? outcome(round) : null,
      scores: [...state.scores],
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty: Difficulty, rng: Rng) {
      const phase = phaseOf(state)
      if (phase === 'set') {
        const pool = wordsAt(difficulty).filter((w) => !state.used.includes(w))
        const word = pick(pool.length ? pool : wordsAt(difficulty), rng)
        return { type: 'word', word, category: DICTIONARY.get(word) ?? null }
      }
      if (phase === 'guess') {
        const round = state.round!
        // Only what any guesser can see: the slots, the tries, the category.
        const letter = chooseGuess(
          {
            slots: slots(round),
            guessed: round.guessed,
            category: round.category,
          },
          difficulty,
          rng,
        )
        return { type: 'guess', letter }
      }
      // Starting the next round is the people's call.
      return null
    },
  },
}
