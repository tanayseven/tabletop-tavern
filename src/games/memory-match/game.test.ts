import { describe, expect, it } from 'vitest'
import {
  canTurn,
  cardLabel,
  deal,
  faceDown,
  FACES,
  isOver,
  newGame,
  outcome,
  replay,
  resolve,
  scoreText,
  statusText,
  turnCard,
} from './game'
import { PRACTICE } from './testing'
import { seededRng } from '../shared/random'

// Card turns from the doc's test cases, on the practice layout.
const ALL_PAIRS = [0, 9, 1, 8, 2, 11, 3, 10, 4, 13, 5, 12, 6, 15, 7, 14]
const P1_LEADS = [0, 9, 1, 8, 2, 11, 3, 10, 4, 13, 5, 6, 5, 12, 6, 15, 7]
const LEVEL = [0, 9, 1, 8, 2, 11, 3, 10, 4, 5, 4, 13, 5, 12, 6, 15, 7]
const SOLO_LAST = [0, 1, 0, 9, 1, 8, 2, 11, 3, 10, 4, 13, 5, 12, 6, 15, 7]

const solo = () => newGame(PRACTICE, 1)
const pvp = (starter: 0 | 1 = 0) => newGame(PRACTICE, 2, starter)

describe('dealing', () => {
  it.each([
    [4, 16, 8],
    [6, 36, 18],
  ] as const)('a %ix%i deal has every card face down', (size, cards, pairs) => {
    const game = newGame(deal(size, seededRng(1)), 1)
    expect(game.layout).toHaveLength(cards)
    expect(faceDown(game)).toHaveLength(cards)
    expect(game.up).toEqual([])
    expect(scoreText(game, 'solo')).toBe(`Pairs: 0 of ${pairs} · Turns: 0`)
  })

  it('puts every symbol on exactly two cards', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (const size of [4, 6] as const) {
        const layout = deal(size, seededRng(seed))
        const counts = new Map<number, number>()
        for (const face of layout) counts.set(face, (counts.get(face) ?? 0) + 1)
        expect(counts.size).toBe((size * size) / 2)
        expect([...counts.values()].every((n) => n === 2)).toBe(true)
      }
    }
  })

  it('shuffles each deal independently', () => {
    const layouts = new Set(
      Array.from({ length: 20 }, (_, seed) => deal(6, seededRng(seed)).join()),
    )
    expect(layouts.size).toBe(20)
  })

  it('puts every card everywhere about equally often', () => {
    // Fisher-Yates, not a sort by random key: symbol 0 should land in each of
    // the 16 slots roughly 1 in 8 times (it has two cards).
    const hits = Array<number>(16).fill(0)
    const rng = seededRng(42)
    const runs = 8000
    for (let n = 0; n < runs; n++) {
      deal(4, rng).forEach((face, i) => {
        if (face === 0) hits[i] += 1
      })
    }
    for (const h of hits) expect(h / runs).toBeCloseTo(1 / 8, 1)
  })

  it('has a distinctly named symbol for every pair on the Large board', () => {
    expect(FACES).toHaveLength(18)
    expect(new Set(FACES.map((f) => f.name)).size).toBe(18)
    expect(new Set(FACES.map((f) => f.glyph)).size).toBe(18)
  })

  it('rejects a layout that is not a square board', () => {
    expect(() => newGame([0, 0, 1, 1], 1)).toThrow()
  })
})

describe('turning cards', () => {
  it('turns a face-down card up and asks for a second', () => {
    const game = turnCard(solo(), 0)
    expect(game.up).toEqual([0])
    expect(cardLabel(game, 0, 'solo')).toBe('Row 1, card 1, Star, face up')
    expect(statusText(game, 'solo')).toBe('Your turn: pick a second card.')
  })

  it('ignores the card already face up this turn', () => {
    const game = turnCard(solo(), 0)
    expect(turnCard(game, 0)).toBe(game)
    expect(game.turns).toBe(0)
  })

  it('ignores a claimed card', () => {
    const game = replay(solo(), [0, 9])
    expect(canTurn(game, 0)).toBe(false)
    expect(turnCard(game, 9)).toBe(game)
    expect(game.scores[0]).toBe(1)
    expect(cardLabel(game, 9, 'solo')).toBe('Row 3, card 2, Star, found')
  })

  it('turns no card during the mismatch pause', () => {
    const game = replay(pvp(), [0, 1])
    expect(game.pending).toBe(true)
    expect(turnCard(game, 2)).toBe(game)
  })

  it('ignores indices off the board', () => {
    const game = solo()
    expect(turnCard(game, -1)).toBe(game)
    expect(turnCard(game, 16)).toBe(game)
    expect(turnCard(game, 1.5)).toBe(game)
  })

  it('labels a face-down card without giving its symbol away', () => {
    expect(cardLabel(solo(), 5, 'solo')).toBe('Row 2, card 2, face down')
  })
})

