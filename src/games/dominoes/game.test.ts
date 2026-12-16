import { describe, expect, it } from 'vitest'
import {
  act,
  canDraw,
  canPass,
  deal,
  dealOf,
  ends,
  endsFor,
  handPips,
  legalPlays,
  newMatch,
  newRound,
  nextLeader,
  nextRound,
  parseTile,
  pips,
  play,
  TILES,
  tileKey,
  type Action,
  type Match,
  type Round,
  type Seat,
  type Variant,
} from './game'

/** A small seeded generator, so deals vary but stay reproducible. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/**
 * Moves written the way the design doc's test cases write them: `'6-5'` (a
 * lead, or a tile that fits only one end), `'6-5:L'` / `'6-5:R'`, `'draw'` or
 * `'pass'`.
 */
function parse(round: Round, move: string): Action {
  if (move === 'draw' || move === 'pass') return { kind: move }
  const [text, side] = move.split(':')
  const tile = parseTile(text)
  if (side) return { kind: 'play', tile, end: side === 'L' ? 'left' : 'right' }
  const options = endsFor(round, tile)
  if (options.length !== 1) throw new Error(`ambiguous or illegal: ${move}`)
  return { kind: 'play', tile, end: options[0] }
}

/** Replays `moves`, failing loudly if any of them is illegal. */
function replay(round: Round, moves: readonly string[]): Round {
  let current = round
  for (const move of moves) {
    const next = act(current, parse(current, move))
    if (next === current) throw new Error(`illegal move: ${move}`)
    current = next
  }
  return current
}

function roundOf(
  h0: string[],
  h1: string[],
  leader: Seat,
  variant: Variant = 'block',
  bone: string[] = [],
): Round {
  return newRound(variant, leader, dealOf(h0, h1, bone))
}

function keys(tiles: readonly (readonly [number, number])[]): string[] {
  return tiles.map((t) => tileKey(t))
}

const RULES_HANDS: [string[], string[]] = [
  ['6-6', '5-3', '4-1', '2-0', '3-3', '6-1', '5-5'],
  ['6-5', '6-4', '4-4', '3-2', '1-0', '5-0', '2-2'],
]

describe('the set and the deal', () => {
  it('has 28 distinct tiles from double-blank to double-six', () => {
    expect(TILES).toHaveLength(28)
    expect(new Set(keys(TILES)).size).toBe(28)
    expect(keys(TILES)).toContain('0-0')
    expect(keys(TILES)).toContain('6-6')
  })

  it('counts pips as the total of both ends', () => {
    expect(pips(parseTile('6-6'))).toBe(12)
    expect(pips(parseTile('6-4'))).toBe(10)
    expect(pips(parseTile('0-0'))).toBe(0)
  })

  it('deals seven each and fourteen to the boneyard, every tile once', () => {
    const dealt = deal(seeded(3))
    expect(dealt.hands[0]).toHaveLength(7)
    expect(dealt.hands[1]).toHaveLength(7)
    expect(dealt.boneyard).toHaveLength(14)
    const all = keys([...dealt.hands[0], ...dealt.hands[1], ...dealt.boneyard])
    expect(new Set(all).size).toBe(28)
  })

  it('refuses a fixed deal that names a tile twice', () => {
    expect(() => dealOf(['6-4'], ['4-6'])).toThrow()
  })
})

