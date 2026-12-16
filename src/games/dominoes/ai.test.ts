import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseAction, imagine, mediumScore, unseenBy } from './ai'
import {
  act,
  canDraw,
  canPass,
  deal,
  dealOf,
  endsFor,
  legalPlays,
  newMatch,
  newRound,
  nextRound,
  parseTile,
  play,
  sameTile,
  tileKey,
  type Action,
  type Match,
  type Round,
  type Seat,
  type Variant,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** Hard plays hundreds of hands out per move, so whole matches need room. */
const PLAYOUT_TIMEOUT_MS = 60_000

/** A small seeded generator (mulberry32), so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Moves written as the design doc writes them: '6-5', '6-5:L', 'pass'. */
function replay(round: Round, moves: readonly string[]): Round {
  let current = round
  for (const move of moves) {
    let action: Action
    if (move === 'draw' || move === 'pass') action = { kind: move }
    else {
      const [text, side] = move.split(':')
      const tile = parseTile(text)
      const end = side
        ? side === 'L'
          ? 'left'
          : 'right'
        : endsFor(current, tile)[0]
      action = { kind: 'play', tile, end }
    }
    const next = act(current, action)
    if (next === current) throw new Error(`illegal move: ${move}`)
    current = next
  }
  return current
}

function isLegal(round: Round, action: Action): boolean {
  return act(round, action) !== round
}

function describeAction(action: Action): string {
  return action.kind === 'play'
    ? `${tileKey(action.tile)}:${action.end}`
    : action.kind
}

/** The computer (seat 1) to move, Player 1 having led 6-1. */
const AFTER_SIX_ONE = replay(
  newRound(
    'block',
    0,
    dealOf(
      ['6-6', '5-3', '4-1', '2-0', '3-3', '6-1', '5-5'],
      ['6-5', '6-4', '4-4', '3-2', '1-0', '5-0', '2-2'],
    ),
  ),
  ['6-1'],
)

/**
 * Player 1 passed on threes earlier. The ends now read 3 and 4, and the
 * computer can play the heavy 6-3 on the left or the light 4-0 on the right.
 */
const KNOWN_LACK = replay(
  newRound(
    'block',
    1,
    dealOf(
      ['4-1', '1-1', '5-2', '6-5', '2-0', '5-0', '1-0'],
      ['3-3', '3-1', '6-3', '4-0', '2-2', '5-5', '6-6'],
    ),
  ),
  ['3-3', 'pass', '3-1:R', '4-1:R'],
)

describe('every difficulty acts legally', () => {
  const lead = newRound('draw', 1, deal(seeded(1)))
  const forcedDraw = replay(
    newRound(
      'draw',
      1,
      dealOf(
        ['5-5', '4-3', '2-1', '1-0', '3-3', '5-2', '4-0'],
        ['6-6', '6-5', '6-4', '6-3', '6-2', '6-1', '6-0'],
      ),
    ),
    ['6-6'],
  )
  const forcedPass = { ...forcedDraw, variant: 'block' as Variant }

  for (const level of LEVELS) {
    it(`${level} leads, plays, draws and passes legally`, () => {
      for (let seed = 1; seed <= 5; seed++) {
        for (const round of [lead, AFTER_SIX_ONE, KNOWN_LACK]) {
          const action = chooseAction(round, level, seeded(seed))
          expect(action.kind).toBe('play')
          expect(isLegal(round, action)).toBe(true)
        }
      }
      expect(chooseAction(forcedDraw, level, seeded(1))).toEqual({
        kind: 'draw',
      })
      expect(canPass(forcedPass)).toBe(true)
      expect(chooseAction(forcedPass, level, seeded(1))).toEqual({
        kind: 'pass',
      })
    })
  }
})

describe('the levels', () => {
  it('Very Easy plays a random tile that fits', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const action = chooseAction(AFTER_SIX_ONE, 'very-easy', seeded(seed))
      expect(isLegal(AFTER_SIX_ONE, action)).toBe(true)
      seen.add(describeAction(action))
    }
    expect(seen).toEqual(new Set(['6-5:left', '6-4:left', '1-0:right']))
  })

  it('Easy always plays its heaviest tile that fits', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const action = chooseAction(AFTER_SIX_ONE, 'easy', seeded(seed))
      expect(describeAction(action)).toBe('6-5:left')
    }
  })

  it('Medium leaves an end the opponent is known to lack, over a heavier tile', () => {
    expect(KNOWN_LACK.lacks[0]).toEqual([3])
    expect(KNOWN_LACK.turn).toBe(1)
    expect(describeAction(chooseAction(KNOWN_LACK, 'medium'))).toBe('4-0:right')
  })

  it('Easy plays the heavier tile from the same position', () => {
    expect(describeAction(chooseAction(KNOWN_LACK, 'easy'))).toBe('6-3:left')
  })

  it('Medium rewards shedding weight, doubles and follow-ups', () => {
    const six = mediumScore(AFTER_SIX_ONE, {
      tile: parseTile('6-5'),
      end: 'left',
    })
    const one = mediumScore(AFTER_SIX_ONE, {
      tile: parseTile('1-0'),
      end: 'right',
    })
    expect(six).toBeGreaterThan(one)
  })

  it('Hard answers promptly', () => {
    const rng = seeded(9)
    for (const round of [
      newRound('draw', 1, deal(rng)),
      AFTER_SIX_ONE,
      KNOWN_LACK,
    ]) {
      const start = performance.now()
      const action = chooseAction(round, 'hard', rng)
      expect(performance.now() - start).toBeLessThan(1000)
      expect(isLegal(round, action)).toBe(true)
    }
  })
})

