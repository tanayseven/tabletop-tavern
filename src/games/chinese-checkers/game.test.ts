import { describe, expect, it } from 'vitest'
import {
  at,
  blockedTarget,
  chain,
  home,
  jumpBoth,
  label,
  layout,
  oneFromWin,
  ownGoal,
  stepSix,
} from './fixtures'
import {
  COLUMN_COUNT,
  gameOf,
  HOLE_COUNT,
  HOLES,
  HOME,
  holeName,
  isSidePoint,
  legalMoves,
  movesFrom,
  neighbours,
  newGame,
  play,
  ROW_COUNT,
  rowsToGo,
  TARGET,
  type Game,
  type Hole,
} from './game'

/** The holes a peg is offered, as sorted labels. */
function offered(game: Game, from: string): string[] {
  return movesFrom(game.pegs, at(from))
    .map((m) => label(m.to))
    .sort()
}

function count(game: Game, side: Hole): number {
  return game.pegs.filter((p) => p === side).length
}

describe('the star', () => {
  it('has 121 holes in 17 rows', () => {
    expect(HOLES).toHaveLength(HOLE_COUNT)
    expect(new Set(HOLES.map((h) => h.row)).size).toBe(ROW_COUNT)
  })

  it('runs 1, 2, 3, 4, then 13 down to 9 and back, then 4, 3, 2, 1', () => {
    const perRow = Array.from(
      { length: ROW_COUNT },
      (_, r) => HOLES.filter((h) => h.row === r + 1).length,
    )
    expect(perRow).toEqual([
      1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1,
    ])
  })

  it('fits every hole inside the half-hole columns', () => {
    for (const h of HOLES) {
      expect(h.column).toBeGreaterThanOrEqual(1)
      expect(h.column + 1).toBeLessThanOrEqual(COLUMN_COUNT)
    }
  })

  it('gives an open hole six neighbours and a tip two', () => {
    expect(neighbours(at('9-5'))).toHaveLength(6)
    expect(neighbours(at('1-1')).map(label).sort()).toEqual(['2-1', '2-2'])
  })

  it('names holes by row and position', () => {
    expect(holeName(at('9-5'))).toBe('row 9, hole 5')
  })

  it('has four side points of ten holes each', () => {
    expect(HOLES.filter((_, i) => isSidePoint(i))).toHaveLength(40)
    expect(isSidePoint(at('5-11'))).toBe(true)
    expect(isSidePoint(at('9-5'))).toBe(false)
  })

  it('makes each target the other side’s home', () => {
    expect(TARGET.bottom).toEqual(HOME.top)
    expect(TARGET.top).toEqual(HOME.bottom)
    expect(HOME.top.map(label)).toContain('1-1')
    expect(HOME.bottom.map(label)).toContain('17-1')
  })

  it('counts rows still to go towards the far tip', () => {
    expect(rowsToGo(at('17-1'), 'bottom')).toBe(16)
    expect(rowsToGo(at('1-1'), 'bottom')).toBe(0)
    expect(rowsToGo(at('1-1'), 'top')).toBe(16)
  })
})

describe('board and setup', () => {
  it('starts with ten pegs in each home point and 101 empty holes', () => {
    const g = newGame()
    expect(count(g, 'bottom')).toBe(10)
    expect(count(g, 'top')).toBe(10)
    expect(count(g, null)).toBe(101)
    expect(HOME.bottom.every((i) => g.pegs[i] === 'bottom')).toBe(true)
    expect(HOME.top.every((i) => g.pegs[i] === 'top')).toBe(true)
  })

  it('lets the toss winner’s side move first', () => {
    expect(newGame('top').turn).toBe('top')
    expect(newGame('top').startingSide).toBe('top')
    expect(newGame('bottom').turn).toBe('bottom')
  })

  it('opens with steps and jumps only out of the mover’s own home', () => {
    const moves = legalMoves(newGame('bottom'))
    expect(moves.length).toBeGreaterThan(0)
    expect(moves.every((m) => HOME.bottom.includes(m.from))).toBe(true)
  })
})

