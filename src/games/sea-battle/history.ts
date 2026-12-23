import { cellName, SHIP_TYPES } from './fleet'
import type { Shot } from './game'

/** One shot for the History section: only what both sides were told. */
export function shotEntry(shot: Shot): string {
  const at = cellName(shot.cell)
  return shot.sunk === null
    ? `${at}: ${shot.kind}`
    : `${at}: sank a ${SHIP_TYPES[shot.sunk].name}`
}