describe('placing tiles', () => {
  it('lets the leader set down any tile', () => {
    const round = roundOf(...RULES_HANDS, 0)
    expect(legalPlays(round)).toHaveLength(7)

    const after = replay(round, ['2-0'])
    expect(ends(after)).toEqual([2, 0])
    expect(after.turn).toBe(1)
    expect(after.last).toEqual({ seat: 0, kind: 'lead', tile: [2, 0] })
  })

  it('adds a tile only to an end showing one of its numbers', () => {
    const round = replay(
      roundOf(
        ['4-3', '6-1', '5-5', '4-4', '5-1', '3-1', '5-3'],
        ['6-2', '6-6', '0-0', '1-0', '2-2', '6-5', '4-0'],
        1,
      ),
      ['6-2'],
    )
    expect(ends(round)).toEqual([6, 2])
    expect(endsFor(round, parseTile('4-3'))).toEqual([])
    // Neither end, so playing it anywhere is refused.
    expect(
      act(round, { kind: 'play', tile: parseTile('4-3'), end: 'left' }),
    ).toBe(round)
    expect(
      act(round, { kind: 'play', tile: parseTile('6-1'), end: 'right' }),
    ).toBe(round)

    const after = act(round, {
      kind: 'play',
      tile: parseTile('6-1'),
      end: 'left',
    })
    expect(ends(after)).toEqual([1, 2])
    expect(after.line[0]).toMatchObject({ left: 1, right: 6 })
  })

  it('offers both ends for a tile that fits both, and plays the one chosen', () => {
    // Lead 6-5, then 5-1 on the right: the ends read 6 and 1, and 6-1 fits
    // either of them.
    const round = replay(
      roundOf(['6-5', '6-1', '0-0'], ['5-1', '3-3', '2-2'], 0),
      ['6-5', '5-1'],
    )
    expect(ends(round)).toEqual([6, 1])
    expect(endsFor(round, parseTile('6-1'))).toEqual(['left', 'right'])
    expect(endsFor(round, parseTile('0-0'))).toEqual([])

    const left = act(round, {
      kind: 'play',
      tile: parseTile('6-1'),
      end: 'left',
    })
    expect(ends(left)).toEqual([1, 1])
    expect(left.line[0]).toMatchObject({ left: 1, right: 6 })

    const right = act(round, {
      kind: 'play',
      tile: parseTile('6-1'),
      end: 'right',
    })
    expect(ends(right)).toEqual([6, 6])
    expect(right.line[right.line.length - 1]).toMatchObject({
      left: 1,
      right: 6,
    })
  })

  it('lets the player choose either end when both show the same number', () => {
    // Lead 3-3: both ends read 3, so 3-1 fits both.
    const round = replay(roundOf(['3-3', '6-6'], ['3-1', '0-0'], 0), ['3-3'])
    expect(endsFor(round, parseTile('3-1'))).toEqual(['left', 'right'])

    const left = act(round, {
      kind: 'play',
      tile: parseTile('3-1'),
      end: 'left',
    })
    expect(ends(left)).toEqual([1, 3])
    const right = act(round, {
      kind: 'play',
      tile: parseTile('3-1'),
      end: 'right',
    })
    expect(ends(right)).toEqual([3, 1])
  })

  it('lays a double crosswise, leaving the same number showing', () => {
    const round = replay(
      roundOf(
        ['4-4', '6-6', '5-5', '6-5', '3-2', '2-0', '5-0'],
        ['4-1', '6-1', '3-3', '2-2', '1-1', '0-0', '3-1'],
        1,
      ),
      ['4-1', '4-4'],
    )
    expect(ends(round)).toEqual([4, 1])
    expect(round.line[0]).toMatchObject({ left: 4, right: 4 })
  })

  it('does not let a player holding a tile that fits pass or draw', () => {
    const block = replay(roundOf(...RULES_HANDS, 0), ['6-1'])
    expect(canPass(block)).toBe(false)
    expect(act(block, { kind: 'pass' })).toBe(block)

    const draw = replay(roundOf(...RULES_HANDS, 0, 'draw'), ['6-1'])
    expect(canDraw(draw)).toBe(false)
    expect(act(draw, { kind: 'draw' })).toBe(draw)
  })

  it("refuses a tile that isn't the mover's", () => {
    const round = roundOf(...RULES_HANDS, 0)
    expect(
      act(round, { kind: 'play', tile: parseTile('6-5'), end: 'right' }),
    ).toBe(round)
  })
})

const NO_SIX: [string[], string[]] = [
  ['5-5', '4-3', '2-1', '1-0', '3-3', '5-2', '4-0'],
  ['6-6', '6-5', '6-4', '6-3', '6-2', '6-1', '6-0'],
]

