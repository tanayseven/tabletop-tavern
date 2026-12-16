import { describe, expect, it } from 'vitest'
import {
  CAPTURE,
  CHAIN,
  DRAW,
  END_BY_CAPTURE,
  END_IN_STORE,
  END_OWN_ROW,
  LAND_OPP_EMPTY,
  LAP,
  NO_CAPTURE,
  SKIP_STORE,
} from './fixtures'
import {
  legalMoves,
  newGame,
  opposite,
  pitNumber,
  pitsOf,
  play,
  replay,
  rowTotal,
  sideOf,
  status,
  store,
  storeOf,
  TOTAL_SEEDS,
  type Game,
} from './game'

function total(game: Game): number {
  return game.holes.reduce((sum, n) => sum + n, 0)
}

/** Plays `hole` and fails the test if it was refused. */
function sow(game: Game, hole: number): Game {
  const next = play(game, hole)
  expect(next).not.toBe(game)
  return next
}

describe('the board', () => {
  it('starts with four seeds a pit and empty stores', () => {
    const g = newGame()
    expect(g.holes).toEqual([4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0])
    expect(total(g)).toBe(TOTAL_SEEDS)
    expect(TOTAL_SEEDS).toBe(48)
  })

  it('numbers each row 1-6 in the direction seeds travel', () => {
    expect(pitsOf('bottom').map(pitNumber)).toEqual([1, 2, 3, 4, 5, 6])
    expect(pitsOf('top').map(pitNumber)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('puts pit 1 of one row opposite pit 6 of the other', () => {
    expect(opposite(0)).toBe(12)
    expect(pitNumber(opposite(0))).toBe(6)
    expect(pitNumber(opposite(1))).toBe(5)
  })

  it('gives the stores no row', () => {
    expect(sideOf(storeOf('bottom'))).toBeNull()
    expect(sideOf(storeOf('top'))).toBeNull()
  })

  it('lets the toss winner move first', () => {
    const g = newGame('top')
    expect(g.turn).toBe('top')
    expect(legalMoves(g)).toEqual(pitsOf('top'))
  })
})

describe('sowing', () => {
  it('drops one seed in each following pit', () => {
    const g = sow(newGame(), 0)
    expect(g.holes.slice(0, 7)).toEqual([0, 5, 5, 5, 5, 4, 0])
    expect(g.turn).toBe('top')
    expect(g.lastMove).toMatchObject({ hole: 0, sown: 4, last: 4 })
  })

  it("skips the opponent's store", () => {
    const before = replay(SKIP_STORE)
    expect(before.holes[5]).toBe(8)
    expect(store(before, 'bottom')).toBe(4)
    expect(store(before, 'top')).toBe(2)

    const g = sow(before, 5)
    expect(store(g, 'bottom')).toBe(5)
    expect(store(g, 'top')).toBe(2)
    for (const hole of pitsOf('top')) {
      expect(g.holes[hole]).toBe(before.holes[hole] + 1)
    }
    expect(g.holes[0]).toBe(7)
    expect(g.lastMove?.last).toBe(0)
    expect(g.turn).toBe('top')
  })

  it('laps the board with 13 seeds and lands back in the chosen pit', () => {
    const before = replay(LAP)
    expect(before.turn).toBe('bottom')
    expect(before.holes[2]).toBe(13)
    // One seed opposite now, and the lap is about to add a second.
    expect(before.holes[opposite(2)]).toBe(1)

    const g = sow(before, 2)
    expect(g.lastMove?.last).toBe(2)
    // The pit was emptied by this very move, so it counts as empty: the 13th
    // seed and the two opposite are captured.
    expect(g.lastMove?.capture).toEqual({ hole: 2, opposite: 10, count: 3 })
    expect(g.holes[2]).toBe(0)
    expect(g.holes[10]).toBe(0)
    expect(store(g, 'bottom')).toBe(7)
    expect(store(g, 'top')).toBe(store(before, 'top'))
  })

  it('refuses an empty pit', () => {
    const g = replay(CAPTURE)
    expect(g.holes[1]).toBe(0)
    expect(play(g, 1)).toBe(g)
  })

  it("refuses the opponent's pits and either store", () => {
    const g = newGame()
    for (const hole of [...pitsOf('top'), 6, 13]) expect(play(g, hole)).toBe(g)
  })

  it('never adds or removes a seed', () => {
    let g = newGame()
    let seed = 7
    while (!g.over) {
      const moves = legalMoves(g)
      seed = (seed * 1103515245 + 12345) % 2147483648
      g = sow(g, moves[seed % moves.length])
      expect(total(g)).toBe(TOTAL_SEEDS)
    }
  })
})

describe('extra turns', () => {
  it('follow a last seed in your own store', () => {
    const g = sow(newGame(), 2)
    expect(g.holes.slice(3, 7)).toEqual([5, 5, 5, 1])
    expect(g.turn).toBe('bottom')
    expect(g.lastMove).toMatchObject({ landedInStore: true, extraTurn: true })
  })

  it('can follow one another', () => {
    let g = replay(CHAIN)
    expect(store(g, 'bottom')).toBe(1)

    g = sow(g, 1)
    expect(store(g, 'bottom')).toBe(2)
    expect(g.turn).toBe('bottom')

    g = sow(g, 5)
    expect(store(g, 'bottom')).toBe(3)
    expect(g.turn).toBe('bottom')
  })
})

describe('captures', () => {
  it('take your own empty pit and the pit opposite', () => {
    const before = replay(CAPTURE)
    expect(store(before, 'bottom')).toBe(1)
    expect(before.holes[opposite(1)]).toBe(5)

    const g = sow(before, 0)
    expect(g.lastMove?.capture).toEqual({ hole: 1, opposite: 11, count: 6 })
    expect(store(g, 'bottom')).toBe(7)
    expect(g.holes[1]).toBe(0)
    expect(g.holes[11]).toBe(0)
    expect(g.turn).toBe('top')
  })

  it('need seeds in the pit opposite', () => {
    const before = replay(NO_CAPTURE)
    expect(before.holes[5]).toBe(0)
    expect(before.holes[opposite(5)]).toBe(0)

    const g = sow(before, 1)
    expect(g.lastMove?.last).toBe(5)
    expect(g.lastMove?.capture).toBeNull()
    expect(g.holes[5]).toBe(1)
    expect(store(g, 'bottom')).toBe(1)
    expect(g.turn).toBe('top')
  })

  it("never happen in an empty pit on the opponent's side", () => {
    const before = replay(LAND_OPP_EMPTY)
    expect(before.holes[10]).toBe(0)

    const g = sow(before, 5)
    expect(g.lastMove?.last).toBe(10)
    expect(g.lastMove?.capture).toBeNull()
    expect(g.holes[10]).toBe(1)
    expect(store(g, 'bottom')).toBe(store(before, 'bottom') + 1)
    for (const hole of [7, 8, 9]) {
      expect(g.holes[hole]).toBe(before.holes[hole] + 1)
    }
  })
})

describe('the end of the game', () => {
  it('comes when you empty your own row, and the opponent keeps theirs', () => {
    const before = replay(END_OWN_ROW)
    expect(legalMoves(before)).toEqual([5])

    const g = sow(before, 5)
    expect(g.over).toBe(true)
    expect(g.lastMove?.sweep).toEqual({ bottom: 0, top: 25 })
    expect(rowTotal(g, 'top')).toBe(0)
    expect(status(g)).toEqual({
      kind: 'won',
      winner: 'top',
      stores: { bottom: 9, top: 39 },
    })
  })

  it("comes when a capture takes the opponent's last seeds", () => {
    const g = sow(replay(END_BY_CAPTURE), 3)
    expect(g.lastMove?.capture?.count).toBe(13)
    expect(g.lastMove?.sweep).toEqual({ bottom: 14, top: 0 })
    expect(status(g)).toEqual({
      kind: 'won',
      winner: 'bottom',
      stores: { bottom: 38, top: 10 },
    })
  })

  it('ends the game with no extra turn when a store move empties your row', () => {
    const g = sow(replay(END_IN_STORE), 5)
    expect(g.lastMove).toMatchObject({ landedInStore: true, extraTurn: false })
    expect(g.over).toBe(true)
    expect(g.lastMove?.sweep).toEqual({ bottom: 0, top: 10 })
    expect(status(g)).toEqual({
      kind: 'won',
      winner: 'bottom',
      stores: { bottom: 34, top: 14 },
    })
  })

  it('is a draw on equal stores', () => {
    const g = sow(replay(DRAW), 5)
    expect(g.lastMove?.sweep).toEqual({ bottom: 0, top: 5 })
    expect(status(g)).toEqual({
      kind: 'draw',
      stores: { bottom: 24, top: 24 },
    })
  })

  it('accepts no move once over', () => {
    const g = sow(replay(END_IN_STORE), 5)
    expect(legalMoves(g)).toEqual([])
    for (let hole = 0; hole < 14; hole++) expect(play(g, hole)).toBe(g)
  })

  it('is still in progress before that', () => {
    expect(status(newGame())).toEqual({ kind: 'in-progress' })
  })
})

describe('replay', () => {
  it('fails loudly on an illegal move', () => {
    expect(() => replay([7])).toThrow(/illegal/)
  })
})

/**
 * The fixtures above all reach their positions from the opening, which means
 * most of them exercise the bottom row. These hand-built positions check the
 * same rules from the top row, and the laps longer than 13.
 */
describe('the top row and long laps', () => {
  function position(holes: number[], turn: 'bottom' | 'top'): Game {
    expect(holes.reduce((a, b) => a + b, 0)).toBe(TOTAL_SEEDS)
    return { holes, turn, firstPlayer: 'bottom', over: false, lastMove: null }
  }

  it('sows the top row into its own store and skips the bottom store', () => {
    // Top pit 6 (hole 12) holds 3: store 13, then bottom pits 1 and 2.
    const holes = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 5, 3, 0]
    const g = sow(position(holes, 'top'), 12)
    expect(g.holes[13]).toBe(1)
    expect(g.holes.slice(0, 2)).toEqual([5, 5])
    expect(g.turn).toBe('bottom')

    // Top pit 1 (hole 7) holds 10: holes 8-13, then 0-3 — never 6.
    const far = [4, 4, 4, 4, 4, 4, 0, 10, 2, 4, 4, 2, 2, 0]
    const h = sow(position(far, 'top'), 7)
    expect(h.holes[6]).toBe(0)
    expect(h.lastMove?.last).toBe(3)
  })

  it('earns the top row an extra turn and a capture', () => {
    // Top pit 3 (hole 9) holds 4 and ends in the store.
    const extra = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0]
    expect(sow(position(extra, 'top'), 9).turn).toBe('top')

    // Top pit 1 (hole 7) holds 2 and lands in its empty pit 3 (hole 9),
    // opposite bottom pit 4 (hole 3), which holds 6.
    const holes = [4, 4, 4, 6, 4, 4, 0, 2, 4, 0, 4, 4, 4, 4]
    const g = sow(position(holes, 'top'), 7)
    expect(g.lastMove?.capture).toEqual({ hole: 9, opposite: 3, count: 7 })
    expect(g.holes[13]).toBe(11)
    expect(g.holes[3]).toBe(0)
    expect(g.turn).toBe('bottom')
  })

  it('gives the chosen pit a seed on a lap longer than 13, with no capture', () => {
    // Bottom pit 1 holds 14: once round all 13 places it may enter (itself
    // included, the top store not), then one more into pit 2.
    const holes = [14, 2, 2, 2, 2, 2, 0, 3, 3, 3, 3, 3, 9, 0]
    const g = sow(position(holes, 'bottom'), 0)
    expect(g.lastMove?.last).toBe(1)
    expect(g.holes[0]).toBe(1)
    expect(g.holes[13]).toBe(0)
    // Pit 2 was not empty, so the last seed stays put.
    expect(g.lastMove?.capture).toBeNull()
    expect(g.holes[1]).toBe(4)
    expect(total(g)).toBe(TOTAL_SEEDS)
  })
})
