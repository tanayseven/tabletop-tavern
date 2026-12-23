import type { Stat } from '../shared/hud/stat'
import { longName, withArticle } from './cards'
import {
  fittingRanks,
  PEAK_COUNT,
  STOCK_CARD_BONUS,
  topOfPile,
  type Game,
  type Outcome,
} from './game'
import { plural } from '../shared/text'

/**
 * Everything TriPeaks says to the player, kept out of the rules so the rules
 * stay free of wording and the wording can be tested on its own.
 */

/** One sentence on what the last action did, or why it was refused. */
export function describeOutcome(outcome: Outcome): string {
  switch (outcome.kind) {
    case 'played': {
      const scored = `Played the ${longName(outcome.card)} for ${plural(outcome.points, 'point')}.`
      return outcome.bonus > 0
        ? `${scored} Peak cleared: ${outcome.bonus} bonus points.`
        : scored
    }
    case 'turned':
      return `Turned the ${longName(outcome.card)} from the stock; the run starts again.`
    case 'refused':
      switch (outcome.reason) {
        case 'king-ace':
        case 'not-adjacent': {
          const why =
            outcome.reason === 'king-ace'
              ? "King and Ace don't connect in this game."
              : 'it must be one rank higher or lower.'
          // Both are always set for these two reasons.
          const card = outcome.card ? longName(outcome.card) : 'card'
          const pile = outcome.pile ? longName(outcome.pile) : 'pile'
          return `The ${card} can't go on the ${pile}: ${why}`
        }
        case 'face-down':
          return 'That card is face down; play the cards covering it first.'
        case 'stock-empty':
          return 'The stock is empty.'
        case 'over':
          return 'The game is over.'
      }
  }
}

/**
 * The status line: the last action's result, then the pile and what fits it
 * -- or, once the game is over, the result and final score.
 */
export function statusText(game: Game, note = ''): string {
  if (game.result === 'won') {
    const left = game.stockBonus / STOCK_CARD_BONUS
    const win = `All three peaks cleared — you win! Final score ${game.score}`
    // With the stock already gone through there is no bonus to explain.
    return left > 0
      ? `${win}, including ${game.stockBonus} for ${plural(left, 'card')} left in the stock.`
      : `${win}.`
  }
  if (game.result === 'lost') {
    return (
      `No moves left and the stock is empty — game over. ` +
      `Final score ${game.score}, ${game.peaksCleared} of ${PEAK_COUNT} peaks cleared.`
    )
  }
  const top = topOfPile(game)
  const ranks = fittingRanks(top.rank, game.connect).map(withArticle)
  const stock = game.stock.length > 0 ? ', or turn a card from the stock' : ''
  const hint = `Pile: ${longName(top)}. Play ${ranks.join(' or ')}${stock}.`
  return note ? `${note} ${hint}` : hint
}

/** The tiles beside the table. The deal number is shown with "New Deal". */
export function statsOf(game: Game): Stat[] {
  return [
    { label: 'Score', value: game.score, pulse: true },
    { label: 'Run', value: game.run },
    { label: 'Peaks', value: game.peaksCleared, unit: `of ${PEAK_COUNT}` },
  ]
}

export function stockLabel(game: Game): string {
  const n = game.stock.length
  return n > 0
    ? `Stock, ${plural(n, 'card')} left. Turn one over`
    : 'Stock, empty'
}
