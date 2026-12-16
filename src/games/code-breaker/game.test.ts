import { describe, expect, it } from 'vitest'
import type { Code, Colour } from './code'
import {
  canSubmit,
  colourForKey,
  deleteLast,
  describeRow,
  emptySlot,
  gameWithCode,
  newGame,
  press,
  slotsLeft,
  status,
  statusText,
  submit,
  type Game,
} from './game'

function enter(game: Game, ...colours: Colour[]): Game {
  return colours.reduce(press, game)
}

function guess(game: Game, code: Code): Game {
  return submit(enter(game, ...code))
}

/** Uses up `n` wrong guesses. */
function miss(game: Game, n: number, wrong: Code = [5, 6, 5, 6]): Game {
  for (let i = 0; i < n; i++) game = guess(game, wrong)
  return game
}

describe('a new game', () => {
  it('hides a code and starts at guess 1 with an empty board', () => {
    const game = newGame('medium', () => 0.5)
    expect(game.code).toHaveLength(4)
    expect(game.rows).toEqual([])
    expect(game.current).toEqual([null, null, null, null])
    expect(status(game)).toEqual({ kind: 'playing' })
    expect(statusText(game)).toBe('Guess 1 of 10 — 4 slots to fill')
  })

  it('uses five slots, eight colours and twelve guesses on Hard', () => {
    const game = newGame('hard', () => 0.5)
    expect(game.code).toHaveLength(5)
    expect(game.current).toHaveLength(5)
    expect(game.preset.colours).toBe(8)
    expect(statusText(game)).toBe('Guess 1 of 12 — 5 slots to fill')
  })

  it('gives the same code for the same rng', () => {
    let a = 0.1
    let b = 0.1
    const next = (x: number) => (x * 7.3 + 0.17) % 1
    const first = newGame('hard', () => (a = next(a)))
    const second = newGame('hard', () => (b = next(b)))
    expect(first.code).toEqual(second.code)
  })
})

describe('entering a guess', () => {
  const game = gameWithCode('medium', [1, 2, 3, 4])

  it('fills the leftmost empty slot', () => {
    let g = enter(game, 3, 4, 6)
    g = emptySlot(g, 1)
    g = press(g, 5)
    expect(g.current).toEqual([3, 5, 6, null])
    expect(statusText(g)).toBe('Guess 1 of 10 — 1 slot to fill')
  })

  it('empties a pressed slot and leaves the others where they are', () => {
    const g = emptySlot(enter(game, 3, 4, 6, 1), 1)
    expect(g.current).toEqual([3, null, 6, 1])
    expect(canSubmit(g)).toBe(false)
    expect(slotsLeft(g)).toBe(1)
  })

  it('does nothing when emptying an empty slot', () => {
    expect(emptySlot(game, 2)).toBe(game)
  })

  it('deletes the rightmost filled slot, then does nothing', () => {
    let g = enter(game, 3, 6)
    g = deleteLast(g)
    expect(g.current).toEqual([3, null, null, null])
    g = deleteLast(g)
    expect(g.current).toEqual([null, null, null, null])
    expect(deleteLast(g)).toBe(g)
    expect(statusText(g)).toBe('Guess 1 of 10 — 4 slots to fill')
  })

  it('deletes the rightmost filled slot even across a gap', () => {
    const g = deleteLast(emptySlot(enter(game, 1, 2, 3), 2))
    expect(g.current).toEqual([1, null, null, null])
  })

  it('refuses to submit until every slot is filled', () => {
    const three = enter(game, 1, 2, 3)
    expect(canSubmit(three)).toBe(false)
    expect(submit(three)).toBe(three)

    const four = press(three, 6)
    expect(canSubmit(four)).toBe(true)
    const after = submit(four)
    expect(after.rows).toEqual([
      { guess: [1, 2, 3, 6], feedback: { right: 3, wrong: 0 } },
    ])
    expect(statusText(after)).toBe('Guess 2 of 10 — 4 slots to fill')
  })

  it('ignores colours once the row is full', () => {
    const full = enter(game, 6, 5, 6, 5)
    expect(press(full, 1)).toBe(full)
    expect(statusText(full)).toBe('Guess 1 of 10 — ready to submit')
  })

  it('ignores colours the preset does not have', () => {
    expect(press(game, 7)).toBe(game)
    expect(press(game, 0)).toBe(game)
  })

  it('accepts a guess that repeats colours, even on Easy', () => {
    const easy = gameWithCode('easy', [1, 2, 3, 4])
    const after = guess(easy, [1, 1, 1, 1])
    expect(after.rows[0].feedback).toEqual({ right: 1, wrong: 0 })
    expect(statusText(after)).toBe('Guess 2 of 10 — 4 slots to fill')
  })

  it('never changes a submitted row', () => {
    const after = guess(game, [5, 6, 5, 6])
    const row = after.rows[0]
    const later = deleteLast(emptySlot(press(after, 1), 0))
    expect(later.rows[0]).toBe(row)
    expect(later.rows[0].guess).toEqual([5, 6, 5, 6])
  })

  it('allows repeating an earlier guess, which just uses a guess', () => {
    const after = guess(guess(game, [5, 6, 5, 6]), [5, 6, 5, 6])
    expect(after.rows).toHaveLength(2)
  })
})