describe('the Block game', () => {
  it('makes a player with no tile that fits pass, and only then', () => {
    const round = replay(roundOf(...NO_SIX, 1), ['6-6'])
    expect(legalPlays(round)).toEqual([])
    expect(canPass(round)).toBe(true)
    expect(canDraw(round)).toBe(false)

    const passed = act(round, { kind: 'pass' })
    expect(passed.turn).toBe(1)
    expect(passed.lacks[0]).toEqual([6])
    expect(passed.last).toEqual({ seat: 0, kind: 'pass' })
  })

  it('blocks on two passes in a row, and the lower count scores the other', () => {
    const round = replay(
      roundOf(
        ['0-0', '1-0', '1-1', '2-0', '2-1', '3-0', '3-1'],
        ['6-6', '5-5', '4-3', '5-4', '3-3', '5-3', '4-4'],
        1,
      ),
      ['6-6', 'pass', 'pass'],
    )
    expect(round.result).toEqual({
      reason: 'blocked',
      winner: 0,
      points: 48,
      pips: [15, 48],
    })
  })

  it('scores nothing for a blocked round with equal counts', () => {
    const round = replay(
      roundOf(
        ['0-0', '1-1', '2-0', '3-0', '4-4', '5-5', '5-4'],
        ['6-6', '5-3', '5-2', '4-3', '4-2', '3-2', '1-0'],
        1,
      ),
      ['6-6', 'pass', 'pass'],
    )
    expect(round.result).toMatchObject({
      reason: 'blocked',
      winner: null,
      points: 0,
    })
    expect(round.result!.pips[0]).toBe(round.result!.pips[1])
  })

  it('never draws from the boneyard', () => {
    const round = replay(roundOf(...NO_SIX, 1), ['6-6'])
    expect(round.boneyard).toHaveLength(14)
    expect(act(round, { kind: 'draw' })).toBe(round)
  })
})

describe('the Draw game', () => {
  it('draws one tile at a time until one fits, then must play it', () => {
    let round = replay(
      roundOf(
        NO_SIX[0],
        ['6-6', '0-0', '1-1', '2-0', '3-1', '4-4', '5-4'],
        1,
        'draw',
        ['3-0', '4-2', '6-3'],
      ),
      ['6-6'],
    )
    expect(round.turn).toBe(0)
    expect(canPass(round)).toBe(false)

    round = act(round, { kind: 'draw' })
    expect(round.turn).toBe(0) // drawing doesn't pass the turn
    expect(round.hands[0]).toHaveLength(8)
    expect(round.last).toEqual({ seat: 0, kind: 'draw', tile: [3, 0] })
    expect(canDraw(round)).toBe(true)

    round = act(round, { kind: 'draw' })
    round = act(round, { kind: 'draw' }) // 6-3 fits
    expect(round.hands[0]).toHaveLength(10)
    expect(canDraw(round)).toBe(false)
    expect(canPass(round)).toBe(false)
    // Only the drawn 6-3 fits -- on either end, since both show a six.
    expect(new Set(legalPlays(round).map((p) => tileKey(p.tile)))).toEqual(
      new Set(['6-3']),
    )
  })

  it('records that a player who drew lacks both ends', () => {
    const round = act(
      replay(roundOf(NO_SIX[0], NO_SIX[1], 1, 'draw'), ['6-6']),
      { kind: 'draw' },
    )
    expect(round.lacks[0]).toEqual([6])
  })

  it('passes only once the boneyard is empty', () => {
    let round = replay(roundOf(['5-5'], ['6-6', '6-5', '0-0'], 1, 'draw', []), [
      '6-6',
    ])
    // Everything else is in the boneyard; draw until nothing is left or a
    // six turns up.
    while (canDraw(round)) round = act(round, { kind: 'draw' })
    expect(legalPlays(round).length).toBeGreaterThan(0)

    const empty = newRound('draw', 1, {
      hands: [[parseTile('5-5')], [parseTile('6-6'), parseTile('6-0')]],
      boneyard: [],
    })
    const led = replay(empty, ['6-6'])
    expect(canDraw(led)).toBe(false)
    expect(canPass(led)).toBe(true)
  })

  it('blocks on two passes in a row once the boneyard is empty', () => {
    const round = replay(
      newRound('draw', 1, {
        hands: [
          [parseTile('5-5'), parseTile('1-0')],
          [parseTile('6-6'), parseTile('4-4')],
        ],
        boneyard: [],
      }),
      ['6-6', 'pass', 'pass'],
    )
    expect(round.result).toEqual({
      reason: 'blocked',
      winner: 1,
      points: 11,
      pips: [11, 8],
    })
  })
})

describe('ending a round', () => {
  it('ends at once when a player plays their last tile, scoring the other hand', () => {
    const round = replay(roundOf(['6-1'], ['6-6', '5-5'], 1), ['6-6', '6-1:L'])
    expect(round.result).toEqual({
      reason: 'domino',
      winner: 0,
      points: 10,
      pips: [0, 10],
    })
    // Nothing more can happen.
    expect(act(round, { kind: 'pass' })).toBe(round)
    expect(legalPlays(round)).toEqual([])
  })

  it('leads the next round with the winner', () => {
    const round = replay(roundOf(['6-1'], ['6-6', '5-5'], 1), ['6-6', '6-1:L'])
    expect(nextLeader(round)).toBe(0)
  })

  it('leads with whoever did not lead a tied round', () => {
    const round = replay(
      roundOf(
        ['0-0', '1-1', '2-0', '3-0', '4-4', '5-5', '5-4'],
        ['6-6', '5-3', '5-2', '4-3', '4-2', '3-2', '1-0'],
        1,
      ),
      ['6-6', 'pass', 'pass'],
    )
    expect(round.result?.winner).toBeNull()
    expect(nextLeader(round)).toBe(0)
  })
})

