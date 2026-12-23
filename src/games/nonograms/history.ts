import type { Game, Mark } from './game'

const DID: Record<Mark, string> = {
  shaded: 'Shaded',
  crossed: 'Crossed',
  blank: 'Cleared',
}

/** What the mark just made at `cell` did, now that `game` holds it. */
export function markText(game: Game, cell: number): string {
  const { size } = game.puzzle
  const row = Math.floor(cell / size) + 1
  const column = (cell % size) + 1
  return `${DID[game.marks[cell]]} row ${row}, column ${column}`
}
