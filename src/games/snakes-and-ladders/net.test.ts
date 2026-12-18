import { describe, expect, it } from 'vitest'
import { defaultOptions } from '../../lib/net/protocol'
import { FINISH } from './layouts'
import { snakesAndLadders as net, OPTIONS, type OnlineState } from './net'

/** An rng that yields the die faces given, in order, then repeats the last. */
function dice(...faces: number[]) {
  let k = 0
  return () => {
    const face = faces[Math.min(k++, faces.length - 1)]
    return (face - 1) / 6 + 0.01
  }
}

const rng0 = () => 0

function fresh(players = 2, values = defaultOptions(OPTIONS)): OnlineState {
  return net.init(players, rng0, values)
}

/** The same state with the tokens moved by hand. */
function at(state: OnlineState, positions: number[]): OnlineState {
  return { ...state, game: { ...state.game, positions } }
}

describe('online Snakes and Ladders', () => {
  it('seats two to four, player 0 first, on the plain classic board', () => {
    expect(net.seats).toEqual({ min: 2, max: 4 })
    const state = fresh(3)
    expect(state.game.positions).toEqual([0, 0, 0])
    expect(state.layout).toBe('classic')
    expect(state.rules.chooseDie).toBe(false)
    expect(state.rules.overshoot).toBe('bounce')
    expect(state.wins).toEqual([0, 0, 0])
    expect(net.toAct(state)).toEqual([0])
  })

  it('turns the lobby options into the local game’s rules', () => {
    const state = fresh(2, {
      layout: 'pit',
      dice: 'choose',
      overshoot: 'stay',
      sixAgain: 'yes',
      sendBack: 'yes',
      playOn: 'yes',
    })
    expect(state.layout).toBe('pit')
    expect(state.rules).toMatchObject({
      chooseDie: true,
      overshoot: 'stay',
      sixAgain: true,
      sendBack: true,
      playOn: true,
    })
    // Unknown values fall back to the plain game.
    expect(fresh(2, { layout: 'nonsense' }).layout).toBe('classic')
  })

  it('rolls with the host’s rng and passes the turn in seat order', () => {
    const state = fresh(3)
    expect(net.apply(state, 1, { type: 'roll' }, dice(4))).toBeNull()
    const rolled = net.apply(state, 0, { type: 'roll' }, dice(2))!
    expect(rolled.game.lastRoll).toEqual([2])
    expect(rolled.game.last?.from).toBe(0)
    expect(net.toAct(rolled)).toEqual([1])
    const second = net.apply(rolled, 1, { type: 'roll' }, dice(5))!
    expect(net.toAct(second)).toEqual([2])
  })

  it('rolls two dice under "choose your die" and waits for a choice', () => {
    const state = fresh(2, { ...defaultOptions(OPTIONS), dice: 'choose' })
    const rolled = net.apply(state, 0, { type: 'roll' }, dice(2, 5))!
    expect(rolled.game.pending).toEqual([2, 5])
    expect(net.toAct(rolled)).toEqual([0])
    // Rolling again is refused until a die is chosen, and only by the mover.
    expect(net.apply(rolled, 0, { type: 'roll' }, dice(3))).toBeNull()
    expect(net.apply(rolled, 1, { type: 'choose', die: 1 }, rng0)).toBeNull()
    const moved = net.apply(rolled, 0, { type: 'choose', die: 1 }, rng0)!
    expect(moved.game.last?.moved).toBe(5)
    expect(net.toAct(moved)).toEqual([1])
    // Nothing to choose now.
    expect(net.apply(moved, 1, { type: 'choose', die: 0 }, rng0)).toBeNull()
  })

  it('refuses malformed actions', () => {
    const state = fresh()
    for (const action of [
      null,
      'roll',
      42,
      { type: 'choose' },
      { type: 'choose', die: 2 },
      { type: 'choose', die: '0' },
      { type: 'again' },
      { type: 'teleport' },
    ]) {
      expect(net.apply(state, 0, action, rng0), JSON.stringify(action)).toBe(
        null,
      )
    }
  })

  it('ends the game on reaching 100, tallies the win and plays again', () => {
    const near = at(fresh(), [FINISH - 3, 0])
    const won = net.apply(near, 0, { type: 'roll' }, dice(3))!
    expect(won.game.over).toBe(true)
    expect(won.game.places[0]).toBe(0)
    expect(won.wins).toEqual([1, 0])
    // Either player may start the next game; nobody may roll.
    expect(net.toAct(won)).toEqual([0, 1])
    expect(net.apply(won, 1, { type: 'roll' }, dice(3))).toBeNull()

    const again = net.apply(won, 1, { type: 'again' }, rng0)!
    expect(again.game.positions).toEqual([0, 0])
    expect(again.game.over).toBe(false)
    expect(again.wins).toEqual([1, 0])
  })

  it('deals a new Random board for each game', () => {
    const state = net.init(2, dice(1), {
      ...defaultOptions(OPTIONS),
      layout: 'random',
    })
    const won = net.apply(
      at(state, [FINISH - 3, 0]),
      0,
      { type: 'roll' },
      dice(3),
    )!
    const again = net.apply(won, 0, { type: 'again' }, dice(6))!
    expect(again.layout).toBe('random')
    expect(again.seed).not.toBe(state.seed)
  })

  it('lets the computer roll and choose a die, but not start a new game', () => {
    const state = fresh(2, { ...defaultOptions(OPTIONS), dice: 'choose' })
    expect(net.computer!.choose(state, 0, 'hard', rng0)).toEqual({
      type: 'roll',
    })
    const rolled = net.apply(state, 0, { type: 'roll' }, dice(1, 4))!
    const choice = net.computer!.choose(rolled, 0, 'very-easy', rng0)
    expect(net.apply(rolled, 0, choice, rng0)).not.toBeNull()
    const hard = net.computer!.choose(rolled, 0, 'hard', rng0)
    expect(net.apply(rolled, 0, hard, rng0)).not.toBeNull()

    const won = net.apply(
      at(fresh(), [FINISH - 3, 0]),
      0,
      { type: 'roll' },
      dice(3),
    )!
    expect(net.computer!.choose(won, 1, 'medium', rng0)).toBeNull()
  })

  it('shows everyone, watchers included, the whole board as plain data', () => {
    const state = net.apply(fresh(), 0, { type: 'roll' }, dice(4))!
    expect(net.view(state, null)).toEqual(net.view(state, 0))
    expect(JSON.parse(JSON.stringify(net.view(state, null)))).toEqual(
      net.view(state, null),
    )
  })
})
