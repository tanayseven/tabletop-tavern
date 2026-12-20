import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cardFromCode } from './cards'
import { CHAIN, chainGame, gameFor } from './fixtures'
import { isFaceUp, TABLEAU_SIZE, type Game } from './game'
import { HIDDEN, tripeaks } from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof tripeaks.init>

const rng = seededRng(1)

function start(players: number, mode: 'race' | 'coop', connect = 'yes') {
  return tripeaks.init(players, seededRng(99), { mode, connect })
}

/** Puts a prepared game on every board, for positions a deal won't give. */
function withGame(state: State, game: Game): State {
  const internal = state as unknown as { boards: Game[] }
  return { ...state, boards: internal.boards.map(() => game) } as State
}

const board = (state: State, player: number | null) =>
  (tripeaks.view(state, player) as SoloView<Game>).board

const internalBoard = (state: State, i: number) =>
  (state as unknown as { boards: Game[] }).boards[i]

describe('TriPeaks online', () => {
  it('offers the mode and then whether King and Ace connect', () => {
    expect(tripeaks.options?.map((o) => o.id)).toEqual(['mode', 'connect'])
    expect(internalBoard(start(1, 'race', 'no'), 0).connect).toBe(false)
    expect(internalBoard(start(1, 'race'), 0).connect).toBe(true)
  })

  it('deals every racer the same cards', () => {
    const state = start(3, 'race')
    const first = internalBoard(state, 0)
    expect(internalBoard(state, 1)).toEqual(first)
    expect(internalBoard(state, 2)).toEqual(first)
    expect(board(state, 1)).toEqual(board(state, 0))
  })

  it('refuses malformed and illegal actions', () => {
    const state = withGame(
      start(1, 'race'),
      gameFor({ tableau: { 18: '5S', 19: '9C' }, pile: '4H' }),
    )
    for (const action of [
      null,
      'turn',
      { type: 'undo' },
      { type: 'play' },
      { type: 'play', place: -1 },
      { type: 'play', place: TABLEAU_SIZE },
      { type: 'play', place: 1.5 },
      { type: 'play', place: '18' },
      // Covered, and doesn't fit.
      { type: 'play', place: 0 },
      { type: 'play', place: 19 },
    ]) {
      expect(tripeaks.apply(state, 0, action, rng)).toBeNull()
    }
    expect(tripeaks.apply(state, 0, { type: 'play', place: 18 }, rng)).not.toBe(
      null,
    )
  })

  it('refuses a turn from an empty stock', () => {
    const game = { ...chainGame(), stock: [] }
    const state = withGame(start(1, 'race'), game)
    expect(tripeaks.apply(state, 0, { type: 'turn' }, rng)).toBeNull()
  })

  it('measures progress by tableau cards cleared, and wins at the last', () => {
    let state = withGame(start(2, 'race'), chainGame())
    const standing = () =>
      (tripeaks.view(state, 0) as SoloView<Game>).standings[0]
    expect(standing().progress).toBe(0)
    CHAIN.forEach((place, i) => {
      state = tripeaks.apply(state, 0, { type: 'play', place }, rng)!
      expect(standing().progress).toBeCloseTo((i + 1) / TABLEAU_SIZE)
    })
    expect(standing()).toMatchObject({ result: 'won', place: 1 })
    expect(tripeaks.toAct(state)).toEqual([1])
    expect(tripeaks.apply(state, 0, { type: 'turn' }, rng)).toBeNull()
  })

  it('ends a board as lost when the local rules do', () => {
    // One card left, a 9, and the stock's last card turns up a 4.
    const base = chainGame()
    const game: Game = {
      ...base,
      tableau: base.tableau.map((_, place) =>
        place === 18 ? cardFromCode('9S') : null,
      ),
      pile: [cardFromCode('2H')],
      stock: [cardFromCode('4C')],
    }
    let state = withGame(start(1, 'race'), game)
    state = tripeaks.apply(state, 0, { type: 'turn' }, rng)!
    expect(tripeaks.view(state, 0).standings[0].result).toBe('lost')
    expect(tripeaks.toAct(state)).toEqual([])
  })

  it('shares one board in co-op', () => {
    let state = withGame(start(2, 'coop'), chainGame())
    state = tripeaks.apply(state, 1, { type: 'play', place: CHAIN[0] }, rng)!
    state = tripeaks.apply(state, 0, { type: 'play', place: CHAIN[1] }, rng)!
    expect(board(state, 0)).toEqual(board(state, 1))
    expect(board(state, 0).tableau[CHAIN[0]]).toBeNull()
    expect(board(state, 0).tableau[CHAIN[1]]).toBeNull()
    expect(tripeaks.toAct(state)).toEqual([0, 1])
  })

  it('never sends a face-down card, the stock, or the deal number', () => {
    let state = start(2, 'race')
    const real = internalBoard(state, 0)
    for (const viewer of [0, 1, null]) {
      const seen = board(state, viewer)
      expect(seen.deal).toBe(0)
      expect(seen.stock).toHaveLength(real.stock.length)
      expect(seen.stock.every((card) => card.rank === HIDDEN.rank)).toBe(true)
      seen.tableau.forEach((card, place) => {
        if (isFaceUp(real, place)) expect(card).toEqual(real.tableau[place])
        else expect(card).toEqual(HIDDEN)
      })
      expect(JSON.parse(JSON.stringify(seen))).toEqual(seen)
    }
    state = tripeaks.apply(state, 0, { type: 'turn' }, rng)!
    expect(board(state, 0).pile.at(-1)).toEqual(real.stock[0])
  })
})
