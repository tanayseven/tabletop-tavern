import {
  allLines,
  at,
  board,
  checkered,
  disc,
  glyph,
  hide,
  innerLines,
  moveTo,
  show,
  type Board,
} from './kit'
import type { Patch, Scene, Sprite } from './scene'

/**
 * One looping preview per game in the registry, keyed by id. Every scene uses
 * the same 120 x 64 viewBox, roughly the shape of the space a menu card has
 * between its note and its title.
 */
const W = 120
const H = 64

function ticTacToe(): Scene {
  const b = board(3, 3, 18, W, H)
  const moves: [string, number, number, 'x' | 'o'][] = [
    ['X', 0, 0, 'x'],
    ['O', 1, 0, 'o'],
    ['X', 1, 1, 'x'],
    ['O', 2, 0, 'o'],
    ['X', 2, 2, 'x'],
  ]
  const sprites: Record<string, Sprite> = {}
  moves.forEach(([text, c, r, role], i) => {
    sprites[`m${i}`] = glyph(b, text, c, r, role)
  })
  const from = at(b, 0, 0)
  const to = at(b, 2, 2)
  sprites.win = {
    kind: 'line',
    ...from,
    w: to.x - from.x,
    h: to.y - from.y,
    role: 'win',
    hidden: true,
  }
  return {
    width: W,
    height: H,
    board: innerLines(b),
    sprites,
    steps: [...moves.map((_, i) => ({ [`m${i}`]: show })), { win: show }],
  }
}

function advancedTicTacToe(): Scene {
  const b = board(9, 9, 6.4, W, H)
  // Each move's cell within its small board names the board the next move
  // must go in -- the rule the whole game turns on, and what the ring shows.
  const moves: [number, number, 'x' | 'o'][] = [
    [3, 3, 'x'], // centre board, top-left cell → top-left board
    [2, 2, 'o'], // top-left board, bottom-right cell → bottom-right board
    [6, 6, 'x'], // → top-left board again
    [1, 1, 'o'], // → centre board
    [4, 4, 'x'],
  ]
  const ringAt = (col: number, row: number): Patch => {
    const sub = { c: col % 3, r: row % 3 }
    return {
      x: b.x + (sub.c * 3 + 1.5) * b.cell,
      y: b.y + (sub.r * 3 + 1.5) * b.cell,
    }
  }
  const sprites: Record<string, Sprite> = {
    ring: {
      kind: 'rect',
      x: b.x + 4.5 * b.cell,
      y: b.y + 4.5 * b.cell,
      w: b.cell * 3,
      h: b.cell * 3,
      role: 'win',
      stroke: true,
    },
  }
  moves.forEach(([c, r, role], i) => {
    sprites[`m${i}`] = glyph(b, role === 'x' ? 'X' : 'O', c, r, role)
  })
  return {
    width: W,
    height: H,
    board: [...innerLines(b, 'muted'), ...innerLines(b, 'grid', 3)],
    sprites,
    steps: moves.map(([c, r], i) => ({ [`m${i}`]: show, ring: ringAt(c, r) })),
  }
}

function chess(): Scene {
  const b = board(8, 8, 7, W, H)
  // Columns a-h are 0-7; rank 8 is row 0. The four-move mate.
  const pieces: Record<string, [string, number, number, 'x' | 'o']> = {
    wp: ['♟', 4, 6, 'o'],
    wb: ['♝', 5, 7, 'o'],
    wq: ['♛', 3, 7, 'o'],
    wk: ['♚', 4, 7, 'o'],
    bp: ['♟', 4, 1, 'x'],
    bf: ['♟', 5, 1, 'x'],
    bn: ['♞', 1, 0, 'x'],
    bk: ['♚', 4, 0, 'x'],
    bn2: ['♞', 6, 0, 'x'],
  }
  const sprites: Record<string, Sprite> = {}
  for (const [id, [text, c, r, role]] of Object.entries(pieces)) {
    sprites[id] = glyph(b, text, c, r, role, false)
  }
  return {
    width: W,
    height: H,
    board: checkered(b),
    sprites,
    steps: [
      { wp: moveTo(b, 4, 4) }, // e4
      { bp: moveTo(b, 4, 3) }, // e5
      { wb: moveTo(b, 2, 4) }, // Bc4
      { bn: moveTo(b, 2, 2) }, // Nc6
      { wq: moveTo(b, 7, 3) }, // Qh5
      { bn2: moveTo(b, 5, 2) }, // Nf6??
      { wq: moveTo(b, 5, 1), bf: hide }, // Qxf7#
      { bk: { role: 'win' } },
    ],
  }
}

