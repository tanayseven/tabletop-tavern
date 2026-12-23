import { FRAMES } from './game'
import { finalText, listPins } from './text'
import type { Lane } from './turn'

/** One line for the History section; `bowler` is null for the final score. */
export type Change = {
  bowler: number | null
  kind: 'move' | 'result'
  text: string
}

/**
 * What happened between two consecutive ticks: a ball has come to rest and
 * its pins are counted, or the last frame is over. Lining up, aiming and the
 * ball on its way are not logged.
 */
export function changesBetween(before: Lane, after: Lane): Change[] {
  if (before.phase === after.phase) return []
  if (after.phase === 'over') {
    const text = finalText(after.game).replace(/^Game over\. |\.$/g, '')
    return [{ bowler: null, kind: 'result', text }]
  }
  if (before.phase !== 'rolling' || !after.last) return []
  const { bowler, count, strike, spare, split, leave, gutter } = after.last
  const { frame, ball } = before.game
  // Only the tenth has more than two balls, so only there is the ball named.
  const at =
    frame === FRAMES - 1
      ? `Frame ${frame + 1}, ball ${ball + 1}`
      : `Frame ${frame + 1}`
  let what: string
  if (strike) what = 'strike'
  else if (spare) what = `spare, the last ${count}`
  else if (count === 0) what = gutter ? 'gutter ball' : 'missed'
  else {
    what = `${count} down`
    if (leave.length) what += `, ${listPins(leave)} standing`
    if (split) what += ' (split)'
  }
  return [{ bowler, kind: 'move', text: `${at}: ${what}` }]
}
