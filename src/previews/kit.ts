import type { Patch, Role, Sprite } from './scene'

/**
 * A square board of `cols` x `rows` cells, `cell` units each, with its
 * top-left corner at (x, y). Scenes place things by cell rather than by
 * coordinate, so they read like a move list.
 */
export interface Board {
  x: number
  y: number
  cols: number
  rows: number
  cell: number
}

export function board(
  cols: number,
  rows: number,
  cell: number,
  width: number,
  height: number,
): Board {
  return {
    x: (width - cols * cell) / 2,
    y: (height - rows * cell) / 2,
    cols,
    rows,
    cell,
  }
}

/** Centre of the cell at (col, row). */
export function at(b: Board, col: number, row: number) {
  return { x: b.x + (col + 0.5) * b.cell, y: b.y + (row + 0.5) * b.cell }
}

/** The inner lines of a grid, like a Tic Tac Toe board. */
export function innerLines(b: Board, role: Role = 'grid', every = 1): Sprite[] {
  const lines: Sprite[] = []
  for (let c = every; c < b.cols; c += every) {
    lines.push({
      kind: 'line',
      x: b.x + c * b.cell,
      y: b.y,
      w: 0,
      h: b.rows * b.cell,
      role,
    })
  }
  for (let r = every; r < b.rows; r += every) {
    lines.push({
      kind: 'line',
      x: b.x,
      y: b.y + r * b.cell,
      w: b.cols * b.cell,
      h: 0,
      role,
    })
  }
  return lines
}

/** Every line of a grid, border included, like a Sudoku or Go board. */
export function allLines(b: Board, role: Role = 'grid', every = 1): Sprite[] {
  return [
    ...innerLines(b, role, every),
    {
      kind: 'rect',
      ...centre(b),
      w: b.cols * b.cell,
      h: b.rows * b.cell,
      role,
      stroke: true,
    },
  ]
}

function centre(b: Board) {
  return { x: b.x + (b.cols * b.cell) / 2, y: b.y + (b.rows * b.cell) / 2 }
}

/** Alternating squares, like a chess or draughts board. */
export function checkered(b: Board): Sprite[] {
  const squares: Sprite[] = []
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      squares.push({
        kind: 'rect',
        ...at(b, c, r),
        w: b.cell,
        h: b.cell,
        role: (r + c) % 2 ? 'muted' : 'bg',
      })
    }
  }
  return squares
}

/** A mark or piece drawn as a character, hidden until a step shows it. */
export function glyph(
  b: Board,
  text: string,
  col: number,
  row: number,
  role: Role,
  hidden = true,
): Sprite {
  return {
    kind: 'text',
    ...at(b, col, row),
    text,
    size: b.cell * 0.8,
    role,
    hidden,
  }
}

/** A round counter: a stone, disc or token. */
export function disc(
  b: Board,
  col: number,
  row: number,
  role: Role,
  hidden = true,
): Sprite {
  return { kind: 'circle', ...at(b, col, row), r: b.cell * 0.38, role, hidden }
}

/** Moves a sprite to a cell. */
export function moveTo(b: Board, col: number, row: number): Patch {
  return at(b, col, row)
}

export const show: Patch = { hidden: false }
export const hide: Patch = { hidden: true }
