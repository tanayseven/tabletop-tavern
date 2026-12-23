/**
 * What entering or erasing a number did, for a number puzzle's History. Rows
 * and columns count from zero here and from one in the text. It never says
 * whether the number is right, because the puzzles don't.
 */
export function digitText(
  row: number,
  column: number,
  was: number | null,
  now: number | null,
): string {
  const at = `row ${row + 1}, column ${column + 1}`
  if (now === null) return `Erased ${was} at ${at}`
  return was === null ? `${now} at ${at}` : `${was} changed to ${now} at ${at}`
}
