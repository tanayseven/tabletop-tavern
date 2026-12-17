/**
 * The geometry of a six-sided die, for drawing one (Die.svelte). Nothing here
 * decides a roll: games roll with their own rng.
 */

export type Face = 1 | 2 | 3 | 4 | 5 | 6

/**
 * Where the pips sit on a 3x3 grid for each face, cells numbered left to
 * right, top to bottom.
 */
export const PIP_LAYOUT: Record<Face, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

type Vec = readonly [number, number, number]

/**
 * One fixed die, as the direction each face points: 1 front, 2 up, 3 right,
 * and their opposites. Opposite faces add up to 7, as on a real die, and every
 * view of it below is this one die turned, so its handedness never changes.
 */
const NORMALS: Record<Face, Vec> = {
  1: [0, 0, 1],
  6: [0, 0, -1],
  2: [0, 1, 0],
  5: [0, -1, 0],
  3: [1, 0, 0],
  4: [-1, 0, 0],
}

const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6]

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

const faceAlong = (v: Vec): Face =>
  FACES.find((f) => NORMALS[f].every((c, i) => c === v[i]))!

/**
 * The faces showing on top and on the right when `front` faces the viewer:
 * the die turned so that `front` points at you with its lowest neighbour on
 * top. With up as y and towards you as z, right is up × towards.
 */
export function orientation(front: Face): { top: Face; right: Face } {
  const top = FACES.find((f) => f !== front && f !== 7 - front)!
  const right = faceAlong(cross(NORMALS[top], NORMALS[front]))
  return { top, right }
}

/** Any face, for the tumble's blur of faces. Decorative only. */
export function randomFace(rng: () => number = Math.random): Face {
  return (Math.floor(rng() * 6) + 1) as Face
}

export function isFace(value: unknown): value is Face {
  return (
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 6
  )
}
