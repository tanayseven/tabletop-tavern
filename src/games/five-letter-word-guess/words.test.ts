import { describe, expect, it } from 'vitest'
import { ANSWERS, GUESS_COUNT, GUESS_ONLY, isGuessWord } from './words'

describe('the word lists', () => {
  it('holds only five lower-case letters per answer', () => {
    for (const word of ANSWERS) expect(word).toMatch(/^[a-z]{5}$/)
  })

  it('holds only five lower-case letters per guess-only word', () => {
    for (const word of GUESS_ONLY) expect(word).toMatch(/^[a-z]{5}$/)
  })

  it('never lists an answer among the guess-only words', () => {
    const answers = new Set(ANSWERS)
    expect(GUESS_ONLY.filter((word) => answers.has(word))).toEqual([])
  })

  it('puts every answer on the guess list', () => {
    for (const word of ANSWERS) expect(isGuessWord(word)).toBe(true)
  })

  it('lists each answer once', () => {
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length)
  })

  it('has more guesses than answers', () => {
    expect(GUESS_COUNT).toBeGreaterThan(ANSWERS.length)
  })

  it('carries every word the design doc test cases use', () => {
    for (const word of [
      'plant',
      'blast',
      'talon',
      'choir',
      'stair',
      'total',
      'treat',
      'lever',
      'earth',
      'eerie',
      'blunt',
      'grant',
    ]) {
      expect(isGuessWord(word)).toBe(true)
    }
  })

  it('is looked up in lower case', () => {
    expect(isGuessWord('PLANT')).toBe(false)
    expect(isGuessWord('qzxvw')).toBe(false)
  })
})
