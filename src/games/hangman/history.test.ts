import { describe, expect, it } from 'vitest'
import { guess, newRound } from './game'
import { describeGuess } from './history'

const said = (letter: string) =>
  describeGuess(guess(newRound('BANANA', null), letter), letter)

describe('Hangman history', () => {
  it('counts what a letter filled in, and never gives the word', () => {
    expect(said('B')).toBe('B: 1 letter filled in')
    expect(said('A')).toBe('A: 3 letters filled in')
    expect(said('Z')).toBe('Z: not in the word')
  })
})
