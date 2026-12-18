import { describe, expect, it } from 'vitest'
import { withHands, type PlayerCount, type Seat } from './game'
import { liarsDice, type OnlineState } from './net'

const rng0 = () => 0

/** A table with fixed cups, `first` to open and nobody's last die special. */
function table(
  hands: number[][],
  first: Seat = 0,
  wins: number[] = hands.map(() => 0),
): OnlineState {
  const game = withHands(hands.length as PlayerCount, first, hands, null)
  return {
    game,
    opening: { first, rounds: [[{ seat: first, roll: 6 }]] },
    last: null,
    wins,
  }
}

function act(state: OnlineState, player: number, action: unknown) {
  const next = liarsDice.apply(state, player, action, rng0)
  if (!next) throw new Error(`${player} can't ${JSON.stringify(action)}`)
  return next
}

const bid = (quantity: number, face: number) => ({
  type: 'bid',
  quantity,
  face,
})

describe('online Liar’s Dice', () => {
  it('seats two to four, and rolls five dice each with an opening roll', () => {
    expect(liarsDice.seats).toEqual({ min: 2, max: 4 })
    let calls = 0
    const rng = () => [0.9, 0.1, 0.5][calls++ % 3]
    const state = liarsDice.init(3, rng, {})
    expect(state.game.players).toBe(3)
    expect(state.game.counts.slice(0, 3)).toEqual([5, 5, 5])
    expect(state.game.person).toBeNull()
    expect(state.game.turn).toBe(state.opening.first)
    expect(liarsDice.toAct(state)).toEqual([state.opening.first])
  })

  it('takes bids in turn, and refuses bids out of turn or too low', () => {
    let state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    expect(liarsDice.apply(state, 1, bid(1, 2), rng0)).toBeNull()
    state = act(state, 0, bid(2, 3))
    expect(liarsDice.toAct(state)).toEqual([1])
    expect(liarsDice.apply(state, 1, bid(2, 2), rng0)).toBeNull()
    expect(liarsDice.apply(state, 1, bid(11, 2), rng0)).toBeNull()
    state = act(state, 1, bid(3, 2))
    expect(state.game.bid).toEqual({ quantity: 3, face: 2, by: 1 })
    expect(liarsDice.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    for (const action of [
      null,
      'bid',
      { type: 'bid' },
      { type: 'bid', quantity: 1.5, face: 2 },
      { type: 'bid', quantity: 1, face: 7 },
      { type: 'bid', quantity: '1', face: 2 },
      // The opening bid of a round can't be on ones.
      bid(1, 1),
      // Nothing to call yet.
      { type: 'liar' },
      { type: 'again' },
      { type: 'roll' },
    ]) {
      expect(
        liarsDice.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('reveals a challenge and starts the next round at once', () => {
    let state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    // Six twos are out there with player 0's one; seven is a bluff.
    state = act(state, 0, bid(7, 2))
    state = act(state, 1, { type: 'liar' })
    expect(state.last?.reveal.stands).toBe(false)
    expect(state.last?.reveal.loser).toBe(0)
    expect(state.last?.dice[1]).toEqual([2, 2, 2, 2, 2])
    expect(state.game.phase).toBe('bidding')
    expect(state.game.bid).toBeNull()
    expect(state.game.counts.slice(0, 2)).toEqual([4, 5])
    // The player who lost a die opens the next round, with fresh cups.
    expect(state.game.turn).toBe(0)
    expect(state.game.dice[0]).toEqual([1, 1, 1, 1])
    expect(liarsDice.toAct(state)).toEqual([0])
  })

  it('plays on until one player is left, then anyone may play again', () => {
    let state = table([[3, 3, 3, 3, 3], [2, 4], [5]], 2)
    // Player 2 bids six fives and is called: the count is one, so it fails.
    state = act(state, 2, bid(6, 5))
    state = act(state, 0, { type: 'liar' })
    expect(state.last?.reveal.out).toBe(true)
    expect(state.game.phase).toBe('bidding')
    // Out of the game: the turn skips player 2 from now on.
    expect(state.game.counts.slice(0, 3)).toEqual([5, 2, 0])
    expect(state.game.turn).toBe(0)

    // Everyone rolled ones (rng0): player 0's bid of 7 threes stands on 7.
    state = act(state, 0, bid(7, 3))
    state = act(state, 1, { type: 'liar' })
    expect(state.last?.reveal.stands).toBe(true)
    expect(state.game.counts.slice(0, 3)).toEqual([5, 1, 0])
    // Player 1 opens, player 0 raises, and player 1 calls a bid that stands.
    state = act(state, 1, bid(1, 2))
    state = act(state, 0, bid(2, 2))
    state = act(state, 1, { type: 'liar' })
    expect(state.game.phase).toBe('over')
    expect(state.game.winner).toBe(0)
    expect(state.wins).toEqual([1, 0, 0])
    expect(liarsDice.toAct(state)).toEqual([0, 1, 2])
    expect(liarsDice.apply(state, 0, bid(1, 2), rng0)).toBeNull()

    state = act(state, 2, { type: 'again' })
    expect(state.game.phase).toBe('bidding')
    expect(state.game.counts.slice(0, 3)).toEqual([5, 5, 5])
    expect(state.last).toBeNull()
    expect(state.wins).toEqual([1, 0, 0])
  })

  it('shows each player only their own cup, and a watcher none', () => {
    const state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
      [6, 6],
    ])
    expect(liarsDice.view(state, 0).dice).toEqual([[2, 3, 4, 5, 6], null, null])
    expect(liarsDice.view(state, 2).dice).toEqual([null, null, [6, 6]])
    expect(liarsDice.view(state, null).dice).toEqual([null, null, null])
    expect(liarsDice.view(state, null).counts).toEqual([5, 5, 2])
    // The whole view is plain data.
    const view = liarsDice.view(state, 1)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    expect(JSON.stringify(liarsDice.view(state, null))).not.toContain(
      '[2,2,2,2,2]',
    )
  })

  it('shows every cup once a reveal has been made public', () => {
    let state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    state = act(state, 0, bid(7, 2))
    state = act(state, 1, { type: 'liar' })
    // The revealed cups are in everyone's view; the new ones are not.
    const watcher = liarsDice.view(state, null)
    expect(watcher.last?.dice).toEqual([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    expect(watcher.dice).toEqual([null, null])

    const ending = act(act(table([[4], [2, 2]], 0), 0, bid(3, 4)), 1, {
      type: 'liar',
    })
    expect(ending.game.phase).toBe('over')
    expect(liarsDice.view(ending, null).dice).toEqual([[4], [2, 2]])
  })

  it('has a computer that bids or calls in turn, and leaves rematches to people', () => {
    const brain = liarsDice.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const state = table([
      [2, 3, 4, 5, 6],
      [2, 2, 2, 2, 2],
    ])
    expect(brain.choose(state, 1, 'hard', rng0)).toBeNull()
    for (const level of brain.difficulties) {
      const move = brain.choose(state, 0, level.id, rng0)
      expect(liarsDice.apply(state, 0, move, rng0), level.id).not.toBeNull()
    }
    // Facing an impossible bid, it calls.
    const high = act(state, 0, bid(10, 6))
    expect(brain.choose(high, 1, 'hard', rng0)).toEqual({ type: 'liar' })

    const over = act(act(table([[4], [2, 2]]), 0, bid(3, 4)), 1, {
      type: 'liar',
    })
    expect(brain.choose(over, 0, 'hard', rng0)).toBeNull()
  })
})