describe('steps', () => {
  it('lets a peg step to any of its six empty neighbours', () => {
    expect(offered(stepSix(), '9-5')).toEqual(
      ['8-5', '8-6', '9-4', '9-6', '10-5', '10-6'].sort(),
    )
  })

  it('never offers an occupied hole', () => {
    const g = layout(
      [...home('bottom', ['14-4', '14-3']), '9-5', '9-6'],
      [...home('top', ['4-4', '4-3', '4-2']), '8-5', '7-5', '9-7'],
    )
    // Two neighbours are taken, and the holes beyond them are too.
    expect(offered(g, '9-5')).toEqual(['10-5', '10-6', '8-6', '9-4'].sort())
  })

  it('ends the turn at once, even beside a peg it could have jumped', () => {
    const g = layout(
      [...home('bottom', ['14-4']), '9-5'],
      [...home('top', ['4-4']), '9-7'],
    )
    const next = play(g, { from: at('9-5'), to: at('9-6') })
    expect(next.turn).toBe('top')
    expect(next.lastMove?.jumps).toBe(0)
    expect(next.pegs[at('9-6')]).toBe('bottom')
  })
})

describe('jumps', () => {
  it('jumps over a neighbouring peg of either colour', () => {
    const holes = offered(jumpBoth(), '9-5')
    expect(holes).toContain('9-7') // over its own peg
    expect(holes).toContain('9-3') // over the opponent's
    expect(holes).toHaveLength(6)
  })

  it('offers every landing of a chain, not just its end', () => {
    const holes = offered(chain(), '11-7')
    for (const landing of ['9-7', '9-5', '7-9', '5-11']) {
      expect(holes).toContain(landing)
    }
  })

  it('makes a whole chain in one move, with its jump count', () => {
    const next = play(chain(), { from: at('11-7'), to: at('5-11') })
    expect(next.pegs[at('5-11')]).toBe('bottom')
    expect(next.pegs[at('11-7')]).toBeNull()
    expect(next.lastMove?.jumps).toBe(3)
    expect(next.lastMove?.path.map(label)).toEqual([
      '11-7',
      '9-7',
      '7-9',
      '5-11',
    ])
    expect(next.turn).toBe('top')
  })

  it('lets the player stop part-way along a chain', () => {
    const next = play(chain(), { from: at('11-7'), to: at('9-7') })
    expect(next.pegs[at('9-7')]).toBe('bottom')
    expect(next.lastMove?.jumps).toBe(1)
    expect(next.turn).toBe('top')
  })

  it('cannot cross an empty hole or two pegs in a row', () => {
    const g = layout(
      [...home('bottom', ['14-4', '14-3']), '9-5', '9-4'],
      [...home('top', ['4-4', '4-3']), '9-7', '9-3'],
    )
    const holes = offered(g, '9-5')
    expect(holes).not.toContain('9-8')
    expect(holes).not.toContain('9-2')
    expect(holes).toHaveLength(5)
    expect(movesFrom(g.pegs, at('9-5')).every((m) => m.jumps === 0)).toBe(true)
  })

  it('leaves jumped pegs on the board', () => {
    const next = play(jumpBoth(), { from: at('9-5'), to: at('9-3') })
    expect(next.pegs[at('9-3')]).toBe('bottom')
    expect(next.pegs[at('9-4')]).toBe('top')
    expect(count(next, 'bottom')).toBe(10)
    expect(count(next, 'top')).toBe(10)
  })

  it('never ends a chain where it started', () => {
    const g = layout(
      [...home('bottom', ['14-4', '14-3']), '9-5', '9-6'],
      [...home('top', ['4-4', '4-3']), '8-6', '8-7'],
    )
    const holes = offered(g, '9-5')
    expect(holes).not.toContain('9-5')
    expect(holes).toContain('9-7')
    expect(holes).toContain('7-7')
    expect(holes).toHaveLength(6)
  })

  it('lets pegs pass through and stop in the side points', () => {
    const g = layout([...home('bottom', ['14-4']), '9-9'], home('top'))
    expect(offered(g, '9-9')).toContain('8-10')
    const next = play(g, { from: at('9-9'), to: at('8-10') })
    expect(isSidePoint(at('8-10'))).toBe(true)
    expect(next.pegs[at('8-10')]).toBe('bottom')
    expect(next.turn).toBe('top')
  })
})

