import { answerName, isAnswerFilled, type Game } from './game'
import type { Answer } from './grid'

function wordIn(game: Game, answer: Answer): string {
  return answer.cells.map((cell) => game.entries[cell]).join('')
}

/**
 * Every answer a change filled in, or altered while it was full: a letter at a
 * crossing can do both ways at once. Letters on the way to a full answer, and
 * erased ones, say nothing. Nor does this say whether an answer is right.
 */
export function filledIn(before: Game, after: Game): string[] {
  if (before.entries === after.entries) return []
  return after.puzzle.answers
    .filter(
      (answer) =>
        isAnswerFilled(after, answer) &&
        wordIn(after, answer) !== wordIn(before, answer),
    )
    .map((answer) => `${answerName(answer)}: ${wordIn(after, answer)}`)
}