describe('what the computer may know', () => {
  it('never reads the hidden hand or the boneyard order', () => {
    // Swap the opponent's tiles with the boneyard's: everything the computer
    // is allowed to see is unchanged, so its choice must be too.
    const hidden = AFTER_SIX_ONE
    const swapped: Round = {
      ...hidden,
      hands: [
        hidden.boneyard.slice(0, hidden.hands[0].length),
        hidden.hands[1],
      ],
      boneyard: [
        ...hidden.hands[0],
        ...hidden.boneyard.slice(hidden.hands[0].length),
      ],
    }
    for (const level of LEVELS) {
      expect(chooseAction(swapped, level, seeded(4))).toEqual(
        chooseAction(hidden, level, seeded(4)),
      )
    }
  })

  it('imagines only splits that agree with what the opponent lacks', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = imagine(KNOWN_LACK, 1, seeded(seed))
      expect(world.hands[1]).toEqual(KNOWN_LACK.hands[1])
      expect(world.hands[0]).toHaveLength(KNOWN_LACK.hands[0].length)
      for (const tile of world.hands[0]) expect(tile).not.toContain(3)
      // The imagined hand and boneyard hold exactly the unseen tiles.
      const unseen = unseenBy(KNOWN_LACK, 1).map(tileKey).sort()
      const placed = [...world.hands[0], ...world.boneyard].map(tileKey).sort()
      expect(placed).toEqual(unseen)
    }
  })

  it('counts nothing in its own hand or on the table as unseen', () => {
    const unseen = unseenBy(KNOWN_LACK, 1)
    // Five tiles in hand, three on the table.
    expect(unseen).toHaveLength(28 - 5 - 3)
    for (const tile of KNOWN_LACK.hands[1]) {
      expect(unseen.some((u) => sameTile(u, tile))).toBe(false)
    }
  })
})

/**
 * Plays a whole match with `levels[seat]` choosing for each seat, checking
 * every action is legal. Returns the finished match.
 */
function playMatch(
  variant: Variant,
  levels: readonly [Difficulty, Difficulty],
  seed: number,
  target = 100,
): Match {
  const rng = seeded(seed)
  let match = newMatch(variant, (seed % 2) as Seat, deal(rng), target)
  for (let guard = 0; match.winner === null && guard < 5000; guard++) {
    if (match.round.result) {
      match = nextRound(match, deal(rng))
      continue
    }
    const round = match.round
    const action = chooseAction(round, levels[round.turn], rng)
    if (action.kind === 'draw') expect(canDraw(round)).toBe(true)
    if (action.kind === 'pass') {
      expect(canPass(round)).toBe(true)
      expect(legalPlays(round)).toEqual([])
    }
    const next = play(match, action)
    expect(next).not.toBe(match)
    match = next
  }
  return match
}

describe('games between difficulties', () => {
  const pairs: [Difficulty, Difficulty][] = [
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'very-easy'],
    ['hard', 'medium'],
    ['very-easy', 'hard'],
  ]

  for (const variant of ['block', 'draw'] as const) {
    for (const [a, b] of pairs) {
      it(
        `${a} vs ${b} in the ${variant} game always ends legally`,
        () => {
          const match = playMatch(variant, [a, b], a.length + b.length, 60)
          expect(match.winner).not.toBeNull()
          expect(match.scores[match.winner!]).toBeGreaterThanOrEqual(60)
        },
        PLAYOUT_TIMEOUT_MS,
      )
    }
  }

  it(
    'Hard beats Very Easy more often than not, but not every hand',
    () => {
      let hardWins = 0
      let hardLosses = 0
      const rng = seeded(21)
      for (let i = 0; i < 30; i++) {
        const leader = (i % 2) as Seat
        let round = newRound('draw', leader, deal(rng))
        while (!round.result) {
          const level: Difficulty = round.turn === 0 ? 'hard' : 'very-easy'
          round = act(round, chooseAction(round, level, rng))
        }
        if (round.result.winner === 0) hardWins += 1
        if (round.result.winner === 1) hardLosses += 1
      }
      expect(hardWins).toBeGreaterThan(hardLosses)
      expect(hardLosses).toBeGreaterThan(0)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
