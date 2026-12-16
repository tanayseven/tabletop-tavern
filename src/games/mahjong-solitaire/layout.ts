import { matches, type Face } from './tiles'

/**
 * The four layouts and the geometry that decides which tiles are free.
 *
 * Layouts are drawn layer by layer in whole tiles, `#` for a place and `.` for
 * a gap, and a layer may sit half a tile off the one beneath. Internally every
 * position is kept in half-tile units, so a half offset needs no special case:
 * two tiles overlap whenever they are less than two units apart on both axes.
 *
 * All four are original to this app, and drawn taller than wide to suit the
 * portrait window.
 */

export type LayoutId = 'teacup' | 'lantern' | 'pagoda' | 'fortress'

interface Layer {
  /** Offset of the layer's top-left corner, in whole tiles. */
  readonly dx: number
  readonly dy: number
  readonly rows: readonly string[]
}

export interface LayoutOption {
  readonly id: LayoutId
  readonly name: string
  readonly blurb: string
  readonly layers: readonly Layer[]
}

export const LAYOUTS: readonly LayoutOption[] = [
  {
    id: 'teacup',
    name: 'Teacup',
    blurb: 'Three layers. A short, gentle game for learning the rules.',
    layers: [
      {
        dx: 0,
        dy: 0,
        rows: ['.####.', '######', '######', '######', '.####.'],
      },
      { dx: 1, dy: 1.5, rows: ['####', '####'] },
      { dx: 2, dy: 2, rows: ['##'] },
    ],
  },
  {
    id: 'lantern',
    name: 'Lantern',
    blurb: 'Three layers. Takes a few minutes.',
    layers: [
      {
        dx: 0,
        dy: 0,
        rows: [
          '.####.',
          '######',
          '######',
          '######',
          '######',
          '######',
          '######',
          '######',
          '.####.',
        ],
      },
      { dx: 1, dy: 2, rows: ['####', '####', '####', '####'] },
      { dx: 1.5, dy: 3, rows: ['###', '###'] },
    ],
  },
  {
    id: 'pagoda',
    name: 'Pagoda',
    blurb: 'A four-layer pyramid with long rows: few tiles free at a time.',
    layers: [
      {
        dx: 0,
        dy: 0,
        rows: [
          '.######.',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '.######.',
        ],
      },
      {
        dx: 1,
        dy: 1,
        rows: [
          '######',
          '######',
          '######',
          '######',
          '######',
          '######',
          '######',
          '######',
        ],
      },
      { dx: 2, dy: 3, rows: ['####', '####', '####', '####'] },
      { dx: 3, dy: 4, rows: ['##', '##'] },
    ],
  },
  {
    id: 'fortress',
    name: 'Fortress',
    blurb: 'Two tall walls and a keep: more tiles free, but a buried floor.',
    layers: [
      {
        dx: 0,
        dy: 0,
        rows: [
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
          '########',
        ],
      },
      {
        dx: 0,
        dy: 1,
        rows: [
          '##....##',
          '##....##',
          '##.##.##',
          '##.##.##',
          '##.##.##',
          '##.##.##',
          '##....##',
          '##....##',
        ],
      },
      {
        dx: 0,
        dy: 1,
        rows: [
          '#......#',
          '#......#',
          '#......#',
          '#..##..#',
          '#..##..#',
          '#......#',
          '#......#',
          '#......#',
        ],
      },
      { dx: 3, dy: 4, rows: ['##', '##'] },
    ],
  },
]

export function layoutOf(id: LayoutId): LayoutOption {
  return LAYOUTS.find((layout) => layout.id === id)!
}

/** A place in a layout, in half-tile units; `z` is the layer, 0 at the bottom. */
export interface Position {
  readonly x: number
  readonly y: number
  readonly z: number
}

/**
 * Everything the rules need to know about a layout's shape, precomputed once:
 * for every place, the places that sit on it, the ones it sits on, and its
 * neighbours touching its left and right edges on its own layer.
 *
 * Places are numbered layer by layer, then row by row, then left to right --
 * which is also the order they are drawn in, so upper tiles paint over lower.
 */
export interface Geometry {
  readonly id: LayoutId
  readonly positions: readonly Position[]
  readonly size: number
  readonly above: readonly (readonly number[])[]
  readonly below: readonly (readonly number[])[]
  readonly left: readonly (readonly number[])[]
  readonly right: readonly (readonly number[])[]
  /** Unbroken stretches of a row on one layer, left to right. */
  readonly runs: readonly (readonly number[])[]
  readonly runOf: readonly number[]
  /** The bounding box, in half-tile units. */
  readonly width: number
  readonly height: number
  readonly layers: number
}

