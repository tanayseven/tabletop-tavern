import { describe, expect, it } from 'vitest'
import { guessText } from './history'

describe('guessText', () => {
  it('gives the guess by its numbers, with its feedback', () => {
    expect(
      guessText({ guess: [1, 2, 3, 4], feedback: { right: 1, wrong: 2 } }),
    ).toBe('1 2 3 4: 1 right place, 2 wrong place')
  })
})