describe('winning and losing', () => {
  const game = gameWithCode('medium', [1, 2, 3, 4])

  it('wins when the code is cracked', () => {
    const after = guess(game, [1, 2, 3, 4])
    expect(status(after)).toEqual({ kind: 'won', guesses: 1 })
    expect(statusText(after)).toBe('Code cracked in 1 guess!')
  })

  it('counts guesses in the win message', () => {
    const after = guess(miss(game, 3), [1, 2, 3, 4])
    expect(statusText(after)).toBe('Code cracked in 4 guesses!')
  })

  it('a correct last guess is a win, not a loss', () => {
    const after = guess(miss(game, 9), [1, 2, 3, 4])
    expect(status(after)).toEqual({ kind: 'won', guesses: 10 })
  })

  it('a wrong last guess loses and reveals the code', () => {
    const nine = miss(game, 9)
    expect(status(nine).kind).toBe('playing')
    const after = miss(nine, 1)
    expect(status(after)).toEqual({ kind: 'lost' })
    expect(statusText(after)).toBe('Out of guesses — the code was 1 2 3 4.')
  })

  it('allows twelve guesses on Hard', () => {
    const hard = gameWithCode('hard', [1, 2, 3, 4, 5])
    const eleven = miss(hard, 11, [8, 8, 8, 8, 8])
    expect(statusText(eleven)).toBe('Guess 12 of 12 — 5 slots to fill')
    expect(status(guess(eleven, [1, 2, 3, 4, 5])).kind).toBe('won')
    expect(status(miss(eleven, 1, [8, 8, 8, 8, 8])).kind).toBe('lost')
  })

  it('accepts nothing once the game ends', () => {
    const won = guess(game, [1, 2, 3, 4])
    expect(press(won, 1)).toBe(won)
    expect(deleteLast(won)).toBe(won)
    expect(emptySlot(won, 0)).toBe(won)
    expect(submit(won)).toBe(won)

    const lost = miss(game, 10)
    expect(press(lost, 1)).toBe(lost)
    expect(canSubmit(lost)).toBe(false)
  })
})

describe('describeRow', () => {
  it('reads a guess and its feedback as text', () => {
    expect(
      describeRow({ guess: [5, 5, 6, 1], feedback: { right: 2, wrong: 0 } }, 3),
    ).toBe('Guess 3: 5 5 6 1 — 2 right place, 0 wrong place')
  })
})

describe('colourForKey', () => {
  it('maps the number keys the preset has, and nothing else', () => {
    const medium = gameWithCode('medium', [1, 2, 3, 4])
    expect(colourForKey(medium, '1')).toBe(1)
    expect(colourForKey(medium, '6')).toBe(6)
    expect(colourForKey(medium, '7')).toBeNull()
    expect(colourForKey(medium, '0')).toBeNull()
    expect(colourForKey(medium, 'a')).toBeNull()

    const hard = gameWithCode('hard', [1, 2, 3, 4, 5])
    expect(colourForKey(hard, '8')).toBe(8)
    expect(colourForKey(hard, '9')).toBeNull()
  })
})
