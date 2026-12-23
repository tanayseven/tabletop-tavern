import type { EntryKind, Speaker } from '../shared/hud/history.svelte'
import { shortName } from './cards'
import {
  listCards,
  passDirection,
  passTarget,
  receivedBy,
  SEAT_NAMES,
  YOU,
  type Game,
  type Seat,
} from './game'
import { handSummary, resultText, trickText } from './text'

export interface HistoryLine {
  kind: EntryKind
  text: string
  speaker?: Speaker
}

function speaker(seat: Seat): Speaker {
  return { name: SEAT_NAMES[seat], side: seat === YOU ? 'left' : 'right' }
}

/** Sentences lose their full stop in the log. */
function entry(sentence: string): string {
  return sentence.replace(/\.$/, '')
}

/**
 * What one step of the game adds to the log. It names only what you can see:
 * the cards on the table, the three you passed and the three you were given,
 * never what the computers passed each other.
 */
export function linesFor(before: Game, after: Game): HistoryLine[] {
  if (after.handNumber > before.handNumber) {
    const kept = passDirection(after.handNumber) === 'none'
    return [
      {
        kind: 'note',
        text: `Hand ${after.handNumber}${kept ? ', no passing' : ''}`,
      },
    ]
  }

  const lines: HistoryLine[] = []
  const received = receivedBy(after, YOU)
  if (before.phase === 'passing' && after.passed && received) {
    const to = passTarget(YOU, passDirection(after.handNumber))
    lines.push(
      {
        kind: 'move',
        text: `Passed ${listCards(after.passed[YOU])} to ${SEAT_NAMES[to]}`,
        speaker: speaker(YOU),
      },
      {
        kind: 'move',
        text: `Passed you ${listCards(received.cards)}`,
        speaker: speaker(received.from),
      },
    )
  }
  for (const play of after.played.slice(before.played.length)) {
    lines.push({
      kind: 'move',
      text: shortName(play.card),
      speaker: speaker(play.seat),
    })
  }
  if (after.phase === 'trick-complete' && before.phase === 'playing') {
    lines.push({ kind: 'note', text: entry(trickText(after)) })
  }
  if (after.handScores && !before.handScores) {
    lines.push({
      kind: 'result',
      text: `Hand ${after.handNumber}: ${entry(handSummary(after))}`,
    })
  }
  if (after.phase === 'game-over' && before.phase !== 'game-over') {
    lines.push({ kind: 'result', text: entry(resultText(after)) })
  }
  return lines
}