function checkers(): Scene {
  const b = board(6, 6, 9, W, H)
  const dark: [number, number][] = [
    [1, 0],
    [3, 0],
    [5, 0],
    [0, 1],
    [2, 1],
    [4, 1],
  ]
  const light: [number, number][] = [
    [1, 4],
    [3, 4],
    [5, 4],
    [0, 5],
    [2, 5],
    [4, 5],
  ]
  const sprites: Record<string, Sprite> = {}
  dark.forEach(([c, r], i) => (sprites[`d${i}`] = disc(b, c, r, 'x', false)))
  light.forEach(([c, r], i) => (sprites[`l${i}`] = disc(b, c, r, 'o', false)))
  return {
    width: W,
    height: H,
    board: checkered(b),
    sprites,
    steps: [
      { l0: moveTo(b, 2, 3) },
      { d4: moveTo(b, 1, 2) },
      { l1: moveTo(b, 4, 3) },
      { d4: moveTo(b, 3, 4), l0: hide }, // jumps the light piece
      { l5: moveTo(b, 2, 3), d4: hide }, // and is jumped straight back
    ],
  }
}

function numberGrid(
  solution: string[],
  givens: (r: number, c: number) => boolean,
  fills: [number, number][],
  b: Board,
  boxLines: Sprite[],
): Scene {
  const board: Sprite[] = [...allLines(b, 'muted'), ...boxLines]
  for (let r = 0; r < solution.length; r++) {
    for (let c = 0; c < solution.length; c++) {
      if (givens(r, c)) {
        board.push({
          kind: 'text',
          ...at(b, c, r),
          text: solution[r][c],
          size: b.cell * 0.75,
          role: 'text',
        })
      }
    }
  }
  const sprites: Record<string, Sprite> = {}
  fills.forEach(([r, c], i) => {
    sprites[`f${i}`] = {
      kind: 'text',
      ...at(b, c, r),
      text: solution[r][c],
      size: b.cell * 0.75,
      role: 'o',
      hidden: true,
    }
  })
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: fills.map((_, i) => ({ [`f${i}`]: show })),
  }
}

function boxLines(b: Board, everyCol: number, everyRow: number): Sprite[] {
  const lines: Sprite[] = []
  for (let c = everyCol; c < b.cols; c += everyCol) {
    lines.push({
      kind: 'line',
      x: b.x + c * b.cell,
      y: b.y,
      w: 0,
      h: b.rows * b.cell,
      role: 'grid',
    })
  }
  for (let r = everyRow; r < b.rows; r += everyRow) {
    lines.push({
      kind: 'line',
      x: b.x,
      y: b.y + r * b.cell,
      w: b.cols * b.cell,
      h: 0,
      role: 'grid',
    })
  }
  lines.push({
    kind: 'rect',
    x: b.x + (b.cols * b.cell) / 2,
    y: b.y + (b.rows * b.cell) / 2,
    w: b.cols * b.cell,
    h: b.rows * b.cell,
    role: 'grid',
    stroke: true,
  })
  return lines
}

const SUDOKU = [
  '534678912',
  '672195348',
  '198342567',
  '859761423',
  '426853791',
  '713924856',
  '961537284',
  '287419635',
  '345286179',
]

function sudoku(): Scene {
  const b = board(9, 9, 6.4, W, H)
  const fills: [number, number][] = [
    [0, 2],
    [1, 1],
    [2, 0],
    [4, 4],
    [3, 5],
    [5, 3],
    [8, 8],
    [7, 6],
  ]
  const isFill = (r: number, c: number) =>
    fills.some(([fr, fc]) => fr === r && fc === c)
  return numberGrid(
    SUDOKU,
    (r, c) => !isFill(r, c) && (r * 4 + c * 7) % 3 === 0,
    fills,
    b,
    boxLines(b, 3, 3),
  )
}

const MINI_SUDOKU = ['123456', '456123', '231564', '564231', '312645', '645312']

function miniSudoku(): Scene {
  const b = board(6, 6, 9.3, W, H)
  const fills: [number, number][] = [
    [0, 1],
    [1, 4],
    [2, 2],
    [3, 3],
    [4, 0],
    [5, 5],
  ]
  const isFill = (r: number, c: number) =>
    fills.some(([fr, fc]) => fr === r && fc === c)
  return numberGrid(
    MINI_SUDOKU,
    (r, c) => !isFill(r, c) && (r + c) % 2 === 0,
    fills,
    b,
    boxLines(b, 3, 2),
  )
}

