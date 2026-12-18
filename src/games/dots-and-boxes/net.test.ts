import { describe, expect, it } from 'vitest'
import { emptyGame, horizontal, vertical } from './game'
import { dotsAndBoxes, isOver, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function marked(
  tossWinner = 0,
  mark: 'X' | 'O' = 'X',
  size = '3',
): OnlineState {
  const state = dotsAndBoxes.init(2, tossWinner === 0 ? rng0 : rng1, { size })
  return dotsAndBoxes.apply(state, tossWinner, { type: 'mark', mark }, rng0)!
}

function play(state: OnlineState, ...moves: [number, number][]): OnlineState {
  for (const [player, line] of moves) {
    const next = dotsAndBoxes.apply(state, player, { type: 'draw', line }, rng0)
    if (!next) throw new Error(`player ${player} can't draw ${line}`)
    state = next
  }
  return state
}

/** Plays the game out with the computer choosing for whoever's turn it is. */
function playOut(state: OnlineState): OnlineState {
  let guard = 0
  while (!isOver(state)) {
    const [player] = dotsAndBoxes.toAct(state)
    const action = dotsAndBoxes.computer!.choose(state, player, 'easy', rng0)
    state = dotsAndBoxes.apply(state, player, action, rng0)!
    if (++guard > 100) throw new Error('never ended')
  }
  return state
}

describe('online Dots and Boxes', () => {
  it('offers the local board sizes, defaulting to 4×4', () => {
    const option = dotsAndBoxes.options![0]
    expect(option.id).toBe('size')
    expect(option.choices.map((c) => c.id)).toEqual(['4', '3', '5'])
    expect(dotsAndBoxes.init(2, rng0, {}).game.size).toBe(4)
    expect(dotsAndBoxes.init(2, rng0, { size: '5' }).game.size).toBe(5)
    expect(dotsAndBoxes.init(2, rng0, { size: '9' }).game.size).toBe(4)
  })

  it('lets only the toss winner pick a mark, and that mark draws first', () => {
    const state = dotsAndBoxes.init(2, rng1, { size: '3' })
    expect(dotsAndBoxes.toAct(state)).toEqual([1])
    expect(
      dotsAndBoxes.apply(state, 0, { type: 'mark', mark: 'X' }, rng0),
    ).toBeNull()
    expect(
      dotsAndBoxes.apply(state, 1, { type: 'draw', line: 0 }, rng0),
    ).toBeNull()
    const next = dotsAndBoxes.apply(
      state,
      1,
      { type: 'mark', mark: 'O' },
      rng0,
    )!
    expect(next.marks).toEqual(['X', 'O'])
    expect(next.game).toEqual(emptyGame(3, 'O'))
    expect(dotsAndBoxes.toAct(next)).toEqual([1])
    expect(
      dotsAndBoxes.apply(next, 1, { type: 'mark', mark: 'X' }, rng0),
    ).toBeNull()
  })

  it('takes turns, and refuses moves out of turn or onto drawn lines', () => {
    let state = play(marked(), [0, 0])
    expect(dotsAndBoxes.toAct(state)).toEqual([1])
    expect(
      dotsAndBoxes.apply(state, 0, { type: 'draw', line: 1 }, rng0),
    ).toBeNull()
    expect(
      dotsAndBoxes.apply(state, 1, { type: 'draw', line: 0 }, rng0),
    ).toBeNull()
    state = play(state, [1, 1])
    expect(dotsAndBoxes.toAct(state)).toEqual([0])
  })

  it('keeps the turn with whoever completes a box', () => {
    const box = [
      horizontal(3, 0, 0),
      horizontal(3, 1, 0),
      vertical(3, 0, 0),
      vertical(3, 0, 1),
    ]
    const state = play(
      marked(),
      [0, box[0]],
      [1, box[1]],
      [0, box[2]],
      [1, box[3]],
    )
    expect(state.game.owners[0]).toBe('O')
    expect(dotsAndBoxes.toAct(state)).toEqual([1])
  })

  it('rejects malformed actions', () => {
    const state = marked()
    for (const action of [
      null,
      'draw',
      { type: 'draw' },
      { type: 'draw', line: -1 },
      { type: 'draw', line: 24 },
      { type: 'draw', line: 1.5 },
      { type: 'draw', line: '1' },
      { type: 'mark', mark: 'Z' },
      { type: 'again' },
      { type: 'nonsense' },
    ]) {
      expect(
        dotsAndBoxes.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('ends with a result, counts it, and starts the next round on request', () => {
    const state = playOut(marked())
    expect(state.wins[0] + state.wins[1] + state.draws).toBe(1)
    expect(dotsAndBoxes.toAct(state)).toEqual([0, 1])
    expect(
      dotsAndBoxes.apply(state, 0, { type: 'draw', line: 0 }, rng0),
    ).toBeNull()
    const again = dotsAndBoxes.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(emptyGame(3, 'X'))
    expect(again.wins).toEqual(state.wins)
  })

  it('has a computer that picks a mark, draws legal lines and waits after the game', () => {
    const fresh = dotsAndBoxes.init(2, rng1, { size: '3' })
    const pick = dotsAndBoxes.computer!.choose(fresh, 1, 'hard', rng0)
    expect(dotsAndBoxes.apply(fresh, 1, pick, rng0)).not.toBeNull()

    const state = marked()
    for (const level of dotsAndBoxes.computer!.difficulties) {
      const action = dotsAndBoxes.computer!.choose(state, 0, level.id, rng0)
      expect(dotsAndBoxes.apply(state, 0, action, rng0)).not.toBeNull()
    }
    expect(
      dotsAndBoxes.computer!.choose(playOut(state), 0, 'hard', rng0),
    ).toBeNull()
  })

  it('shows a watcher the whole board, as plain data', () => {
    const state = play(marked(), [0, 0])
    const watcher = dotsAndBoxes.view(state, null)
    expect(watcher).toEqual(state)
    expect(JSON.parse(JSON.stringify(watcher))).toEqual(watcher)
  })
})
