import { allLines, at, board, disc, show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Gomoku: a corner of the big board, where Black grows a diagonal into an open
 * four, White blocks one end, and Black completes five at the other.
 * Black stones are solid discs and White stones hollow rings, as in the game.
 */
export default function gomoku(): Scene {
  const b = board(9, 7, 8, W, H)

  const black = (c: number, r: number): Sprite => disc(b, c, r, 'text')
  const white = (c: number, r: number): Sprite => ({
    ...disc(b, c, r, 'text'),
    stroke: true,
  })

  const from = at(b, 2, 5)
  const to = at(b, 6, 1)

  return {
    width: W,
    height: H,
    board: allLines(b),
    sprites: {
      b1: black(4, 3),
      w1: white(5, 3),
      b2: black(3, 4),
      w2: white(4, 4),
      b3: black(5, 2),
      w3: white(4, 2),
      b4: black(6, 1),
      w4: white(7, 0),
      b5: black(2, 5),
      win: {
        kind: 'line',
        ...from,
        w: to.x - from.x,
        h: to.y - from.y,
        role: 'win',
        hidden: true,
      },
    },
    steps: [
      { b1: show },
      { w1: show },
      { b2: show },
      { w2: show },
      { b3: show }, // an open three on the rising diagonal
      { w3: show },
      { b4: show }, // an open four: two ways to make five
      { w4: show }, // White can only block one end
      { b5: show, win: show }, // five on the rising diagonal
    ],
  }
}
