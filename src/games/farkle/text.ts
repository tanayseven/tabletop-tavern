import {
  choiceScore,
  chosenIndices,
  isFinalTurn,
  isHotDice,
  nextRollSize,
  other,
  outcome,
  type Face,
  type Game,
  type Seat,
} from './game'

/**
 * The words on the play screen, kept apart from the component so they can be
 * checked without rendering anything. Names come in from outside because the
 * rules only know seats; who sits in each is the setup's business.
 */
export type Names = readonly [string, string]

/** 10,000 rather than 10000; fixed to en-GB so tests don't vary by machine. */
export function points(n: number): string {
  return n.toLocaleString('en-GB')
}

function faces(list: readonly Face[]): string {
  return list.join(', ')
}

/** What just happened. */
function happened(game: Game, names: Names): string {
  const last = game.last
  switch (last.kind) {
    case 'start':
      return ''
    case 'rolled':
      return last.hot
        ? `Hot dice! ${names[last.seat]} rolled all six again: ${faces(last.faces)}.`
        : `${names[last.seat]} rolled ${faces(last.faces)}.`
    case 'farkle':
      return last.lost > 0
        ? `${names[last.seat]} rolled ${faces(last.faces)} — Farkle! Lost ${points(last.lost)}.`
        : `${names[last.seat]} rolled ${faces(last.faces)} — Farkle!`
    case 'banked':
      return `${names[last.seat]} banked ${points(last.points)}.`
  }
}

/** Whose turn it is, and on the final turn what they need. */
function whoseTurn(game: Game, names: Names): string {
  const name = names[game.turn]
  const action =
    game.phase === 'roll' ? `${name} to roll` : `${name} to choose dice`
  if (!isFinalTurn(game)) return `${action}.`
  const leader = game.leader as Seat
  // Scores move in 50s, so 50 more than the gap is the least that passes.
  const need = game.scores[leader] - game.scores[game.turn] + 50
  return `Final turn: ${action}, needing ${points(need)} to pass ${names[leader]}.`
}

/** The status line: what just happened, then whose turn it is or who won. */
export function statusLine(game: Game, names: Names): string {
  const result = outcome(game)
  const before = happened(game, names)
  let after: string
  if (result.kind === 'won') {
    const loser = other(result.winner)
    after =
      `${names[result.winner]} wins, ${points(game.scores[result.winner])}` +
      ` to ${points(game.scores[loser])}!`
  } else if (result.kind === 'draw') {
    after = `It's a draw at ${points(game.scores[0])} each!`
  } else {
    after = whoseTurn(game, names)
  }
  return before ? `${before} ${after}` : after
}

/**
 * What the chosen dice are worth (or that they aren't a scoring set), and how
 * many dice the next roll would use.
 */
export function choiceLine(game: Game): string {
  if (game.phase === 'over') return 'Game over.'
  if (game.phase === 'roll') return 'Next roll: 6 dice'
  if (chosenIndices(game).length === 0) return 'Choose scoring dice'
  const score = choiceScore(game)
  if (score === null) return 'Chosen: not a scoring set'
  const next = isHotDice(game)
    ? 'Hot dice, next roll: 6 dice'
    : `Next roll: ${nextRollSize(game)} ${nextRollSize(game) === 1 ? 'die' : 'dice'}`
  return `Chosen: ${points(score)} · ${next}`
}

/** The turn total: nothing until the turn's first roll. */
export function turnPoints(game: Game): number {
  return game.phase === 'choose' ? game.turnTotal : 0
}

/** The turn total and the choice, for a screen that says both on one line. */
export function turnLine(game: Game): string {
  if (game.phase === 'over') return choiceLine(game)
  return `Turn total: ${points(turnPoints(game))} · ${choiceLine(game)}`
}