describe('the match', () => {
  function finish(match: Match, moves: string[]): Match {
    let current = match
    for (const move of moves) {
      const next = play(current, parse(current.round, move))
      if (next === current) throw new Error(`illegal move: ${move}`)
      current = next
    }
    return current
  }

  const QUICK = dealOf(['6-1'], ['6-6', '5-5'])

  it('scores the round and carries the score into the next', () => {
    let match = finish(newMatch('block', 1, QUICK), ['6-6', '6-1:L'])
    expect(match.scores).toEqual([10, 0])
    expect(match.winner).toBeNull()

    match = nextRound(match, dealOf(['6-6', '5-5'], ['6-1']))
    expect(match.roundNumber).toBe(2)
    expect(match.round.leader).toBe(0) // the winner leads
    match = finish(match, ['6-6', '6-1:L'])
    expect(match.scores).toEqual([10, 10])
  })

  it('ends the match the moment a score reaches the target', () => {
    const match = finish(newMatch('block', 1, QUICK, 10), ['6-6', '6-1:L'])
    expect(match.winner).toBe(0)
    // No next round once the match is won.
    expect(nextRound(match, QUICK)).toBe(match)
    expect(play(match, { kind: 'pass' })).toBe(match)
  })

  it('does not reach the target one point short', () => {
    const match = finish(newMatch('block', 1, QUICK, 11), ['6-6', '6-1:L'])
    expect(match.winner).toBeNull()
  })

  it('scores nothing for a tied block', () => {
    const match = finish(
      newMatch(
        'block',
        1,
        dealOf(
          ['0-0', '1-1', '2-0', '3-0', '4-4', '5-5', '5-4'],
          ['6-6', '5-3', '5-2', '4-3', '4-2', '3-2', '1-0'],
        ),
      ),
      ['6-6', 'pass', 'pass'],
    )
    expect(match.scores).toEqual([0, 0])
    expect(nextRound(match, QUICK).round.leader).toBe(0)
  })

  it("won't deal the next round while this one is in play", () => {
    const match = newMatch('block', 0, QUICK)
    expect(nextRound(match, QUICK)).toBe(match)
  })

  it('plays whole random matches to a legal finish', () => {
    for (const variant of ['block', 'draw'] as const) {
      const rng = seeded(variant === 'block' ? 11 : 12)
      let match = newMatch(variant, 0, deal(rng))
      for (let guard = 0; match.winner === null && guard < 5000; guard++) {
        if (match.round.result) {
          match = nextRound(match, deal(rng))
          continue
        }
        const plays = legalPlays(match.round)
        const action: Action =
          plays.length > 0
            ? { kind: 'play', ...plays[Math.floor(rng() * plays.length)] }
            : canDraw(match.round)
              ? { kind: 'draw' }
              : { kind: 'pass' }
        const next = play(match, action)
        expect(next).not.toBe(match)
        match = next
      }
      expect(match.winner).not.toBeNull()
      expect(match.scores[match.winner!]).toBeGreaterThanOrEqual(100)
      expect(match.scores[1 - match.winner!]).toBeLessThan(100)
    }
  })

  it('conserves every tile through a round', () => {
    const rng = seeded(5)
    let round = newRound('draw', 0, deal(rng))
    while (!round.result) {
      const plays = legalPlays(round)
      round = act(
        round,
        plays.length > 0
          ? { kind: 'play', ...plays[0] }
          : canDraw(round)
            ? { kind: 'draw' }
            : { kind: 'pass' },
      )
      const all = [
        ...round.hands[0],
        ...round.hands[1],
        ...round.boneyard,
        ...round.line.map((l) => l.tile),
      ]
      expect(new Set(keys(all)).size).toBe(28)
    }
    expect(handPips(round.hands[0]) + handPips(round.hands[1])).toBe(
      round.result.pips[0] + round.result.pips[1],
    )
  })
})
