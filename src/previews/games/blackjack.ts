import { hide, show } from '../kit'
import type { Scene, Sprite } from '../scene'

/**
 * Blackjack: the dealer shows a 9 over a face-down card; the player's King
 * and 6 make 16, a hit brings a 5 for 21, and the dealer turns over an 8 and
 * stands on 17. Each card is a face (a rect) and its corner (a text), both
 * hidden until dealt.
 */
const W = 120
const H = 64

const CW = 13
const CH = 18
const STEP = 9
const DEALER_Y = 15
const PLAYER_Y = 46
const LEFT = 36

const cardX = (i: number) => LEFT + i * STEP

function face(i: number, y: number, role: Sprite['role'] = 'bg'): Sprite {
  return {
    kind: 'rect',
    x: cardX(i),
    y,
    w: CW,
    h: CH,
    r: 1.5,
    role,
    outlined: true,
    hidden: true,
  }
}

function corner(i: number, y: number, text: string, red: boolean): Sprite {
  return {
    kind: 'text',
    x: cardX(i) - 1,
    y: y - CH / 2 + 4,
    text,
    size: 5,
    role: red ? 'x' : 'text',
    hidden: true,
  }
}

function total(y: number): Sprite {
  return { kind: 'text', x: 92, y, text: '', size: 7, role: 'muted' }
}

export default function blackjack(): Scene {
  return {
    width: W,
    height: H,
    board: [],
    sprites: {
      p0: face(0, PLAYER_Y),
      p0i: corner(0, PLAYER_Y, 'K♠', false),
      d0: face(0, DEALER_Y),
      d0i: corner(0, DEALER_Y, '9♥', true),
      p1: face(1, PLAYER_Y),
      p1i: corner(1, PLAYER_Y, '6♦', true),
      // The hole card: a striped back first, its face once turned over.
      hole: face(1, DEALER_Y, 'x'),
      d1: face(1, DEALER_Y),
      d1i: corner(1, DEALER_Y, '8♣', false),
      p2: face(2, PLAYER_Y),
      p2i: corner(2, PLAYER_Y, '5♣', false),
      dealer: total(DEALER_Y),
      player: total(PLAYER_Y),
    },
    steps: [
      { p0: show, p0i: show, d0: show, d0i: show },
      { p1: show, p1i: show, hole: show, player: { text: '16' } },
      // A hit: the 5 makes 21, and the hand stands by itself.
      { p2: show, p2i: show, player: { text: '21', role: 'win' } },
      { hole: hide, d1: show, d1i: show, dealer: { text: '17' } },
      { player: { text: 'Win +100', role: 'win' } },
    ],
  }
}