describe('matches and mismatches', () => {
  it('claims a match for the player, scores it, and keeps the turn', () => {
    const game = replay(pvp(), [0, 9])
    expect(game.owner[0]).toBe(0)
    expect(game.owner[9]).toBe(0)
    expect(game.up).toEqual([])
    expect(game.turn).toBe(0)
    expect(scoreText(game, 'pvp')).toBe('Player 1: 1 pair · Player 2: 0 pairs')
    expect(statusText(game, 'pvp')).toBe(
      'Player 1 found a pair of Stars and goes again.',
    )
    expect(cardLabel(game, 0, 'pvp')).toBe(
      'Row 1, card 1, Star, claimed by Player 1',
    )
  })

  it('holds a mismatch face up, then turns it back and passes the turn', () => {
    const shown = replay(pvp(), [0, 1])
    expect(shown.up).toEqual([0, 1])
    expect(shown.turn).toBe(0)
    expect(statusText(shown, 'pvp')).toBe(
      "Star and Moon don't match. Next: Player 2.",
    )

    const back = resolve(shown)
    expect(back.up).toEqual([])
    expect(back.pending).toBe(false)
    expect(back.turn).toBe(1)
    expect(faceDown(back)).toHaveLength(16)
    expect(statusText(back, 'pvp')).toBe("Player 2's turn: pick a card.")
  })

  it('leaves a game with nothing pending alone on resolve', () => {
    const game = solo()
    expect(resolve(game)).toBe(game)
  })

  it('lets a card seen on an earlier turn be chosen again', () => {
    const game = replay(pvp(), [0, 1, 2, 3, 0, 9])
    expect(game.owner[0]).toBe(0)
    expect(game.scores).toEqual([1, 0])
  })

  it('counts every two cards as one Solo turn, match or not', () => {
    const missed = replay(solo(), [0, 1])
    expect(missed.turns).toBe(1)
    expect(statusText(missed, 'solo')).toBe(
      "Star and Moon don't match. Turning them back.",
    )
    expect(resolve(missed).turn).toBe(0)

    const found = replay(solo(), [0, 1, 0, 9])
    expect(scoreText(found, 'solo')).toBe('Pairs: 1 of 8 · Turns: 2')
    expect(statusText(found, 'solo')).toBe(
      'You found a pair of Stars. Pick another card.',
    )
  })

  it('names the computer as next after a mismatch', () => {
    const game = replay(pvp(), [0, 4])
    expect(statusText(game, 'pvc')).toBe(
      "Star and Spade don't match. Next: The computer.",
    )
  })

  it('lets a player keep scoring without limit', () => {
    const game = replay(pvp(1), ALL_PAIRS)
    expect(game.scores).toEqual([0, 8])
    expect(game.turn).toBe(1)
  })
})

describe('scoring and the end of the game', () => {
  it('ends the moment the last pair is claimed; more pairs wins', () => {
    const before = replay(pvp(), P1_LEADS)
    expect(isOver(before)).toBe(false)
    expect(before.scores).toEqual([5, 2])
    expect(before.turn).toBe(1)

    const game = turnCard(before, 14)
    expect(isOver(game)).toBe(true)
    expect(game.scores).toEqual([5, 3])
    expect(outcome(game)).toEqual({ kind: 'won', winner: 0, scores: [5, 3] })
    expect(statusText(game, 'pvp')).toBe('Player 1 wins, 5 pairs to 3.')
    expect(statusText(game, 'pvc')).toBe('You win, 5 pairs to 3.')
  })

  it('reports equal pairs as a draw', () => {
    const game = turnCard(replay(pvp(), LEVEL), 14)
    expect(outcome(game)).toEqual({ kind: 'draw', scores: [4, 4] })
    expect(statusText(game, 'pvp')).toBe("It's a draw, 4 pairs each.")
  })

  it('ends a Solo game by reporting the turns taken', () => {
    const game = turnCard(replay(solo(), SOLO_LAST), 14)
    expect(outcome(game)).toEqual({ kind: 'solo', turns: 9 })
    expect(statusText(game, 'solo')).toBe('All 8 pairs found in 9 turns.')
  })

  it('turns no card once the game is over', () => {
    const game = turnCard(replay(pvp(), P1_LEADS), 14)
    for (let i = 0; i < 16; i++) expect(turnCard(game, i)).toBe(game)
  })

  it('names the computer as the winner', () => {
    const game = replay(pvp(1), ALL_PAIRS)
    expect(statusText(game, 'pvc')).toBe('The computer wins, 8 pairs to 0.')
  })
})

describe('the status line', () => {
  it('names whose turn it is and which card they are picking', () => {
    let game = pvp()
    expect(statusText(game, 'pvp')).toBe("Player 1's turn: pick a card.")
    game = turnCard(game, 0)
    expect(statusText(game, 'pvp')).toBe("Player 1's turn: pick a second card.")
    expect(statusText(pvp(1), 'pvc')).toBe("The computer's turn: pick a card.")
  })
})

describe('replay', () => {
  it('refuses a card that cannot be turned', () => {
    expect(() => replay(solo(), [0, 0])).toThrow()
  })
})
