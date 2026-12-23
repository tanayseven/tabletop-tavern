import {
  foulText,
  outcomeText,
  STALEMATE_SHOTS,
  type Game,
  type Report,
  type Seat,
} from './game'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: Seat | null
  kind: 'move' | 'note' | 'result'
  text: string
}

function shotText(report: Report): string {
  const objects = report.potted.filter((id) => id !== 0)
  const ids = objects.map((id) => `the ${id}`).join(', ')
  const dropped = objects.length ? `dropped ${ids}` : 'nothing dropped'

  if (report.kind === 'illegal-break') return 'Illegal break, racked again'
  if (report.kind === 'break') {
    const respotted = report.eightRespotted ? ', the 8 re-spotted' : ''
    const foul = report.foul ? '. Foul: scratch' : ''
    return `Break: ${dropped}${respotted}${foul}`
  }
  const shot = dropped[0].toUpperCase() + dropped.slice(1)
  if (report.foul) {
    const foul = `Foul: ${foulText(report.foul)}`
    return objects.length ? `${shot}. ${foul}` : foul
  }
  return report.took ? `${shot}, takes ${report.took}` : shot
}

/** What the shot that led to `game` did, and the result if it ended the rack. */
export function shotChanges(
  game: Game,
  names: readonly [string, string],
): Change[] {
  const { report, over } = game
  if (!report) return []
  const changes: Change[] = [
    { seat: report.shooter, kind: 'move', text: shotText(report) },
  ]
  if (report.kind === 'stalemate') {
    const text = `Stalemate: ${STALEMATE_SHOTS} shots without a drop, racked again`
    changes.push({ seat: null, kind: 'note', text })
  }
  if (over) {
    const text = outcomeText(over, names).replace(/\.$/, '')
    changes.push({ seat: null, kind: 'result', text })
  }
  return changes
}
