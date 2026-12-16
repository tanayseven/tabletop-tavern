import { allLines, board, glyph, moveTo } from '../kit'
import type { Role, Scene, Sprite } from '../scene'

/**
 * Shogi: the bishop exchange that opens many games, and then what makes the
 * game shogi -- the captured bishop changes sides, waits in hand beside the
 * board, and is dropped back on to it.
 *
 * Squares are named as on a real board: file 9 on the left, rank a at the top,
 * Sente at the bottom. A preview can't turn the tiles round to show who owns
 * them, so the two sides take the two mark colours instead.
 */
const W = 120
const H = 64

/** Column and row of a square such as "7g". */
function cell(name: string): [number, number] {
  return [9 - Number(name[0]), 'abcdefghi'.indexOf(name[1])]
}

const SENTE: Role = 'o'
const GOTE: Role = 'x'

const START: [string, string, Role][] = [
  ['香', '9i', SENTE],
  ['桂', '8i', SENTE],
  ['銀', '7i', SENTE],
  ['金', '6i', SENTE],
  ['玉', '5i', SENTE],
  ['金', '4i', SENTE],
  ['銀', '3i', SENTE],
  ['桂', '2i', SENTE],
  ['香', '1i', SENTE],
  ['飛', '2h', SENTE],
  ['香', '9a', GOTE],
  ['桂', '8a', GOTE],
  ['銀', '7a', GOTE],
  ['金', '6a', GOTE],
  ['王', '5a', GOTE],
  ['金', '4a', GOTE],
  ['桂', '2a', GOTE],
  ['香', '1a', GOTE],
  ['飛', '8b', GOTE],
]

export default function shogi(): Scene {
  const b = board(9, 9, 6.4, W, H)
  const piece = (text: string, name: string, role: Role, hidden = false) =>
    glyph(b, text, ...cell(name), role, hidden)
  const to = (name: string) => moveTo(b, ...cell(name))
  // The hands: Sente's beside the bottom-right corner, Gote's the top-left.
  const senteHand = moveTo(b, 10.2, 8)
  const goteHand = moveTo(b, -1.2, 0)

  // Everything that never moves is drawn once, with the board.
  const still: Sprite[] = START.map(([text, name, role]) =>
    piece(text, name, role),
  )
  for (let file = 1; file <= 9; file++) {
    if (file !== 7) still.push(piece('歩', `${file}g`, SENTE))
    if (file !== 3) still.push(piece('歩', `${file}c`, GOTE))
  }

  return {
    width: W,
    height: H,
    board: [...allLines(b), ...still],
    sprites: {
      sp: piece('歩', '7g', SENTE),
      gp: piece('歩', '3c', GOTE),
      sb: piece('角', '8h', SENTE),
      gb: piece('角', '2b', GOTE),
      gs: piece('銀', '3a', GOTE),
    },
    steps: [
      { sp: to('7f') }, // 7g-7f opens the bishop's diagonal
      { gp: to('3d') }, // 3c-3d opens Gote's
      // Bishop takes bishop and promotes to a horse; the captured bishop
      // changes sides and goes to Sente's hand.
      {
        sb: { ...to('2b'), text: '馬' },
        gb: { ...senteHand, role: SENTE },
      },
      // The silver takes the horse, which goes to Gote's hand as a bishop.
      { gs: to('2b'), sb: { ...goteHand, text: '角', role: GOTE } },
      // Sente drops its bishop back on the board: the move only shogi has.
      { gb: { ...to('5e'), role: 'win' } },
    ],
  }
}
