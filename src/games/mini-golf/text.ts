import { HOLES, parOf } from './course'
import {
  currentPlayer,
  holeOf,
  parPlayed,
  results,
  type Game,
  type GameEvent,
} from './game'
import type { SeatKind } from './setup'

/** Everything the status line and the scorecard say, in one place. */

/** "Player 1", or "Player 2 (computer)" for a computer seat. */
export function playerName(
  player: number,
  kinds: readonly SeatKind[] | null,
): string {
  const name = `Player ${player + 1}`
  return kinds?.[player] === 'computer' ? `${name} (computer)` : name
}

/** The scorecard's short label, for narrow windows. */
export function shortName(player: number): string {
  return `P${player + 1}`
}

export function strokesWord(n: number): string {
  return `${n} stroke${n === 1 ? '' : 's'}`
}

/** A score against par in words: "par", "1 under par", "2 over par". */
export function vsPar(diff: number): string {
  if (diff === 0) return 'par'
  return `${Math.abs(diff)} ${diff < 0 ? 'under' : 'over'} par`
}

type Namer = (player: number) => string

/** One sentence per event; `null` for events that need no words. */
export function eventText(
  game: Game,
  event: GameEvent,
  name: Namer,
): string | null {
  switch (event.kind) {
    case 'holed': {
      const par = HOLES[game.holes[event.hole]].par
      const ace = event.score === 1 ? 'Hole in one! ' : ''
      return `${ace}${name(event.player)} holes out in ${event.score}, ${vsPar(event.score - par)}.`
    }
    case 'water':
      return `${name(event.player)}'s ball is in the water: one penalty stroke, ball back where it was struck.`
    case 'pickup':
      return `${name(event.player)} picks up after six strokes and scores 7.`
    case 'nudged':
      return 'Ball moved off the wall, no penalty.'
    default:
      return null
  }
}

/** Whose turn it is, on which hole and stroke. */
export function turnText(game: Game, name: Namer): string {
  if (game.phase === 'over') return ''
  const hole = holeOf(game)
  return (
    `Hole ${game.hole + 1} of ${game.holes.length}, ${hole.name} ` +
    `(par ${hole.par}). ${name(currentPlayer(game))} to play, ` +
    `stroke ${game.strokes + 1}.`
  )
}

/** How the round came out. A one-player round names no winner. */
export function resultText(game: Game, name: Namer): string {
  const { totals, winners } = results(game)
  if (game.players === 1) {
    return `Round complete: ${strokesWord(totals[0])}, ${vsPar(totals[0] - parPlayed(game, 0))}.`
  }
  if (winners.length > 1) {
    const names = winners.map(name)
    const list =
      names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
    return `${list} share the win on ${strokesWord(totals[winners[0]])}.`
  }
  const w = winners[0]
  const others = totals
    .flatMap((t, p) => (p === w ? [] : [`${name(p)}'s ${t}`]))
    .join(', ')
  return `${name(w)} wins with ${strokesWord(totals[w])}, ${vsPar(totals[w] - parPlayed(game, w))}, against ${others}.`
}

/** Par for the whole round, for the scorecard's total column. */
export function roundPar(game: Game): number {
  return parOf(game.holes)
}
