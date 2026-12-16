/**
 * The tile set: three suits of 1 to 9 (Circles, Bamboo, Characters), four
 * Winds, three Dragons, four Flowers and four Seasons -- 144 tiles in all.
 *
 * A face is a short code rather than an object so a whole arrangement is a
 * plain array of strings that compares, copies and prints cheaply: the first
 * letter names the kind and the rest the value.
 */

type SuitCode = 'c' | 'b' | 'k'
type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
type WindCode = 'E' | 'S' | 'W' | 'N'
type DragonCode = 'R' | 'G' | 'W'
type BonusNumber = 1 | 2 | 3 | 4

export type Face =
  | `${SuitCode}${Rank}`
  | `w${WindCode}`
  | `d${DragonCode}`
  | `f${BonusNumber}`
  | `s${BonusNumber}`

/** Which colour a face takes; every face also says it in words. */
export type FaceKind = 'dots' | 'bamboo' | 'chars' | 'honour' | 'bonus'

export interface FaceInfo {
  /** Read aloud and printed in the status line: "5 of Bamboo". */
  readonly name: string
  /** The big number or letter on the face. */
  readonly top: string
  /** The word under it, dropped when the tile is too small to carry it. */
  readonly sub: string
  readonly kind: FaceKind
}

const SUITS: readonly [SuitCode, string, FaceKind][] = [
  ['c', 'Circles', 'dots'],
  ['b', 'Bamboo', 'bamboo'],
  ['k', 'Characters', 'chars'],
]
const WINDS: Record<WindCode, string> = {
  E: 'East',
  S: 'South',
  W: 'West',
  N: 'North',
}
/** Full name, then the short form that fits on a tile. */
const DRAGONS: Record<DragonCode, [string, string]> = {
  R: ['Red', 'Red'],
  G: ['Green', 'Grn'],
  W: ['White', 'Wht'],
}
const FLOWERS = ['Plum', 'Orchid', 'Lily', 'Peony']
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter']

/** The 34 faces that come four to a set and match only themselves. */
export const ORDINARY: readonly Face[] = [
  ...SUITS.flatMap(([s]) =>
    Array.from({ length: 9 }, (_, i) => `${s}${i + 1}` as Face),
  ),
  ...(['E', 'S', 'W', 'N'] as const).map((w): Face => `w${w}`),
  ...(['R', 'G', 'W'] as const).map((d): Face => `d${d}`),
]

/**
 * What a face matches on. Identical faces match, except that any Flower
 * matches any Flower and any Season any Season -- so those two kinds collapse
 * to one key each, and a Flower never shares a key with a Season.
 */
export function matchKey(face: Face): string {
  if (face[0] === 'f') return 'flower'
  if (face[0] === 's') return 'season'
  return face
}

export function matches(a: Face, b: Face): boolean {
  return matchKey(a) === matchKey(b)
}

export function faceInfo(face: Face): FaceInfo {
  const code = face[0]
  const value = face.slice(1)
  const suit = SUITS.find(([s]) => s === code)
  if (suit) {
    return {
      name: `${value} of ${suit[1]}`,
      top: value,
      sub: suit[2],
      kind: suit[2],
    }
  }
  if (code === 'w') {
    return {
      name: `${WINDS[value as WindCode]} Wind`,
      top: value,
      sub: 'wind',
      kind: 'honour',
    }
  }
  if (code === 'd') {
    const [full, short] = DRAGONS[value as DragonCode]
    return { name: `${full} Dragon`, top: short, sub: 'dragon', kind: 'honour' }
  }
  const index = Number(value) - 1
  if (code === 'f') {
    return {
      name: `${FLOWERS[index]} (flower)`,
      top: '✿',
      sub: FLOWERS[index],
      kind: 'bonus',
    }
  }
  return {
    name: `${SEASONS[index]} (season)`,
    top: '☼',
    sub: SEASONS[index],
    kind: 'bonus',
  }
}

export type Pair = readonly [Face, Face]

/**
 * The full set as its 72 matching pairs: two pairs of every ordinary face,
 * and the Flowers and Seasons paired within their own kind.
 */
export function fullSetPairs(): Pair[] {
  const pairs: Pair[] = []
  for (const face of ORDINARY) pairs.push([face, face], [face, face])
  pairs.push(['f1', 'f2'], ['f3', 'f4'], ['s1', 's2'], ['s3', 's4'])
  return pairs
}

/**
 * Groups faces back into matching pairs. Every deal holds an even number of
 * every match key, so nothing is ever left over; an odd one out would be
 * dropped silently, which is why callers only hand over what was dealt.
 */
export function pairUp(faces: readonly Face[]): Pair[] {
  const groups = new Map<string, Face[]>()
  for (const face of faces) {
    const key = matchKey(face)
    const group = groups.get(key)
    if (group) group.push(face)
    else groups.set(key, [face])
  }
  const pairs: Pair[] = []
  for (const group of groups.values()) {
    for (let i = 0; i + 1 < group.length; i += 2) {
      pairs.push([group[i], group[i + 1]])
    }
  }
  return pairs
}
