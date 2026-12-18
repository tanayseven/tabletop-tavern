import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { score } from './code'
import { codeBreaker } from './net'

type State = ReturnType<typeof codeBreaker.init>

/** The host's copy of a board's code, which no view carries while playing. */
const codeOf = (state: State, board: number): number[] => [
  ...(state as unknown as { boards: { code: number[] }[] }).boards[board].code,
]

const guess = (g: number[]) => ({ type: 'guess', guess: g })

/** A legal guess that scores no right-place pegs against `code`. */
function miss(code: number[], colours: number): number[] {
  return code.map((c) => (c % colours) + 1)
}

describe('Code Breaker online', () => {
  it('offers race and co-op, then the three difficulties', () => {
    expect(codeBreaker.options?.map((o) => o.id)).toEqual([
      'mode',
      'difficulty',
    ])
    expect(codeBreaker.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same code, dealt from the host’s rng', () => {
    const a = codeBreaker.init(3, seededRng(1), { mode: 'race' })
    expect(codeOf(a, 0)).toEqual(codeOf(a, 1))
    expect(codeOf(a, 1)).toEqual(codeOf(a, 2))
    const b = codeBreaker.init(3, seededRng(1), { mode: 'race' })
    expect(codeOf(b, 0)).toEqual(codeOf(a, 0))
  })

  it('uses the chosen difficulty', () => {
    const state = codeBreaker.init(1, seededRng(3), {
      mode: 'race',
      difficulty: 'hard',
    })
    const board = codeBreaker.view(state, 0).board
    expect(board.preset.pegs).toBe(5)
    expect(board.preset.colours).toBe(8)
  })

  it('scores a whole guess and refuses anything malformed', () => {
    const rng = seededRng(5)
    const state = codeBreaker.init(1, rng, { mode: 'race' })
    for (const bad of [
      null,
      'guess',
      { type: 'guess' },
      guess([1, 2, 3]),
      guess([1, 2, 3, 4, 5]),
      guess([0, 1, 2, 3]),
      guess([1, 2, 3, 7]),
      guess([1.5, 2, 3, 4]),
      { type: 'guess', guess: ['1', 2, 3, 4] },
      { type: 'press', colour: 1 },
    ]) {
      expect(codeBreaker.apply(state, 0, bad, rng)).toBeNull()
    }
    // Repeats are allowed in a guess, even on Easy.
    const next = codeBreaker.apply(state, 0, guess([1, 1, 1, 1]), rng)!
    const rows = codeBreaker.view(next, 0).board.rows
    expect(rows).toHaveLength(1)
    expect(rows[0].feedback).toEqual(score(codeOf(state, 0), [1, 1, 1, 1]))
  })

  it('measures progress by the best right-place count, and wins', () => {
    const rng = seededRng(9)
    let state = codeBreaker.init(2, rng, { mode: 'race' })
    const code = codeOf(state, 0)
    const half = [code[0], code[1], ...miss(code, 6).slice(2)]
    state = codeBreaker.apply(state, 0, guess(half), rng)!
    const right = score(code, half).right
    expect(codeBreaker.view(state, 0).standings[0].progress).toBe(right / 4)
    expect(codeBreaker.view(state, 0).standings[1].progress).toBe(0)

    state = codeBreaker.apply(state, 1, guess(code), rng)!
    const view = codeBreaker.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      result: 'won',
      place: 1,
      progress: 1,
    })
    expect(view.board.code).toEqual(code)
    expect(codeBreaker.toAct(state)).toEqual([0])
  })

  it('loses when the guesses run out, and then shows the code', () => {
    const rng = seededRng(11)
    let state = codeBreaker.init(1, rng, { mode: 'race' })
    const code = codeOf(state, 0)
    for (let i = 0; i < 10; i++) {
      state = codeBreaker.apply(state, 0, guess(miss(code, 6)), rng)!
    }
    const view = codeBreaker.view(state, 0)
    expect(view.standings[0].result).toBe('lost')
    expect(view.over).toBe(true)
    expect(view.board.code).toEqual(code)
    expect(codeBreaker.apply(state, 0, guess(code), rng)).toBeNull()
  })

  it('shares one board in co-op', () => {
    const rng = seededRng(13)
    let state = codeBreaker.init(2, rng, { mode: 'coop' })
    const code = codeOf(state, 0)
    state = codeBreaker.apply(state, 0, guess(miss(code, 6)), rng)!
    state = codeBreaker.apply(state, 1, guess(code), rng)!
    for (const player of [0, 1]) {
      const view = codeBreaker.view(state, player)
      expect(view.board.rows).toHaveLength(2)
      expect(view.standings[0].result).toBe('won')
    }
    expect(codeBreaker.view(state, 0).over).toBe(true)
  })

  it('never sends the code to an unfinished board', () => {
    const rng = seededRng(17)
    let state = codeBreaker.init(2, rng, { mode: 'race' })
    const code = codeOf(state, 0)
    state = codeBreaker.apply(state, 0, guess(code), rng)!
    const unfinished = codeBreaker.view(state, 1)
    expect(unfinished.board.code).toBeNull()
    expect(JSON.stringify(unfinished)).not.toContain(`"code":[`)
    const coop = codeBreaker.init(2, rng, { mode: 'coop' })
    expect(JSON.stringify(codeBreaker.view(coop, null))).not.toContain(
      `"code":[`,
    )
    // Views cross the wire as JSON.
    expect(JSON.parse(JSON.stringify(unfinished))).toEqual(unfinished)
  })
})
