import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  applyTurn,
  chooseTurn,
  evaluate,
  HARD_NODE_BUDGET,
  search,
  threats,
  turns,
} from './ai'
import { EASY_BLOCK, EASY_MILL, BASE_DONE, KILL, PLUGGED } from './fixtures'
import {
  gameOf,
  legalActions,
  NAMES,
  newGame,
  pointOf,
  replay,
  type Action,
  type Game,
} from './game'

const p = pointOf
const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/** Hard runs a real search; anything calling it many times needs room. */
const PLAYOUT_TIMEOUT_MS = 120_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  // Spread small seeds apart, or their first draws all land together.
  let state = Math.imul(seed, 2654435761) >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function describeAction(action: Action): string {
  switch (action.kind) {
    case 'place':
      return NAMES[action.to]
    case 'move':
      return `${NAMES[action.from]}-${NAMES[action.to]}`
    case 'remove':
      return `x${NAMES[action.at]}`
  }
}

function isLegal(game: Game, action: Action): boolean {
  return legalActions(game).some(
    (legal) => describeAction(legal) === describeAction(action),
  )
}

describe('turns', () => {
  it('pairs a step that closes a mill with each removal it could earn', () => {
    const game = replay(['a7', 'b6', 'd7', 'd6'])
    const closing = turns(game).filter(
      (turn) => turn.action.kind === 'place' && turn.action.to === p('g7'),
    )
    expect(closing.map((turn) => NAMES[turn.removal!]).sort()).toEqual([
      'b6',
      'd6',
    ])
  })
})

describe('threats', () => {
  it('finds the gap a placing player could fill', () => {
    expect(threats(replay(EASY_BLOCK), 'light')).toEqual([p('g7')])
  })

  it('only counts a gap a moving player can reach', () => {
    // Light has a7 and d7; the gap at g7 is reachable only from g4. Four
    // pieces each, so neither side flies.
    const dark = ['a1', 'd1', 'f2', 'c3']
    const far = gameOf({ light: ['a7', 'd7', 'b2', 'e3'], dark })
    expect(threats(far, 'light')).toEqual([])
    const near = gameOf({ light: ['a7', 'd7', 'g4', 'e3'], dark })
    expect(threats(near, 'light')).toEqual([p('g7')])
  })
})

describe('evaluate', () => {
  it('values a piece more than anything else in the position', () => {
    const even = gameOf({
      light: ['a7', 'g1', 'c3', 'e5'],
      dark: ['a1', 'g7', 'e3'],
    })
    expect(evaluate(even, 'light')).toBeGreaterThan(50)
    expect(evaluate(even, 'dark')).toBeLessThan(-50)
  })
})

describe('Very Easy', () => {
  it('plays a legal step, chosen by the rng', () => {
    const game = newGame()
    const first = chooseTurn(game, 'very-easy', firstChoice)
    expect(first.action).toEqual({ kind: 'place', to: 0 })

    const picks = new Set<string>()
    for (let seed = 1; seed <= 10; seed++) {
      const turn = chooseTurn(game, 'very-easy', seeded(seed))
      expect(isLegal(game, turn.action)).toBe(true)
      picks.add(describeAction(turn.action))
    }
    expect(picks.size).toBeGreaterThan(3)
  })

  it('removes a piece at random when its step closes a mill', () => {
    const game = gameOf({
      light: ['a7', 'd7'],
      dark: ['b2', 'f2'],
      hand: { light: 5, dark: 5 },
    })
    // Forces the closing step by giving it no alternatives worth testing:
    // whichever step the rng picks, a mill always comes with a removal.
    for (let seed = 1; seed <= 20; seed++) {
      const turn = chooseTurn(game, 'very-easy', seeded(seed))
      const closes = turn.action.kind === 'place' && turn.action.to === p('g7')
      expect(turn.removal !== null).toBe(closes)
    }
  })
})

