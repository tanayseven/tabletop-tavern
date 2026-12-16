import { squarePosition, type Jump } from './layouts'

/**
 * Geometry for the snakes and ladders drawn over the board, in a 10 by 10
 * coordinate space where one unit is one square. Every layout -- named or
 * random -- goes through these two functions, so they are all drawn the same
 * way. Ladders are straight rails and rungs; snakes are a wave with a head, so
 * the two differ in shape and never rely on colour alone.
 */

export interface Segment {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

export interface LadderShape {
  readonly rails: readonly Segment[]
  readonly rungs: readonly Segment[]
}

export interface SnakeShape {
  /** An SVG path `d` attribute. */
  readonly body: string
  readonly head: { readonly cx: number; readonly cy: number }
}

/** The centre of a square, in board units. */
export function centre(square: number): [number, number] {
  const { row, column } = squarePosition(square)
  return [column + 0.5, row + 0.5]
}

const round = (n: number) => Math.round(n * 1000) / 1000

export function ladderShape({ from, to }: Jump): LadderShape {
  const [ax, ay] = centre(from)
  const [bx, by] = centre(to)
  const length = Math.hypot(bx - ax, by - ay)
  // Half the rail spacing, perpendicular to the ladder.
  const px = (-(by - ay) / length) * 0.16
  const py = ((bx - ax) / length) * 0.16

  const segment = (x1: number, y1: number, x2: number, y2: number) => ({
    x1: round(x1),
    y1: round(y1),
    x2: round(x2),
    y2: round(y2),
  })

  const rails = [
    segment(ax + px, ay + py, bx + px, by + py),
    segment(ax - px, ay - py, bx - px, by - py),
  ]
  const count = Math.max(2, Math.floor(length / 0.45))
  const rungs: Segment[] = []
  for (let k = 1; k < count; k++) {
    const x = ax + ((bx - ax) * k) / count
    const y = ay + ((by - ay) * k) / count
    rungs.push(segment(x + px, y + py, x - px, y - py))
  }
  return { rails, rungs }
}

export function snakeShape({ from, to }: Jump): SnakeShape {
  const [ax, ay] = centre(from)
  const [bx, by] = centre(to)
  const length = Math.hypot(bx - ax, by - ay)
  const nx = -(by - ay) / length
  const ny = (bx - ax) / length
  const waves = Math.max(1, Math.round(length / 2))

  const points: string[] = []
  const samples = 32
  for (let k = 0; k <= samples; k++) {
    const t = k / samples
    // Tapers towards the tail, so the head end reads as the head.
    const offset = Math.sin(t * Math.PI * 2 * waves) * 0.3 * (1 - 0.5 * t)
    points.push(
      `${round(ax + (bx - ax) * t + nx * offset)} ${round(ay + (by - ay) * t + ny * offset)}`,
    )
  }
  return { body: `M ${points.join(' L ')}`, head: { cx: ax, cy: ay } }
}
