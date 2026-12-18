import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { cards, sortHand, type Card } from './cards'
import { BASE_DEAL, LEAD_DEAL } from './fixtures'
import { startHand, type Game } from './game'
import { hearts, passesTo, type OnlineState } from './net'

function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

const rng0: Rng = () => 0

function at(game: Game): OnlineState {
  return { game, picks: [null, null, null, null] }
}

/** Hand 4 of the cycle has no passing, so play starts at once. */
function playing(deal = LEAD_DEAL): OnlineState {
  return at(startHand({ hands: deal, handNumber: 4 }))
}

function act(state: OnlineState, player: number, action: unknown) {
  const next = hearts.apply(state, player, action, rng0)
  if (!next) throw new Error(`${player} can't ${JSON.stringify(action)}`)
  return next
}

/** Every card string that appears anywhere in a view. */
function cardsIn(value: unknown): Set<string> {
  const text = JSON.stringify(value)
  return new Set(
    text.match(/"(10|[2-9JQKA])[CDSH]"/g)?.map((m) => m.slice(1, -1)),
  )
}

describe('online Hearts', () => {
  it('seats exactly four and starts with passing to the target picked', () => {
    expect(hearts.seats).toEqual({ min: 4, max: 4 })
    const state = hearts.init(4, seeded(1), { target: '50' })
    expect(state.game.target).toBe(50)
    expect(state.game.phase).toBe('passing')
    expect(hearts.toAct(state)).toEqual([0, 1, 2, 3])
    expect(hearts.init(4, seeded(1), { target: '100' }).game.target).toBe(100)
  })

  it('keeps passes hidden until all four have chosen, then swaps them', () => {
    let state = at(startHand({ hands: BASE_DEAL }))
    state = act(state, 0, { type: 'pass', cards: cards('AH JH 8H') })
    expect(hearts.toAct(state)).toEqual([1, 2, 3])
    expect(state.game.hands[0]).toContain('AH')
    // A second choice from the same seat is refused.
    expect(
      hearts.apply(state, 0, { type: 'pass', cards: cards('4C 9C AC') }, rng0),
    ).toBeNull()
    // Nobody else learns what seat 0 chose.
    for (const viewer of [1, 2, 3, null]) {
      const view = hearts.view(state, viewer)
      expect(view.chosen).toEqual([true, false, false, false])
      expect(view.passing).toBeNull()
    }
    expect(hearts.view(state, 0).passing).toEqual(cards('AH JH 8H'))

    state = act(state, 1, { type: 'pass', cards: cards('KS 10H 6H') })
    state = act(state, 2, { type: 'pass', cards: cards('QS QH 7H') })
    state = act(state, 3, { type: 'pass', cards: cards('AS KH 9H') })
    expect(state.game.phase).toBe('playing')
    // Hand 1 passes left: seat 0 gives to West and gets East's three.
    expect(state.game.hands[1]).toEqual(
      expect.arrayContaining(cards('AH JH 8H')),
    )
    expect(hearts.view(state, 0).received).toEqual({
      from: 3,
      cards: sortHand(cards('AS KH 9H')),
    })
    expect(passesTo(hearts.view(state, 0), 0)).toBe(1)
    expect(hearts.view(state, null).received).toBeNull()
    expect(hearts.view(state, null).passing).toBeNull()
  })

  it('refuses a pass of cards not held, repeated or the wrong number', () => {
    const state = at(startHand({ hands: BASE_DEAL }))
    for (const bad of [
      cards('2C 5C 10C'), // West's cards, not seat 0's
      ['AH', 'AH', 'JH'],
      cards('AH JH'),
      ['AH', 'JH', 'ZZ'],
      'AH JH 8H',
    ]) {
      expect(
        hearts.apply(state, 0, { type: 'pass', cards: bad }, rng0),
        JSON.stringify(bad),
      ).toBeNull()
    }
  })

  it('plays in turn, refuses illegal cards and cards out of turn', () => {
    let state = playing()
    // You hold the 2♣ and must lead it.
    expect(hearts.toAct(state)).toEqual([0])
    expect(hearts.view(state, 0).legal).toEqual(['2C'])
    expect(
      hearts.apply(state, 0, { type: 'play', card: '9C' }, rng0),
    ).toBeNull()
    expect(
      hearts.apply(state, 1, { type: 'play', card: '4C' }, rng0),
    ).toBeNull()
    state = act(state, 0, { type: 'play', card: '2C' })
    expect(hearts.toAct(state)).toEqual([1])
    // West must follow clubs.
    expect(
      hearts.apply(state, 1, { type: 'play', card: '2D' }, rng0),
    ).toBeNull()
    // A card West doesn't hold.
    expect(
      hearts.apply(state, 1, { type: 'play', card: '3C' }, rng0),
    ).toBeNull()
  })

  it('rejects malformed actions', () => {
    const state = playing()
    for (const action of [
      null,
      'play',
      42,
      { type: 'play' },
      { type: 'play', card: 2 },
      { type: 'play', card: '1C' },
      { type: 'pass' },
      { type: 'next' },
      { type: 'again' },
      { type: 'nonsense' },
    ]) {
      expect(
        hearts.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
    expect(
      hearts.apply(state, 7, { type: 'play', card: '2C' }, rng0),
    ).toBeNull()
  })

  it('collects a finished trick at once and shows it until the next lead', () => {
    let state = playing()
    state = act(state, 0, { type: 'play', card: '2C' })
    state = act(state, 1, { type: 'play', card: '4C' })
    state = act(state, 2, { type: 'play', card: 'KC' })
    state = act(state, 3, { type: 'play', card: 'QC' })
    expect(state.game.phase).toBe('playing')
    expect(state.game.trickNumber).toBe(1)
    expect(hearts.toAct(state)).toEqual([2])
    const view = hearts.view(state, 1)
    expect(view.trick).toEqual([])
    expect(view.shown?.winner).toBe(2)
    expect(view.shown?.plays).toHaveLength(4)

    state = act(state, 2, { type: 'play', card: '3C' })
    expect(hearts.view(state, 1).shown).toBeNull()
  })

  it('plays a whole game with computers, offering Next hand and Play Again', () => {
    const rng = seeded(7)
    let state = hearts.init(4, rng, { target: '50' })
    const brain = hearts.computer!
    let hands = 1
    for (let guard = 0; guard < 5000; guard++) {
      const phase = state.game.phase
      if (phase === 'game-over') break
      if (phase === 'hand-over') {
        // The computers leave dealing on to the people.
        expect(brain.choose(state, 1, 'hard', rng)).toBeNull()
        expect(hearts.toAct(state)).toEqual([0, 1, 2, 3])
        state = hearts.apply(state, 3, { type: 'next' }, rng)!
        hands += 1
        continue
      }
      const due = hearts.toAct(state)[0]
      const move = brain.choose(state, due, 'medium', rng)
      const next = hearts.apply(state, due, move, rng)
      expect(next, JSON.stringify(move)).not.toBeNull()
      state = next!
    }
    expect(state.game.phase).toBe('game-over')
    expect(hands).toBeGreaterThan(1)
    expect(hearts.view(state, null).winners.length).toBeGreaterThan(0)
    expect(brain.choose(state, 0, 'hard', rng)).toBeNull()
    expect(hearts.apply(state, 0, { type: 'next' }, rng)).toBeNull()

    const again = hearts.apply(state, 2, { type: 'again' }, rng)!
    expect(again.game.totals).toEqual([0, 0, 0, 0])
    expect(again.game.target).toBe(50)
    expect(again.game.handNumber).toBe(1)
  })

  it('has every computer seat choose a legal pass, so passing never stalls', () => {
    const rng = seeded(3)
    let state = hearts.init(4, rng, {})
    for (const seat of [1, 2, 3, 0]) {
      for (const level of ['very-easy', 'easy', 'medium', 'hard'] as const) {
        const move = hearts.computer!.choose(state, seat, level, rng)
        expect(hearts.apply(state, seat, move, rng)).not.toBeNull()
      }
      const move = hearts.computer!.choose(state, seat, 'hard', rng)
      state = hearts.apply(state, seat, move, rng)!
    }
    expect(state.game.phase).toBe('playing')
  })

  it('never shows anyone another seat’s hand, and a watcher no hand at all', () => {
    const state = hearts.init(4, seeded(11), {})
    const hands = state.game.hands
    for (const viewer of [0, 1, 2, 3]) {
      const view = hearts.view(state, viewer)
      expect(view.hand).toEqual(hands[viewer])
      const seen = cardsIn(view)
      for (const other of [0, 1, 2, 3].filter((s) => s !== viewer)) {
        for (const card of hands[other]) expect(seen.has(card)).toBe(false)
      }
      expect(view.counts).toEqual([13, 13, 13, 13])
    }
    const watcher = hearts.view(state, null)
    expect(watcher.hand).toBeNull()
    expect(cardsIn(watcher).size).toBe(0)
    expect(JSON.parse(JSON.stringify(watcher))).toEqual(watcher)
  })

  it('keeps each pass between giver and receiver', () => {
    let state = at(startHand({ hands: BASE_DEAL }))
    const picks: Record<number, Card[]> = {
      0: cards('AH JH 8H'),
      1: cards('KS 10H 6H'),
      2: cards('QS QH 7H'),
      3: cards('AS KH 9H'),
    }
    for (const seat of [0, 1, 2, 3]) {
      state = act(state, seat, { type: 'pass', cards: picks[seat] })
    }
    // North (2) passed to East (3), and only those two see North's three.
    const north = picks[2]
    for (const viewer of [0, 1]) {
      const seen = cardsIn(hearts.view(state, viewer))
      for (const card of north) expect(seen.has(card)).toBe(false)
    }
    expect(hearts.view(state, 2).passing).toEqual(sortHand(north))
  })
})
