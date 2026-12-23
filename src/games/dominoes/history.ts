import type { EntryKind, Speaker } from '../shared/hud/history.svelte'
import { plural } from '../shared/text'
import { other, type Done, type Match } from './game'
import { show } from './tiles'

export interface HistoryLine {
  kind: EntryKind
  text: string
  speaker?: Speaker
}

/** A drawn tile is never named: only the player who drew it may know it. */
function doneText(done: Done): string {
  switch (done.kind) {
    case 'lead':
      return `Led ${show(done.tile)}`
    case 'play':
      return `${show(done.tile)} on the ${done.end} end`
    case 'draw':
      return 'Drew a tile'
    case 'pass':
      return 'Passed'
  }
}

/** What one action adds to the log. `names` are the two players', by seat. */
export function linesFor(
  match: Match,
  names: readonly [string, string],
): HistoryLine[] {
  const { last, result } = match.round
  if (!last) return []
  const lines: HistoryLine[] = [
    {
      kind: 'move',
      text: doneText(last),
      speaker: {
        name: names[last.seat],
        side: last.seat === 0 ? 'left' : 'right',
      },
    },
  ]
  if (result) {
    const score =
      result.winner === null
        ? 'nobody scores'
        : `${names[result.winner]} scores ${result.points}`
    lines.push({
      kind: 'result',
      text:
        result.reason === 'domino' && result.winner !== null
          ? `${names[result.winner]} dominoes and scores ${result.points}`
          : `Blocked, ${plural(result.pips[0], 'pip')} to ${result.pips[1]}: ${score}`,
    })
  }
  if (match.winner !== null) {
    const { winner, scores } = match
    lines.push({
      kind: 'result',
      text: `${names[winner]} wins the match, ${scores[winner]} to ${scores[other(winner)]}`,
    })
  }
  return lines
}
