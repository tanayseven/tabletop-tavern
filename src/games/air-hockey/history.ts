import { other, type Game, type GameEvent, type Side } from './game'

/** One line for the History section; `side` is null when it is nobody's. */
export type Change = {
  side: Side | null
  kind: 'move' | 'result'
  text: string
}

/**
 * The goals, fouls and result among one tick's events; `game` is the state
 * after them. Serves and the puck in play are not logged.
 */
export function changesFrom(
  game: Game,
  events: readonly GameEvent[],
  winText: (side: Side) => string,
): Change[] {
  const changes: Change[] = []
  for (const event of events) {
    if (event.type === 'goal') {
      const text = `Goal, ${game.score[0]}–${game.score[1]}`
      changes.push({ side: event.scorer, kind: 'move', text })
    } else if (event.type === 'foul') {
      const text = 'Seven-second foul, the serve is lost'
      changes.push({ side: event.side, kind: 'move', text })
    } else if (event.type === 'win') {
      const score = `${game.score[event.side]}–${game.score[other(event.side)]}`
      const text = `${winText(event.side)} ${score}`
      changes.push({ side: null, kind: 'result', text })
    }
  }
  return changes
}
