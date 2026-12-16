import { geometryOf, type BoardSize } from './game'

/**
 * Keyboard movement between lines. The board is laid out on a lattice of
 * (2n + 1) x (2n + 1) slots — dots on even/even, boxes on odd/odd, lines in
 * between — and the lines are visited in reading order of that lattice:
 *
 * - Left and Right step to the previous or next line in reading order, so at
 *   the end of a row of horizontal lines they wrap onto the row of vertical
 *   lines below it, and back.
 * - Up and Down move straight along the line's own column, to the next line of
 *   the same direction, and stop at the edge.
 */
export type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

export function isArrow(key: string): key is Arrow {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown'
  )
}

/** A line's slot on the lattice. */
export function slotOf(size: BoardSize, line: number): [number, number] {
  const l = geometryOf(size).lines[line]
  return l.horizontal ? [2 * l.row, 2 * l.col + 1] : [2 * l.row + 1, 2 * l.col]
}

const ORDERS = new Map<BoardSize, number[]>()

/** Every line, in reading order of the lattice. */
export function readingOrder(size: BoardSize): readonly number[] {
  let order = ORDERS.get(size)
  if (!order) {
    order = geometryOf(size)
      .lines.map((_, i) => i)
      .sort((a, b) => {
        const [ar, ac] = slotOf(size, a)
        const [br, bc] = slotOf(size, b)
        return ar - br || ac - bc
      })
    ORDERS.set(size, order)
  }
  return order
}

/** The line focus moves to from `line` on `key`; `line` itself at an edge. */
export function neighbour(size: BoardSize, line: number, key: Arrow): number {
  const order = readingOrder(size)
  const at = order.indexOf(line)
  switch (key) {
    case 'ArrowLeft':
      return order[Math.max(0, at - 1)]
    case 'ArrowRight':
      return order[Math.min(order.length - 1, at + 1)]
    case 'ArrowUp':
    case 'ArrowDown': {
      const [row, col] = slotOf(size, line)
      const target = row + (key === 'ArrowUp' ? -2 : 2)
      return (
        order.find((l) => {
          const [r, c] = slotOf(size, l)
          return r === target && c === col
        }) ?? line
      )
    }
  }
}
