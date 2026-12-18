import { pick, type Difficulty, type Rng } from '../shared/difficulty'
import { ALPHABET, DICTIONARY, type Slot } from './game'

/**
 * A computer guesser, for online rooms where a computer seat takes its turn
 * at guessing someone else's word. One device has no need of it -- there the
 * computer only deals -- so it lives apart from the rules.
 *
 * It reads only what every guesser can see: the slots (found letters and
 * blanks), the letters tried so far and the category. It never sees the word.
 */
export interface GuessView {
  slots: readonly Slot[]
  guessed: readonly string[]
  category: string | null
}

/** English letters, most common first. */
const FREQUENCY = 'ETAOINSRHLDCUMFPGWYBVKXJQZ'

/** Dictionary words that fit everything a guesser can see. */
export function candidates(view: GuessView): string[] {
  const wrong = view.guessed.filter(
    (letter) =>
      !view.slots.some(
        (slot) => slot.kind !== 'blank' && slot.letter === letter,
      ),
  )
  const fits: string[] = []
  for (const [word, category] of DICTIONARY) {
    if (word.length !== view.slots.length) continue
    if (view.category !== null && category !== view.category) continue
    const ok = [...word].every((letter, i) => {
      const slot = view.slots[i]
      if (slot.kind !== 'blank') return slot.letter === letter
      // A blank can't hold a letter already tried: right letters show
      // everywhere they occur, and wrong ones occur nowhere.
      return !view.guessed.includes(letter)
    })
    if (ok && !wrong.some((letter) => word.includes(letter))) fits.push(word)
  }
  return fits
}

/**
 * The letter to try next.
 *
 * - Very Easy: any untried letter.
 * - Easy: the most common untried letter in English.
 * - Medium: the untried letter in the most words that still fit, but one
 *   time in three the Easy choice instead.
 * - Hard: always the untried letter in the most words that still fit.
 */
export function chooseGuess(
  view: GuessView,
  difficulty: Difficulty,
  rng: Rng,
): string {
  const untried = [...ALPHABET].filter((l) => !view.guessed.includes(l))
  if (difficulty === 'very-easy') return pick(untried, rng)
  const common = [...FREQUENCY].find((l) => untried.includes(l))!
  if (difficulty === 'easy') return common
  if (difficulty === 'medium' && rng() < 1 / 3) return common

  const words = candidates(view)
  if (words.length === 0) return common
  let best = common
  let bestCount = 0
  for (const letter of FREQUENCY) {
    if (!untried.includes(letter)) continue
    const count = words.filter((w) => w.includes(letter)).length
    if (count > bestCount) {
      best = letter
      bestCount = count
    }
  }
  return best
}
