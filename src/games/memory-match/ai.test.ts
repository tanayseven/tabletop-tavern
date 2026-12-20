import { describe, expect, it } from 'vitest'
import { chooseCard, DIFFICULTIES, memory, type Difficulty } from './ai'
import {
  deal,
  faceDown,
  isOver,
  newGame,
  outcome,
  replay,
  resolve,
  turnCard,
  type Game,
  type Rng,
} from './game'
import { PRACTICE } from './testing'
import { seededRng } from '../shared/random'

// Positions from the doc's computer cases, on the practice layout, with the
// computer as seat 1 and Player 1 starting.
//
// RECENT: you missed (Sun, Heart); the computer missed with the Star at row 3,
// card 2 and a Spade; you just missed with the other Star and a Moon.
const RECENT = [2, 3, 9, 4, 0, 1]
// LONG_AGO: the computer turned the Star at row 3, card 2 ten card turns
// before you turned the other one on your last turn.
const LONG_AGO = [2, 3, 9, 4, 5, 6, 7, 1, 2, 3, 4, 5, 0, 6]

/** The position after `cards`, with the last mismatch turned back. */
function at(cards: number[]): Game {
  return resolve(replay(newGame(PRACTICE, 2, 0), cards))
}

const first: Rng = () => 0

/** The computer's whole turn (both cards), for a position it is to move in. */
function computerTurn(game: Game, level: Difficulty, rng: Rng = first) {
  const a = chooseCard(game, level, rng)
  const b = chooseCard(turnCard(game, a), level, rng)
  return [a, b]
}

describe('memory', () => {
  it('very easy remembers nothing', () => {
    expect(memory(at(RECENT), 'very-easy').size).toBe(0)
  })

  it('easy remembers only the previous turn', () => {
    expect([...memory(at(RECENT), 'easy').keys()]).toEqual([0, 1])
  })

  it('medium remembers the last eight card turns', () => {
    const known = memory(at(LONG_AGO), 'medium')
    expect([...known.keys()].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ])
  })

  it('hard remembers everything still in play', () => {
    expect(memory(at(LONG_AGO), 'hard').has(9)).toBe(true)
  })

  it('every level remembers the card it turned this turn', () => {
    const game = turnCard(at(RECENT), 12)
    for (const { id } of DIFFICULTIES) {
      expect(memory(game, id).get(12)).toBe(PRACTICE[12])
    }
  })

  it('forgets claimed cards', () => {
    const game = replay(newGame(PRACTICE, 2), [0, 9])
    expect(memory(game, 'hard').size).toBe(0)
  })
})

describe('computer players', () => {
  it('very easy picks uniformly among face-down cards, ignoring memory', () => {
    // It saw your Star at row 1, card 1 and has just turned the other Star.
    const game = turnCard(at([0, 1]), 9)
    const down = faceDown(game)
    for (let k = 0; k < down.length; k++) {
      expect(chooseCard(game, 'very-easy', () => k / down.length)).toBe(down[k])
    }
  })

  it('easy matches a card it saw on the previous turn', () => {
    const game = turnCard(at([0, 1]), 9)
    expect(chooseCard(game, 'easy', first)).toBe(0)
  })

  it('easy forgets a pair revealed across two different turns', () => {
    const [a] = computerTurn(at(RECENT), 'easy')
    // It does not claim the Stars: it guesses among cards it doesn't know.
    expect(a).not.toBe(0)
    expect(memory(at(RECENT), 'easy').has(9)).toBe(false)
  })

  it('medium remembers the last four turns and claims that pair', () => {
    expect(computerTurn(at(RECENT), 'medium')).toEqual([0, 9])
  })

  it('hard remembers a pair seen long ago and claims it first', () => {
    expect(computerTurn(at(LONG_AGO), 'hard')).toEqual([0, 9])
  })

  it('medium has forgotten that older pair and guesses instead', () => {
    const [a, b] = computerTurn(at(LONG_AGO), 'medium')
    // Its guess is a card it doesn't remember (row 3 onwards), and the second
    // card is that guess's partner if it saw it recently.
    expect(a).toBeGreaterThanOrEqual(8)
    expect(PRACTICE[b]).toBe(PRACTICE[a])
  })

  it('claims the remembered pair nearest the top-left first', () => {
    // Hard has seen both Moons (1, 8) and both Stars (0, 9) without either
    // being claimed: the Stars hold the earliest card.
    const game = at([1, 9, 8, 0])
    expect(chooseCard(game, 'hard', first)).toBe(0)
  })

  it('never explores a card it already knows', () => {
    // It knows the Sun and Heart from your last turn, and has just turned a
    // Club whose partner it has never seen.
    const game = turnCard(at([2, 3]), 12)
    for (let seed = 0; seed < 50; seed++) {
      expect([2, 3, 12]).not.toContain(
        chooseCard(game, 'hard', seededRng(seed)),
      )
    }
  })

  it('only ever picks a card that can be turned', () => {
    for (let seed = 0; seed < 30; seed++) {
      const rng = seededRng(seed)
      for (const { id } of DIFFICULTIES) {
        const game = at(LONG_AGO)
        const a = chooseCard(game, id, rng)
        expect(turnCard(game, a)).not.toBe(game)
      }
    }
  })
})

/**
 * Plays a whole game between two levels and returns its end. Every move is
 * checked legal, and the loop is bounded so a bug fails rather than hangs.
 */
function playOut(
  size: 4 | 6,
  levels: [Difficulty, Difficulty],
  rng: Rng,
): Game {
  let game = newGame(deal(size, rng), 2, rng() < 0.5 ? 0 : 1)
  for (let step = 0; step < 10_000 && !isOver(game); step++) {
    if (game.pending) {
      game = resolve(game)
      continue
    }
    const next = turnCard(game, chooseCard(game, levels[game.turn], rng))
    expect(next).not.toBe(game)
    game = next
  }
  return game
}

describe('games between computers', () => {
  const levels = DIFFICULTIES.map((d) => d.id)

  it.each(levels.flatMap((a) => levels.map((b) => [a, b] as const)))(
    '%s vs %s always ends legally',
    (a, b) => {
      for (let seed = 0; seed < 5; seed++) {
        for (const size of [4, 6] as const) {
          const game = playOut(size, [a, b], seededRng(seed * 31 + size))
          expect(isOver(game)).toBe(true)
          expect(game.scores[0] + game.scores[1]).toBe((size * size) / 2)
        }
      }
    },
  )

  it('hard beats very easy far more often than not', () => {
    let hardWins = 0
    for (let seed = 0; seed < 60; seed++) {
      const result = outcome(playOut(4, ['very-easy', 'hard'], seededRng(seed)))
      if (result.kind === 'won' && result.winner === 1) hardWins += 1
    }
    expect(hardWins).toBeGreaterThan(40)
  })

  it('hard is strong but beatable: an equally careful player wins some', () => {
    const wins = [0, 0]
    for (let seed = 0; seed < 60; seed++) {
      const result = outcome(playOut(6, ['hard', 'hard'], seededRng(seed)))
      if (result.kind === 'won') wins[result.winner] += 1
    }
    expect(wins[0]).toBeGreaterThan(0)
    expect(wins[1]).toBeGreaterThan(0)
  })
})