describe('play', () => {
  it('returns the same game for a move that is not legal', () => {
    const g = newGame('bottom')
    // An opponent's peg, an empty hole, and an unreachable hole.
    expect(play(g, { from: HOME.top[0], to: at('5-5') })).toBe(g)
    expect(play(g, { from: at('9-5'), to: at('9-6') })).toBe(g)
    expect(play(g, { from: at('17-1'), to: at('9-5') })).toBe(g)
  })

  it('strictly alternates turns', () => {
    let g = newGame('bottom')
    const sides: string[] = []
    for (let i = 0; i < 6; i++) {
      sides.push(g.turn)
      g = play(g, legalMoves(g)[0])
    }
    expect(sides).toEqual(['bottom', 'top', 'bottom', 'top', 'bottom', 'top'])
  })

  it('never changes the game it was given', () => {
    const g = newGame()
    const before = [...g.pegs]
    play(g, legalMoves(g)[0])
    expect(g.pegs).toEqual(before)
  })
})

describe('winning', () => {
  it('wins at once on filling the target with all ten pegs', () => {
    const next = play(oneFromWin(), { from: at('5-8'), to: at('4-4') })
    expect(next.status).toEqual({
      kind: 'won',
      winner: 'bottom',
      mover: 'bottom',
    })
  })

  it('counts pegs the other side left at home towards a full target', () => {
    const next = play(blockedTarget(), { from: at('5-8'), to: at('4-4') })
    expect(next.status).toEqual({
      kind: 'won',
      winner: 'bottom',
      mover: 'bottom',
    })
  })

  it('does not count a target full only of the other side’s pegs', () => {
    // Top's whole home still sits there; bottom has none of its own in it.
    const g = newGame()
    expect(g.status.kind).toBe('in-progress')
  })

  it('awards the win to the other side when a move completes their target', () => {
    const next = play(ownGoal(), { from: at('13-5'), to: at('14-1') })
    expect(next.status).toEqual({ kind: 'won', winner: 'top', mover: 'bottom' })
  })

  it('accepts no more moves once the game is over', () => {
    const won = play(oneFromWin(), { from: at('5-8'), to: at('4-4') })
    expect(legalMoves(won)).toEqual([])
    expect(play(won, { from: at('11-4'), to: at('10-4') })).toBe(won)
  })
})

describe('passing and draws', () => {
  it('passes a side with no legal move, and the other moves again', () => {
    // Top's single peg sits in the tip; filling 3-3 walls it in completely.
    const g = layout(['2-1', '2-2', '3-1', '4-4'], ['1-1'])
    const next = play(g, { from: at('4-4'), to: at('3-3') })
    expect(next.passed).toBe('top')
    expect(next.turn).toBe('bottom')
    expect(next.status.kind).toBe('in-progress')
  })

  it('draws when neither side can move', () => {
    // Every hole full, and each target full only of the other side's pegs,
    // so neither counts as filled.
    const pegs = Array<Hole>(HOLE_COUNT).fill('bottom')
    for (const i of HOME.top) pegs[i] = 'top'
    const g = gameOf({ pegs, turn: 'bottom' })
    expect(g.status).toEqual({ kind: 'draw' })
    expect(legalMoves(g)).toEqual([])
  })
})
