/** English for the status lines, shared because it knows nothing of any game. */

/** "1 dart", "3 darts"; pass `many` for a plural that isn't just an added s. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}
