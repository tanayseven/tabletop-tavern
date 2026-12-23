import { plural } from '../shared/text'
import type { Round } from './game'

/** One guess for the History section: only what the slots already show. */
export function describeGuess(round: Round, letter: string): string {
  const found = [...round.word].filter((other) => other === letter).length
  return found > 0
    ? `${letter}: ${plural(found, 'letter')} filled in`
    : `${letter}: not in the word`
}
