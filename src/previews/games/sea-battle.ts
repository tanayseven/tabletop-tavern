import { allLines, at, board, glyph, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Shots land on the enemy sea: two misses, then three hits in a row that sink
 * a Frigate -- outlined, with the water around it marked all at once, the way
 * the game marks it.
 */
export default function seaBattle(): Scene {
  const b = board(10, 6, 9, W, H)
  const ship: [number, number][] = [
    [4, 2],
    [5, 2],
    [6, 2],
  ]

  const sprites: Record<string, Sprite> = {
    miss0: glyph(b, '•', 1, 1, 'muted'),
    miss1: glyph(b, '•', 8, 4, 'muted'),
  }
  ship.forEach(([c, r], i) => {
    sprites[`hit${i}`] = glyph(b, '✕', c, r, 'x')
  })

  const from = at(b, 4, 2)
  sprites.outline = {
    kind: 'rect',
    x: at(b, 5, 2).x,
    y: from.y,
    w: b.cell * 3 - 1,
    h: b.cell - 1,
    r: 1,
    role: 'x',
    stroke: true,
    hidden: true,
  }

  // The ring of water around the sunk ship, every cell beside or diagonal.
  const sunk: Record<string, Patch> = { hit2: show, outline: show }
  for (let r = 1; r <= 3; r++) {
    for (let c = 3; c <= 7; c++) {
      if (r === 2 && c >= 4 && c <= 6) continue
      const id = `w${c}_${r}`
      sprites[id] = glyph(b, '~', c, r, 'o')
      sunk[id] = show
    }
  }

  return {
    width: W,
    height: H,
    board: allLines(b, 'grid'),
    sprites,
    steps: [
      { miss0: show },
      { miss1: show },
      { hit0: show },
      { hit1: show },
      sunk,
    ],
  }
}