function minesweeper(): Scene {
  const b = board(8, 6, 9, W, H)
  const mines = new Set(['6,1', '2,4', '7,4'])
  const isMine = (c: number, r: number) => mines.has(`${c},${r}`)
  const count = (c: number, r: number) => {
    let n = 0
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) if (isMine(c + dc, r + dr)) n++
    return n
  }

  // What's under the covers, drawn once.
  const under: Sprite[] = [...allLines(b, 'muted')]
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const n = count(c, r)
      if (!isMine(c, r) && n > 0) {
        under.push({
          kind: 'text',
          ...at(b, c, r),
          text: String(n),
          size: b.cell * 0.7,
          role: n > 1 ? 'x' : 'o',
        })
      }
    }
  }

  // The first click opens every connected empty cell and the numbers around
  // them, the way the game's flood fill does.
  const opened = new Set<string>()
  const queue: [number, number][] = [[0, 0]]
  while (queue.length) {
    const [c, r] = queue.pop()!
    const key = `${c},${r}`
    if (opened.has(key) || c < 0 || r < 0 || c >= b.cols || r >= b.rows)
      continue
    opened.add(key)
    if (count(c, r) === 0)
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) queue.push([c + dc, r + dr])
  }

  const sprites: Record<string, Sprite> = {}
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      sprites[`c${c}_${r}`] = {
        kind: 'rect',
        ...at(b, c, r),
        w: b.cell - 1,
        h: b.cell - 1,
        r: 1,
        role: 'muted',
      }
    }
  }
  sprites.flag = glyph(b, '⚑', 6, 1, 'x')

  const flood: Record<string, Patch> = {}
  for (const key of opened) flood[`c${key.replace(',', '_')}`] = hide
  return {
    width: W,
    height: H,
    board: under,
    sprites,
    steps: [
      flood,
      { flag: show },
      { c7_0: hide },
      { c7_1: hide, c7_2: hide },
      { c6_2: hide },
    ],
  }
}

function ludo(): Scene {
  const b = board(9, 9, 6.4, W, H)
  const track: [number, number][] = [
    [1, 3],
    [2, 3],
    [3, 2],
    [3, 1],
    [3, 0],
    [4, 0],
    [5, 0],
    [5, 1],
    [5, 2],
    [6, 3],
    [7, 3],
    [8, 3],
    [8, 4],
    [8, 5],
    [7, 5],
    [6, 5],
    [5, 6],
    [5, 7],
  ]
  const squares: Sprite[] = []
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const arm = (r >= 3 && r <= 5) !== (c >= 3 && c <= 5)
      if (arm)
        squares.push({
          kind: 'rect',
          ...at(b, c, r),
          w: b.cell,
          h: b.cell,
          role: 'muted',
          stroke: true,
        })
    }
  }
  const yards: Sprite[] = (
    [
      [1, 1, 'x'],
      [7, 1, 'win'],
      [7, 7, 'o'],
      [1, 7, 'text'],
    ] as const
  ).map(([c, r, role]) => ({
    kind: 'rect',
    ...at(b, c, r),
    w: b.cell * 3 - 1,
    h: b.cell * 3 - 1,
    r: 1.5,
    role,
    stroke: true,
  }))
  const dieAt = { x: b.x + 9 * b.cell + 14, y: H / 2 }
  const step = (n: number): Patch => moveTo(b, ...track[n])
  return {
    width: W,
    height: H,
    board: [
      ...squares,
      ...yards,
      {
        kind: 'rect',
        ...dieAt,
        w: 11,
        h: 11,
        r: 2,
        role: 'grid',
        stroke: true,
      },
    ],
    sprites: {
      red: disc(b, 1, 1, 'x', false),
      green: disc(b, 7, 7, 'o', false),
      die: { kind: 'text', ...dieAt, text: '', size: 8, role: 'text' },
    },
    steps: [
      { die: { text: '6' } },
      { red: step(0) },
      { die: { text: '4' } },
      { red: step(4) },
      { die: { text: '5' } },
      { red: step(9) },
      { die: { text: '6' } },
      { green: moveTo(b, 7, 5) },
    ],
  }
}