function positionsOf(layout: LayoutOption): Position[] {
  const out: Position[] = []
  layout.layers.forEach((layer, z) =>
    layer.rows.forEach((row, r) =>
      [...row].forEach((ch, c) => {
        if (ch === '#') {
          out.push({ x: (layer.dx + c) * 2, y: (layer.dy + r) * 2, z })
        }
      }),
    ),
  )
  return out
}

function buildGeometry(id: LayoutId): Geometry {
  const layout = layoutOf(id)
  const positions = positionsOf(layout)
  const size = positions.length
  const above: number[][] = positions.map(() => [])
  const below: number[][] = positions.map(() => [])
  const left: number[][] = positions.map(() => [])
  const right: number[][] = positions.map(() => [])

  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      if (i === j) continue
      const a = positions[i]
      const b = positions[j]
      const overlapX = Math.abs(a.x - b.x) < 2
      const overlapY = Math.abs(a.y - b.y) < 2
      if (b.z === a.z + 1 && overlapX && overlapY) above[i].push(j)
      if (b.z === a.z - 1 && overlapX && overlapY) below[i].push(j)
      if (b.z === a.z && overlapY && b.x === a.x - 2) left[i].push(j)
      if (b.z === a.z && overlapY && b.x === a.x + 2) right[i].push(j)
    }
  }

  // Rows within a layer are always whole tiles apart, so a place has at most
  // one neighbour on each side and a run is a simple chain.
  const runOf = Array<number>(size).fill(-1)
  const runs: number[][] = []
  for (let i = 0; i < size; i++) {
    if (runOf[i] >= 0 || left[i].length > 0) continue
    const run: number[] = []
    for (let k: number | undefined = i; k !== undefined; k = right[k][0]) {
      runOf[k] = runs.length
      run.push(k)
    }
    runs.push(run)
  }

  let width = 0
  let height = 0
  for (const p of positions) {
    width = Math.max(width, p.x + 2)
    height = Math.max(height, p.y + 2)
  }

  return {
    id,
    positions,
    size,
    above,
    below,
    left,
    right,
    runs,
    runOf,
    width,
    height,
    layers: layout.layers.length,
  }
}

const cache = new Map<LayoutId, Geometry>()

/** Memoised: a layout's shape never changes, and the overlap scan is n². */
export function geometryOf(id: LayoutId): Geometry {
  let geometry = cache.get(id)
  if (!geometry) {
    geometry = buildGeometry(id)
    cache.set(id, geometry)
  }
  return geometry
}

/** The place at whole-tile coordinates (x, y) on layer z, or -1. */
export function placeAt(
  geometry: Geometry,
  x: number,
  y: number,
  z: number,
): number {
  return geometry.positions.findIndex(
    (p) => p.x === x * 2 && p.y === y * 2 && p.z === z,
  )
}

/** One face per place; `null` once its tile has been taken off. */
export type Faces = readonly (Face | null)[]

export type BlockReason = 'top' | 'sides'

/**
 * Why place `i` can't be taken, or `null` when it is free. A tile is blocked
 * by anything overlapping it from the layer above, even by half a tile, or by
 * tiles touching both its left and right sides. Its top and bottom edges
 * don't matter.
 *
 * Takes a `present` test rather than a face array so the deal builder can ask
 * the same question about a table it is still filling.
 */
export function blockReason(
  geometry: Geometry,
  i: number,
  present: (j: number) => boolean,
): BlockReason | null {
  if (geometry.above[i].some(present)) return 'top'
  if (geometry.left[i].some(present) && geometry.right[i].some(present)) {
    return 'sides'
  }
  return null
}

export function isFree(geometry: Geometry, faces: Faces, i: number): boolean {
  return (
    faces[i] !== null &&
    blockReason(geometry, i, (j) => faces[j] !== null) === null
  )
}

/** Every pair of free, matching tiles, in place order. */
export function freePairs(
  geometry: Geometry,
  faces: Faces,
): [number, number][] {
  const free: number[] = []
  for (let i = 0; i < geometry.size; i++) {
    if (isFree(geometry, faces, i)) free.push(i)
  }
  const pairs: [number, number][] = []
  for (let a = 0; a < free.length; a++) {
    for (let b = a + 1; b < free.length; b++) {
      if (matches(faces[free[a]]!, faces[free[b]]!)) {
        pairs.push([free[a], free[b]])
      }
    }
  }
  return pairs
}
