import { at, board, moveTo, show, hide, type Board } from '../kit'
import type { Role, Scene, Sprite } from '../scene'

/**
 * Xiangqi: the cannon swings to the centre file, then jumps its own soldier
 * to take Black's centre soldier -- the jump capture no other chess piece
 * makes, and the move that opens most games.
 *
 * Pieces stand on the points where lines cross, so the board is a grid of
 * point centres: nine columns by ten rows, Red at the bottom.
 */
const W = 120
const H = 64

/** The point for a coordinate such as "e3", as a column and a drawn row. */
function cell(name: string): [number, number] {
  return ['abcdefghi'.indexOf(name[0]), 10 - Number(name.slice(1))]
}

function line(b: Board, from: string, to: string, role: Role): Sprite {
  const a = at(b, ...cell(from))
  const z = at(b, ...cell(to))
  return { kind: 'line', ...a, w: z.x - a.x, h: z.y - a.y, role }
}

/** The lines, the river gap and the two palaces' diagonals. */
function lines(b: Board): Sprite[] {
  const out: Sprite[] = []
  for (let rank = 1; rank <= 10; rank++) {
    out.push(line(b, `a${rank}`, `i${rank}`, 'grid'))
  }
  for (const file of 'abcdefghi') {
    if (file === 'a' || file === 'i') {
      out.push(line(b, `${file}1`, `${file}10`, 'grid'))
    } else {
      out.push(line(b, `${file}1`, `${file}5`, 'grid'))
      out.push(line(b, `${file}6`, `${file}10`, 'grid'))
    }
  }
  out.push(line(b, 'd1', 'f3', 'grid'), line(b, 'f1', 'd3', 'grid'))
  out.push(line(b, 'd8', 'f10', 'grid'), line(b, 'f8', 'd10', 'grid'))
  return out
}

/** A piece: a disc and its character, which always move together. */
function piece(b: Board, text: string, name: string, red: boolean) {
  const centre = at(b, ...cell(name))
  const disc: Sprite = {
    kind: 'circle',
    ...centre,
    r: b.cell * 0.42,
    role: 'bg',
    outlined: true,
  }
  const label: Sprite = {
    kind: 'text',
    ...centre,
    text,
    size: b.cell * 0.55,
    role: red ? 'x' : 'text',
  }
  return { disc, label }
}

const START: [string, string, boolean][] = [
  ['俥', 'a1', true],
  ['傌', 'b1', true],
  ['相', 'c1', true],
  ['仕', 'd1', true],
  ['帥', 'e1', true],
  ['仕', 'f1', true],
  ['相', 'g1', true],
  ['傌', 'h1', true],
  ['俥', 'i1', true],
  ['炮', 'b3', true],
  ['兵', 'a4', true],
  ['兵', 'c4', true],
  ['兵', 'e4', true],
  ['兵', 'g4', true],
  ['兵', 'i4', true],
  ['車', 'a10', false],
  ['馬', 'b10', false],
  ['象', 'c10', false],
  ['士', 'd10', false],
  ['將', 'e10', false],
  ['士', 'f10', false],
  ['象', 'g10', false],
  ['車', 'i10', false],
  ['砲', 'b8', false],
  ['砲', 'h8', false],
  ['卒', 'a7', false],
  ['卒', 'c7', false],
  ['卒', 'g7', false],
  ['卒', 'i7', false],
]

export default function xiangqi(): Scene {
  const b = board(9, 10, 6, W, H)

  // Everything that never moves is drawn once, with the board.
  const still: Sprite[] = []
  for (const [text, name, red] of START) {
    const { disc, label } = piece(b, text, name, red)
    still.push(disc, label)
  }

  const cannon = piece(b, '炮', 'h3', true)
  const horse = piece(b, '馬', 'h10', false)
  const soldier = piece(b, '卒', 'e7', false)
  const jump = { ...line(b, 'e3', 'e7', 'win'), hidden: true }

  const to = (name: string) => moveTo(b, ...cell(name))

  return {
    width: W,
    height: H,
    board: [...lines(b), ...still],
    sprites: {
      jump,
      cannon: cannon.disc,
      cannonText: cannon.label,
      horse: horse.disc,
      horseText: horse.label,
      soldier: soldier.disc,
      soldierText: soldier.label,
    },
    steps: [
      { cannon: to('e3'), cannonText: to('e3') }, // cannon to the centre
      { horse: to('g8'), horseText: to('g8') }, // horse out
      { jump: show }, // over its own soldier on e4...
      {
        jump: hide,
        cannon: { ...to('e7'), role: 'win' },
        cannonText: to('e7'),
        soldier: hide,
        soldierText: hide,
      }, // ...to take the soldier on e7
    ],
  }
}
