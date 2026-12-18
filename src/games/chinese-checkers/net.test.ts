import { describe, expect, it } from 'vitest'
import { at, oneFromWin, topOneFromWin } from './fixtures'
import { legalMoves, newGame, type Game } from './game'
import { chineseCheckers, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function coloured(tossWinner = 0, colour: 'X' | 'O' = 'X'): OnlineState {
  const state = chineseCheckers.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return chineseCheckers.apply(
    state,
    tossWinner,
    { type: 'colour', colour },
    rng0,
  )!
}

/** A game already under way from `game`, with colours chosen. */
function from(game: Game): OnlineState {
  return { ...coloured(), game }
}

const move = (fromLabel: string, toLabel: string) => ({
  type: 'move',
  from: at(fromLabel),
  to: at(toLabel),
})

describe('online Chinese Checkers', () => {
  it('seats two players, the first at the bottom point', () => {
    expect(chineseCheckers.seats).toEqual({ min: 2, max: 2 })
    const state = coloured(0)
    expect(state.game.turn).toBe('bottom')
    expect(chineseCheckers.toAct(state)).toEqual([0])
  })

  it('lets only the toss winner pick a colour, and they move first', () => {
    const state = chineseCheckers.init(2, rng1, {})
    expect(chineseCheckers.toAct(state)).toEqual([1])
    expect(
      chineseCheckers.apply(state, 0, { type: 'colour', colour: 'X' }, rng0),
    ).toBeNull()
    expect(
      chineseCheckers.apply(state, 1, move('13-1', '12-1'), rng0),
    ).toBeNull()

    const next = chineseCheckers.apply(
      state,
      1,
      { type: 'colour', colour: 'X' },
      rng0,
    )!
    expect(next.colours).toEqual(['O', 'X'])
    expect(next.game).toEqual(newGame('top'))
    expect(chineseCheckers.toAct(next)).toEqual([1])
    expect(
      chineseCheckers.apply(next, 1, { type: 'colour', colour: 'O' }, rng0),
    ).toBeNull()
  })

  it('takes turns and refuses illegal or out-of-turn moves', () => {
    const state = coloured()
    const [first] = legalMoves(state.game)
    const step = { type: 'move', from: first.from, to: first.to }
    expect(chineseCheckers.apply(state, 1, step, rng0)).toBeNull()
    // Too far for a step, with nothing to jump.
    expect(
      chineseCheckers.apply(state, 0, move('14-1', '9-5'), rng0),
    ).toBeNull()
    // The other side's peg.
    expect(chineseCheckers.apply(state, 0, move('4-1', '5-5'), rng0)).toBeNull()

    const next = chineseCheckers.apply(state, 0, step, rng0)!
    expect(next.game.pegs[first.to]).toBe('bottom')
    expect(chineseCheckers.toAct(next)).toEqual([1])
  })

  it('rejects malformed actions', () => {
    const state = coloured()
    for (const action of [
      null,
      'move',
      { type: 'move' },
      { type: 'move', from: -1, to: 0 },
      { type: 'move', from: 0, to: 121 },
      { type: 'move', from: 1.5, to: 2 },
      { type: 'move', from: '110', to: '100' },
      { type: 'colour', colour: 'Ruby' },
      { type: 'again' },
      { type: 'nonsense' },
    ]) {
      expect(
        chineseCheckers.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('ends when a target fills, counts it, and starts the next round on request', () => {
    const won = chineseCheckers.apply(
      from(oneFromWin()),
      0,
      move('5-8', '4-4'),
      rng0,
    )!
    expect(won.game.status).toEqual({
      kind: 'won',
      winner: 'bottom',
      mover: 'bottom',
    })
    expect(won.wins).toEqual([1, 0])
    expect(chineseCheckers.toAct(won)).toEqual([0, 1])
    expect(chineseCheckers.apply(won, 1, move('11-4', '10-4'), rng0)).toBeNull()

    const again = chineseCheckers.apply(won, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame(won.game.startingSide))
    expect(again.wins).toEqual([1, 0])
  })

  it('credits the second seat when the top side wins', () => {
    const won = chineseCheckers.apply(
      from(topOneFromWin()),
      1,
      move('13-9', '14-4'),
      rng0,
    )!
    expect(won.wins).toEqual([0, 1])
  })

  it('has a computer that picks a colour, moves legally and waits after the game', () => {
    const fresh = chineseCheckers.init(2, rng1, {})
    const pick = chineseCheckers.computer!.choose(fresh, 1, 'hard', rng0)
    expect(chineseCheckers.apply(fresh, 1, pick, rng0)).not.toBeNull()

    const state = coloured()
    for (const level of chineseCheckers.computer!.difficulties) {
      const action = chineseCheckers.computer!.choose(state, 0, level.id, rng0)
      expect(chineseCheckers.apply(state, 0, action, rng0)).not.toBeNull()
    }
    // It takes a winning move when it has one, and asks for nothing after.
    const action = chineseCheckers.computer!.choose(
      from(oneFromWin()),
      0,
      'easy',
      rng0,
    )
    const won = chineseCheckers.apply(from(oneFromWin()), 0, action, rng0)!
    expect(won.game.status.kind).toBe('won')
    expect(chineseCheckers.computer!.choose(won, 1, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher the whole board, as plain data', () => {
    const state = coloured()
    const watcher = chineseCheckers.view(state, null)
    expect(watcher).toEqual(state)
    expect(JSON.parse(JSON.stringify(watcher))).toEqual(watcher)
  })
})
