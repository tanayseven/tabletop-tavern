import { describe, expect, it } from 'vitest'
import { markGuess } from './game'
import { guessText } from './history'

const guess = (word: string, answer: string) =>
  guessText({ word, marks: markGuess(word, answer) })

describe('guessText', () => {
  it('counts the letters each guess found', () => {
    expect(guess('plant', 'pearl')).toBe('PLANT: 2 right place, 1 elsewhere')
    expect(guess('plant', 'plant')).toBe('PLANT: 5 right place')
    expect(guess('plant', 'video')).toBe('PLANT: no letters found')
  })
})
