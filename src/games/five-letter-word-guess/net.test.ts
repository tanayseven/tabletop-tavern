import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { refusalFor, wordGuess, type BoardView } from './net'
import { ANSWERS, isGuessWord } from './words'

const rng = seededRng(1)

const board = (state: ReturnType<typeof wordGuess.init>, player: number) =>
  wordGuess.view(state, player).board as BoardView

/** The host's answer, read from its own state for the test's sake. */
function answerOf(state: ReturnType<typeof wordGuess.init>, index = 0) {
  return (state as unknown as { boards: { answer: string }[] }).boards[index]
    .answer
}

/** A real word that shares no letter with `answer`, so it scores nothing. */
function missWith(answer: string): string {
  return ANSWERS.find(
    (word) => ![...word].some((letter) => answer.includes(letter)),
  )!
}

const guess = (word: unknown) => ({ type: 'guess', word })

describe('wordGuess online', () => {
  it('offers race or co-op, then the rules', () => {
    expect(wordGuess.options?.map((option) => option.id)).toEqual([
      'mode',
      'rules',
    ])
  })

  it('gives every racer the same answer', () => {
    const state = wordGuess.init(4, rng, { mode: 'race', rules: 'standard' })
    const answers = [0, 1, 2, 3].map((i) => answerOf(state, i))
    expect(new Set(answers).size).toBe(1)
    expect(ANSWERS).toContain(answers[0])
  })

  it('never shows the answer on an unfinished board', () => {
    let state = wordGuess.init(2, rng, { mode: 'race', rules: 'standard' })
    const answer = answerOf(state)
    state = wordGuess.apply(state, 0, guess(missWith(answer)), rng)!
    for (const player of [0, 1, null]) {
      const view = wordGuess.view(state, player)
      expect(JSON.stringify(view)).not.toContain(answer)
      expect((view.board as BoardView).answer).toBeNull()
    }
  })

  it('refuses anything that is not a playable guess', () => {
    const state = wordGuess.init(1, rng, { mode: 'race', rules: 'standard' })
    for (const action of [
      null,
      'crane',
      { type: 'guess' },
      guess(5),
      guess('cran'),
      guess('CRANE'),
      guess('crane!'),
      guess('zzzzz'),
      { type: 'type', word: 'crane' },
    ]) {
      expect(wordGuess.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('holds Strict rules on the host too', () => {
    // The first seed whose answer has a neighbour differing in its first
    // letter: guessing that keeps four letters in place.
    let state = wordGuess.init(1, rng, { mode: 'race', rules: 'strict' })
    let near: string | undefined
    for (let seed = 0; !near; seed++) {
      state = wordGuess.init(1, seededRng(seed), {
        mode: 'race',
        rules: 'strict',
      })
      const answer = answerOf(state)
      near = ANSWERS.find(
        (word) => word !== answer && word.slice(1) === answer.slice(1),
      )
    }
    state = wordGuess.apply(state, 0, guess(near), rng)!
    const drop = missWith(answerOf(state))
    expect(refusalFor(board(state, 0), drop)).toMatch(/^Strict rules/)
    expect(wordGuess.apply(state, 0, guess(drop), rng)).toBeNull()
  })

  it('says why a guess would be refused, without the answer', () => {
    const state = wordGuess.init(1, rng, { mode: 'race', rules: 'standard' })
    expect(refusalFor(board(state, 0), 'cra')).toMatch(/^Not enough letters/)
    expect(refusalFor(board(state, 0), 'zzzzz')).toMatch(/not in the word list/)
    expect(refusalFor(board(state, 0), 'crane')).toBeNull()
  })

  it('measures progress by the most letters in the right place', () => {
    let state = wordGuess.init(2, rng, { mode: 'race', rules: 'standard' })
    const answer = answerOf(state)
    expect(wordGuess.view(state, 0).standings[0].progress).toBe(0)
    const twoRight = ANSWERS.find(
      (word) =>
        [...word].filter((letter, i) => letter === answer[i]).length === 2,
    )!
    state = wordGuess.apply(state, 0, guess(twoRight), rng)!
    const standings = wordGuess.view(state, 0).standings
    expect(standings[0].progress).toBeCloseTo(2 / 5)
    expect(standings[1].progress).toBe(0)
  })

  it('wins on the answer, and shows it then', () => {
    let state = wordGuess.init(2, rng, { mode: 'race', rules: 'standard' })
    const answer = answerOf(state)
    state = wordGuess.apply(state, 1, guess(answer), rng)!
    const view = wordGuess.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      result: 'won',
      place: 1,
      progress: 1,
    })
    expect((view.board as BoardView).answer).toBe(answer)
    // The other racer's board is still a secret to them.
    expect((wordGuess.view(state, 0).board as BoardView).answer).toBeNull()
    expect(wordGuess.toAct(state)).toEqual([0])
  })

  it('loses after six misses, and shows the answer then', () => {
    let state = wordGuess.init(1, rng, { mode: 'race', rules: 'standard' })
    const answer = answerOf(state)
    const miss = missWith(answer)
    expect(isGuessWord(miss)).toBe(true)
    for (let i = 0; i < 6; i++)
      state = wordGuess.apply(state, 0, guess(miss), rng)!
    const view = wordGuess.view(state, 0)
    expect(view.standings[0].result).toBe('lost')
    expect(view.over).toBe(true)
    expect((view.board as BoardView).answer).toBe(answer)
    expect(wordGuess.apply(state, 0, guess(answer), rng)).toBeNull()
  })

  it('shares one board in co-op, so anyone’s guess counts for all', () => {
    let state = wordGuess.init(3, rng, { mode: 'coop', rules: 'standard' })
    const answer = answerOf(state)
    state = wordGuess.apply(state, 2, guess(missWith(answer)), rng)!
    expect(board(state, 0).guesses).toHaveLength(1)
    state = wordGuess.apply(state, 0, guess(answer), rng)!
    const view = wordGuess.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
  })

  it('keeps views serialisable', () => {
    const state = wordGuess.init(2, rng, { mode: 'race', rules: 'standard' })
    const view = wordGuess.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
