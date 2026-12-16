import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * TriPeaks: three overlapping peaks of cards over a stock and a pile. One
 * unbroken run goes from the bottom row onto the pile, each card a rank
 * above or below the last, and every pair that leaves turns the card they
 * were covering face up -- which then joins the run.
 */
const W = 120
const H = 64
const CW = 9
const CH = 12
const STEP = 9.5
const LEFT = (W - 10 * STEP) / 2
/** Centre of a place `x` card widths from the left, in row `row` (0 = top). */
const cx = (x: number) => LEFT + x * STEP + STEP / 2
const cy = (row: number) => 12 + row * 6

const STOCK = { x: 48, y: 51 }
const PILE = { x: 64, y: 51 }

function card(x: number, y: number, faceUp: boolean): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: CW,
    h: CH,
    r: 1.2,
    role: faceUp ? 'bg' : 'muted',
    outlined: true,
  }
}

function label(x: number, y: number, text: string, hidden = false): Sprite {
  const red = text.endsWith('♥') || text.endsWith('♦')
  return {
    kind: 'text',
    x,
    y,
    text,
    size: 4.5,
    role: red ? 'x' : 'text',
    hidden,
  }
}

/** Moves card `id` and its label onto the pile. */
function toPile(id: string): Record<string, Patch> {
  return { [`c${id}`]: PILE, [`t${id}`]: PILE }
}

export default function tripeaksSolitaire(): Scene {
  const board: Sprite[] = []
  // The two upper rows, and the row above the bottom: all face down.
  for (let p = 0; p < 3; p++) board.push(card(cx(3 * p + 1.5), cy(0), false))
  for (let p = 0; p < 3; p++) {
    for (const side of [0, 1]) {
      // The first peak's left card is a sprite: the run uncovers it.
      if (p === 0 && side === 0) continue
      board.push(card(cx(3 * p + side + 1), cy(1), false))
    }
  }
  // The first two of the nine are sprites below: they turn over and leave.
  for (let j = 2; j < 9; j++) board.push(card(cx(j + 0.5), cy(2), false))
  // The bottom row's cards that stay put this time round.
  const rest = ['K♠', '3♥', 'J♦', '2♣', 'Q♥', '4♠', 'A♦']
  rest.forEach((text, i) => {
    board.push(card(cx(i + 3), cy(3), true), label(cx(i + 3), cy(3), text))
  })
  board.push(
    card(STOCK.x, STOCK.y, false),
    card(PILE.x, PILE.y, true),
    label(PILE.x, PILE.y, '5♥'),
  )

  // Painted in play order, so each card lands on top of the pile.
  const sprites: Record<string, Sprite> = {}
  const moving: [string, number, number, string, boolean][] = [
    // Uncovered when 9♥ and 8♥ have both gone; a 6 doesn't fit, so the run
    // stops there. First, so the row below paints over it.
    ['f', cx(1), cy(1), '6♦', true],
    ['a', cx(0), cy(3), '6♣', false],
    ['b', cx(1), cy(3), '7♦', false],
    ['c', cx(2), cy(3), '8♠', false],
    // Face up only once both cards covering them have gone.
    ['d', cx(0.5), cy(2), '9♥', true],
    ['e', cx(1.5), cy(2), '8♥', true],
  ]
  // A card that starts face down shows its back until it is revealed, and
  // leaves nothing behind when it goes to the pile.
  for (const [id, x, y, text, faceDown] of moving) {
    sprites[`c${id}`] = card(x, y, !faceDown)
    sprites[`t${id}`] = label(x, y, text, faceDown)
  }
  sprites.run = {
    kind: 'text',
    x: 90,
    y: PILE.y,
    text: 'Run 0',
    size: 6,
    role: 'muted',
  }

  const reveal = (id: string): Record<string, Patch> => ({
    [`c${id}`]: { role: 'bg' },
    [`t${id}`]: show,
  })
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      { ...toPile('a'), run: { text: 'Run 1' } },
      { ...toPile('b'), ...reveal('d'), run: { text: 'Run 2' } },
      { ...toPile('c'), ...reveal('e'), run: { text: 'Run 3' } },
      { ...toPile('d'), run: { text: 'Run 4' } },
      { ...toPile('e'), ...reveal('f'), run: { text: 'Run 5', role: 'win' } },
    ],
  }
}
