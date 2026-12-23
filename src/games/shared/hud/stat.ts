/** One tile of the in-game HUD. */
export type Stat = {
  label: string
  /** A string when a number alone won't do: "3/10", "X". */
  value: number | string
  /** Small word beside the number: "wins", "pips". */
  unit?: string
  /** A second, smaller figure on the same tile: "3 pts". */
  detail?: string
  /** It is this player's turn. */
  active?: boolean
  /** Pop the number when it goes up. For scores, not for clocks or counters. */
  pulse?: boolean
}

/** The whole tile in words, for screen readers. */
export function describeStat(stat: Stat): string {
  const figures = [
    stat.unit ? `${stat.value} ${stat.unit}` : String(stat.value),
    stat.detail,
    stat.active ? 'to play' : undefined,
  ]
  return `${stat.label}: ${figures.filter(Boolean).join(', ')}`
}
