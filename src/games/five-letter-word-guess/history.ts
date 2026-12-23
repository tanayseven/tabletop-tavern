import type { Guess } from './game'

/** A scored guess, as the counts its row of tiles shows letter by letter. */
export function guessText({ word, marks }: Guess): string {
  const right = marks.filter((mark) => mark === 'right').length
  const elsewhere = marks.filter((mark) => mark === 'elsewhere').length
  const found = [
    right > 0 && `${right} right place`,
    elsewhere > 0 && `${elsewhere} elsewhere`,
  ].filter(Boolean)
  return `${word.toUpperCase()}: ${found.join(', ') || 'no letters found'}`
}