function snakesAndLadders(): Scene {
  const b = board(6, 6, 9, W, H)
  const square = (n: number) => {
    const fromBottom = Math.floor((n - 1) / 6)
    const along = (n - 1) % 6
    const col = fromBottom % 2 === 0 ? along : 5 - along
    return at(b, col, 5 - fromBottom)
  }
  const numbers: Sprite[] = []
  for (let n = 1; n <= 36; n++) {
    const p = square(n)
    numbers.push({
      kind: 'text',
      x: p.x - 2.4,
      y: p.y - 2.4,
      text: String(n),
      size: 2.8,
      role: 'muted',
    })
  }
  const link = (from: number, to: number, role: 'win' | 'x'): Sprite => {
    const a = square(from)
    const z = square(to)
    return { kind: 'line', ...a, w: z.x - a.x, h: z.y - a.y, role }
  }
  const dieAt = { x: b.x + 6 * b.cell + 16, y: H / 2 }
  return {
    width: W,
    height: H,
    board: [
      ...allLines(b, 'muted'),
      ...numbers,
      link(3, 16, 'win'),
      link(27, 9, 'x'),
      {
        kind: 'rect',
        ...dieAt,
        w: 11,
        h: 11,
        r: 2,
        role: 'grid',
        stroke: true,
      },
    ],
    sprites: {
      token: { kind: 'circle', ...square(1), r: 3, role: 'o' },
      die: { kind: 'text', ...dieAt, text: '', size: 8, role: 'text' },
    },
    steps: [
      { die: { text: '2' } },
      { token: square(3) },
      { token: square(16) }, // up the ladder
      { die: { text: '5' } },
      { token: square(21) },
      { die: { text: '6' } },
      { token: square(27) },
      { token: square(9) }, // down the snake
    ],
  }
}

function solitaire(): Scene {
  const cw = 13
  const ch = 18
  const colX = (i: number) => 14 + i * 17
  const card = (x: number, y: number, faceUp: boolean): Sprite => ({
    kind: 'rect',
    x,
    y,
    w: cw,
    h: ch,
    r: 1.5,
    role: faceUp ? 'bg' : 'muted',
    outlined: true,
  })
  const label = (x: number, y: number, text: string, red: boolean): Sprite => ({
    kind: 'text',
    x,
    y: y - 4,
    text,
    size: 5.5,
    role: red ? 'x' : 'text',
  })
  const foundation = { x: 104, y: 14 }
  const board: Sprite[] = [
    {
      kind: 'rect',
      ...foundation,
      w: cw,
      h: ch,
      r: 1.5,
      role: 'muted',
      stroke: true,
    },
    // Face-down cards under each column.
    ...[0, 1, 2, 3, 4].flatMap((i) =>
      Array.from({ length: i }, (_, k) => card(colX(i), 14 + k * 4, false)),
    ),
  ]
  const top = (i: number) => 14 + i * 4
  return {
    width: W,
    height: H,
    board,
    sprites: {
      c0: card(colX(0), top(0), true),
      t0: label(colX(0), top(0), 'A♥', true),
      c1: card(colX(1), top(1), true),
      t1: label(colX(1), top(1), 'K♠', false),
      c2: card(colX(2), top(2), true),
      t2: label(colX(2), top(2), '2♥', true),
      c3: card(colX(3), top(3), true),
      t3: label(colX(3), top(3), '8♣', false),
      c4: card(colX(4), top(4), true),
      t4: label(colX(4), top(4), '7♦', true),
    },
    steps: [
      { c0: foundation, t0: { ...foundation, y: foundation.y - 4 } },
      { c2: foundation, t2: { ...foundation, y: foundation.y - 4 } },
      // The 7♦ onto the 8♣: red on black, one lower.
      { c4: { x: colX(3), y: top(3) + 6 }, t4: { x: colX(3), y: top(3) + 2 } },
    ],
  }
}

/**
 * Later games keep their scene in its own file, `games/<id>.ts`, whose default
 * export builds it -- so adding a game's preview never means editing this one.
 */
const COLLECTED = import.meta.glob('./games/*.ts', {
  eager: true,
  import: 'default',
}) as Record<string, () => Scene>

function collected(): Record<string, () => Scene> {
  return Object.fromEntries(
    Object.entries(COLLECTED).map(([path, make]) => [
      path.slice('./games/'.length, -'.ts'.length),
      make,
    ]),
  )
}

export const SCENES: Record<string, () => Scene> = {
  'tic-tac-toe': ticTacToe,
  'advanced-tic-tac-toe': advancedTicTacToe,
  chess,
  checkers,
  sudoku,
  'mini-sudoku': miniSudoku,
  minesweeper,
  ludo,
  'snakes-and-ladders': snakesAndLadders,
  solitaire,
  ...collected(),
}

const built = new Map<string, Scene>()

/** The preview for a game, built on first use and kept. */
export function sceneFor(id: string): Scene | undefined {
  const make = SCENES[id]
  if (!make) return undefined
  let scene = built.get(id)
  if (!scene) {
    scene = make()
    built.set(id, scene)
  }
  return scene
}
