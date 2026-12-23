import { plural } from '../shared/text'
import { longName } from './cards'
import { PEAK_COUNT, type Game, type Outcome } from './game'

/** What an action did, or null if it was refused. */
export function moveText(outcome: Outcome): string | null {
  switch (outcome.kind) {
    case 'played': {
      const text = `${longName(outcome.card)}, +${outcome.points}`
      return outcome.bonus > 0
        ? `${text}. Peak cleared, +${outcome.bonus}`
        : text
    }
    case 'turned':
      return `Turned ${longName(outcome.card)}`
    case 'refused':
      return null
  }
}

/** How the game ended, or null while it is still being played. */
export function endText(game: Game): string | null {
  const score = plural(game.score, 'point')
  switch (game.result) {
    case 'won':
      return game.stockBonus > 0
        ? `Won with ${score}, ${game.stockBonus} of them for the stock`
        : `Won with ${score}`
    case 'lost':
      return `No moves left: ${score}, ${game.peaksCleared} of ${PEAK_COUNT} peaks`
    case 'playing':
      return null
  }
}
