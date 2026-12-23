import type { GameEvent } from './game'
import { eventText, seatName } from './text'

/**
 * A finished roll for the History section: the status line's own words without
 * the name, which heads the entry. Null for a roll still waiting for a token,
 * because the move that follows says what was rolled.
 */
export function describeEvent(event: GameEvent): string | null {
  if (event.kind === 'rolled') return null
  const text = eventText(event).slice(seatName(event.seat).length + 1, -1)
  return text.charAt(0).toUpperCase() + text.slice(1)
}