describe('Easy', () => {
  it('closes a mill when it can, and removes a piece', () => {
    const game = replay(EASY_MILL)
    expect(game.turn).toBe('dark')
    const turn = chooseTurn(game, 'easy', firstChoice)
    expect(turn.action).toEqual({ kind: 'place', to: p('g1') })
    expect(turn.removal).not.toBeNull()
    expect(game.board[turn.removal!]).toBe('light')
  })

  it('removes the piece that was a step from a mill of its own', () => {
    // Light's b6 and f6 wait on d6; c3 is loose and harmless.
    const game = gameOf({
      light: ['b6', 'f6', 'c3'],
      dark: ['a1', 'd1'],
      hand: { light: 6, dark: 7 },
      turn: 'dark',
    })
    for (let seed = 1; seed <= 10; seed++) {
      const turn = chooseTurn(game, 'easy', seeded(seed))
      expect(turn.action).toEqual({ kind: 'place', to: p('g1') })
      expect(['b6', 'f6']).toContain(NAMES[turn.removal!])
    }
  })

  it('blocks a mill the player is about to close', () => {
    const game = replay(EASY_BLOCK)
    for (let seed = 1; seed <= 10; seed++) {
      expect(chooseTurn(game, 'easy', seeded(seed)).action).toEqual({
        kind: 'place',
        to: p('g7'),
      })
    }
  })
})

describe('Medium', () => {
  it("never pulls out a piece that is plugging the player's line", () => {
    const game = replay(PLUGGED)
    expect(game.turn).toBe('dark')
    const moves = new Set<string>()
    for (let seed = 1; seed <= 12; seed++) {
      const turn = chooseTurn(game, 'medium', seeded(seed))
      moves.add(describeAction(turn.action))
    }
    for (const played of moves) {
      expect(played.startsWith('d7-')).toBe(false)
      expect(played.startsWith('b4-')).toBe(false)
    }
  })

  it('closes a mill when one is on offer', () => {
    const turn = chooseTurn(replay(EASY_MILL), 'medium', firstChoice)
    expect(turn.action).toEqual({ kind: 'place', to: p('g1') })
  })
})

describe('Hard', () => {
  it('answers within about a second, even with every piece on the board', () => {
    const game = replay(BASE_DONE)
    const started = performance.now()
    const result = search(game, seeded(1))
    expect(performance.now() - started).toBeLessThan(1500)
    expect(isLegal(game, result.turn.action)).toBe(true)
    // Bounded in work: the budget can be overrun by one node's children only.
    expect(result.nodes).toBeLessThanOrEqual(HARD_NODE_BUDGET + 200)
    expect(result.depth).toBeGreaterThanOrEqual(3)
  })

  it('takes the win that is on the board', () => {
    const game = replay(KILL)
    const turn = chooseTurn(game, 'hard', firstChoice)
    expect(applyTurn(game, turn).result).toMatchObject({
      kind: 'won',
      winner: 'light',
    })
  })

  it('is deterministic given its rng', () => {
    const game = replay(['d7', 'b6', 'g4'])
    const a = chooseTurn(game, 'hard', seeded(7))
    const b = chooseTurn(game, 'hard', seeded(7))
    expect(describeAction(a.action)).toBe(describeAction(b.action))
    expect(a.removal).toBe(b.removal)
  })
})

/** Plays a game between two levels to its end, returning the final game. */
function playOut(light: Difficulty, dark: Difficulty, rng: Rng): Game {
  let game = newGame()
  for (let turn = 0; turn < 600 && game.result.kind === 'in-progress'; turn++) {
    const level = game.turn === 'light' ? light : dark
    const chosen = chooseTurn(game, level, rng)
    expect(isLegal(game, chosen.action)).toBe(true)
    const next = applyTurn(game, chosen)
    expect(next).not.toBe(game)
    game = next
  }
  return game
}

describe('games between difficulties', () => {
  const pairs = LEVELS.flatMap((light) =>
    LEVELS.map((dark) => [light, dark] as const),
  )

  it.each(pairs)(
    '%s against %s always ends legally',
    (light, dark) => {
      const seeds = light === 'hard' || dark === 'hard' ? [1] : [1, 2, 3]
      for (const seed of seeds) {
        const game = playOut(light, dark, seeded(seed))
        expect(game.result.kind).not.toBe('in-progress')
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    'Hard beats Very Easy',
    () => {
      for (const seed of [11, 12]) {
        expect(playOut('hard', 'very-easy', seeded(seed)).result).toMatchObject(
          {
            kind: 'won',
            winner: 'light',
          },
        )
        expect(playOut('very-easy', 'hard', seeded(seed)).result).toMatchObject(
          {
            kind: 'won',
            winner: 'dark',
          },
        )
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
