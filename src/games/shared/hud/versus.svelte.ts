import type { Player } from '../grid3'
import { roleLabel, roleOf, type Role, type Setup } from '../setup'
import type { Stat } from './stat'

/** Rounds won since the setup flow, for games that keep no score of their own. */
export function createTally() {
  const won = $state<Record<Role, number>>({ first: 0, second: 0 })
  let played = $state(0)
  return {
    won,
    get played() {
      return played
    },
    /** Call once per finished round; `null` for a draw. */
    record(winner: Role | null) {
      played += 1
      if (winner !== null) won[winner] += 1
    },
  }
}

/**
 * One tile per player, the first player's first whichever mark they chose.
 * `nameOf` turns the setup flow's X and O into the game's own sides.
 */
export function versusStats(
  setup: Setup,
  nameOf: (mark: Player) => string,
  figures: (mark: Player, role: Role) => Omit<Stat, 'label' | 'active'>,
  toPlay: Player | null,
): Stat[] {
  const first: Player = roleOf(setup, 'X') === 'first' ? 'X' : 'O'
  const marks: Player[] = [first, first === 'X' ? 'O' : 'X']
  return marks.map((mark) => {
    const role = roleOf(setup, mark)
    return {
      label: `${roleLabel(setup.mode, role)} (${nameOf(mark)})`,
      active: mark === toPlay,
      ...figures(mark, role),
    }
  })
}
