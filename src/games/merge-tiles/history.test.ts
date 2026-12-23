import { describe, expect, it } from 'vitest'
import { gameOf, move, newGame } from './game'
import { outcomeText, slideText } from './history'

describe('Merge Tiles history', () => {
  it('names the slide and what it gained', () => {
    const cells = Array<number | null>(16).fill(null)
    cells[0] = cells[1] = 4
    const after = move(gameOf(cells), 'left', () => 0)
    expect(slideText(after)).toBe('Slid left, +8')
    expect(outcomeText(after)).toBeNull()
    expect(slideText(move(after, 'down', () => 0))).toMatch(/^Slid down/)
  })

  it('says when 2048 is made, and has nothing to say of a fresh game', () => {
    const cells = Array<number | null>(16).fill(null)
    cells[0] = cells[1] = 1024
    expect(outcomeText(move(gameOf(cells), 'left', () => 0))).toBe('Made 2048')
    expect(slideText(newGame(() => 0))).toBe('')
  })
})
