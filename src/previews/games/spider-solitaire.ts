import { hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * The moment Spider is played for: the Ace of spades goes onto a fanned run of
 * King to 2, and the finished run sweeps off the table into the first
 * completed-run space, turning up the card it was covering.
 */
const W = 120
const H = 64

const CW = 11
const CH = 15
const FAN = 2.3
const TOP = 26
const colX = (c: number) => 10 + c * 16
const fanY = (i: number) => TOP + i * FAN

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

function label(x: number, y: number, text: string, red = false): Sprite {
  return {
    kind: 'text',
    x,
    y: y - 3,
    text,
    size: 4.5,
    role: red ? 'x' : 'text',
  }
}

/** A static column: face-down cards under one face-up card. */
function column(c: number, down: number, top: string, red: boolean): Sprite[] {
  return [
    ...Array.from({ length: down }, (_, i) => card(colX(c), fanY(i), false)),
    card(colX(c), fanY(down), true),
    label(colX(c), fanY(down), top, red),
  ]
}

export default function spiderSolitaire(): Scene {
  const slot = { x: 82, y: 10 }
  const sprites: Record<string, Sprite> = {}

  // Column 1: a face-down card under King to 2 of spades.
  sprites.under = card(colX(0), TOP, false)
  for (let i = 0; i < 12; i++) {
    sprites[`r${i}`] = card(colX(0), fanY(i + 1), true)
  }
  sprites.two = label(colX(0), fanY(12), '2♠')
  sprites.underLabel = { ...label(colX(0), TOP, '5♥', true), hidden: true }

  // Column 4: the Ace of spades on a face-down card.
  sprites.cover = card(colX(3), TOP, false)
  sprites.coverLabel = { ...label(colX(3), TOP, '9♥', true), hidden: true }
  sprites.ace = card(colX(3), fanY(1), true)
  sprites.aceLabel = label(colX(3), fanY(1), 'A♠')

  const toSlot: Record<string, Patch> = {}
  for (let i = 0; i < 12; i++) toSlot[`r${i}`] = slot

  return {
    width: W,
    height: H,
    board: [
      // The stock, and three of the eight completed-run spaces.
      card(10, slot.y, false),
      ...[0, 1, 2].map((k): Sprite => ({
        kind: 'rect',
        x: slot.x + k * 14,
        y: slot.y,
        w: CW,
        h: CH,
        r: 1.2,
        role: 'muted',
        stroke: true,
      })),
      ...column(1, 2, '7♥', true),
      ...column(2, 1, 'Q♠', false),
      ...column(4, 3, '4♠', false),
      ...column(5, 1, 'J♥', true),
      ...column(6, 2, '10♠', false),
    ],
    sprites,
    steps: [
      // Select the Ace...
      { ace: { role: 'win' } },
      // ...and put it on the 2, finishing King to Ace of spades.
      {
        ace: { x: colX(0), y: fanY(13), role: 'bg' },
        aceLabel: { x: colX(0), y: fanY(13) - 3 },
        coverLabel: show,
        cover: { role: 'bg' },
      },
      // The run leaves the table on its own.
      {
        ...toSlot,
        ace: slot,
        aceLabel: { ...slot, y: slot.y - 3, text: 'K♠' },
        two: hide,
      },
      // The card it covered turns face up.
      { under: { role: 'bg' }, underLabel: show },
    ],
  }
}
