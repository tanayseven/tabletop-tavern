import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * One trick of Hearts, laid out as a cross in front of the four seats. West
 * leads a diamond, North covers it, East -- out of diamonds -- dumps the Queen
 * of Spades, and you duck underneath. North takes the trick and its thirteen
 * points.
 */
const W = 120
const H = 64
const CW = 11
const CH = 15
const MID = { x: W / 2, y: H / 2 }

type SeatId = 'w' | 'n' | 'e' | 's'

/** Where each seat sits, and where its card lands in the trick. */
const SEATS: Record<SeatId, { seat: Patch; slot: Patch; label: string }> = {
  w: { seat: { x: 18, y: MID.y }, slot: { x: 44, y: MID.y }, label: 'W' },
  n: { seat: { x: MID.x, y: 3 }, slot: { x: MID.x, y: 16 }, label: 'N' },
  e: { seat: { x: 102, y: MID.y }, slot: { x: 76, y: MID.y }, label: 'E' },
  s: { seat: { x: MID.x, y: 61 }, slot: { x: MID.x, y: 48 }, label: 'You' },
}

/** In the order they are played. */
const PLAYS: [SeatId, string, boolean][] = [
  ['w', '9♦', true],
  ['n', 'J♦', true],
  ['e', 'Q♠', false],
  ['s', '4♦', true],
]

function face(at: Patch): Sprite {
  return {
    kind: 'rect',
    x: at.x!,
    y: at.y!,
    w: CW,
    h: CH,
    r: 1.5,
    role: 'bg',
    outlined: true,
    hidden: true,
  }
}

function label(at: Patch, text: string, red: boolean): Sprite {
  return {
    kind: 'text',
    x: at.x!,
    y: at.y!,
    text,
    size: 5.5,
    role: red ? 'x' : 'text',
    hidden: true,
  }
}

export default function hearts(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      ...MID,
      w: 56,
      h: 50,
      r: 3,
      role: 'grid',
      stroke: true,
    },
    ...Object.values(SEATS).map(({ seat, label: text }): Sprite => ({
      kind: 'text',
      x: seat.x!,
      y: seat.y!,
      text,
      size: 6,
      role: 'muted',
    })),
  ]

  const sprites: Record<string, Sprite> = {
    star: {
      kind: 'text',
      x: MID.x + 9,
      y: 10,
      text: '★',
      size: 6,
      role: 'win',
      hidden: true,
    },
    score: {
      kind: 'text',
      x: 18,
      y: 10,
      text: 'N +13',
      size: 6,
      role: 'win',
      hidden: true,
    },
  }
  for (const [id, text, red] of PLAYS) {
    sprites[`c${id}`] = face(SEATS[id].seat)
    sprites[`t${id}`] = label(SEATS[id].seat, text, red)
  }

  const play = (id: SeatId): Record<string, Patch> => ({
    [`c${id}`]: { ...SEATS[id].slot, ...show },
    [`t${id}`]: { ...SEATS[id].slot, ...show },
  })

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      play('w'),
      play('n'),
      play('e'),
      play('s'),
      // The finished trick stays on the table, as in the game: the winning
      // card starred and the points named. It is also the still picture.
      { star: show, score: show },
    ],
  }
}
