import { describe, expect, it } from 'vitest'
import { at, label } from './fixtures'
import { holeTowards } from './focus'

function from(start: string, ...keys: Parameters<typeof holeTowards>[1][]) {
  return label(keys.reduce((index, key) => holeTowards(index, key), at(start)))
}

describe('arrow-key focus', () => {
  it('follows the row with Left and Right', () => {
    expect(from('9-5', 'ArrowRight')).toBe('9-6')
    expect(from('9-5', 'ArrowLeft')).toBe('9-4')
  })

  it('stays put at the end of a row and at the tips', () => {
    expect(from('9-1', 'ArrowLeft')).toBe('9-1')
    expect(from('1-1', 'ArrowUp')).toBe('1-1')
    expect(from('17-1', 'ArrowDown')).toBe('17-1')
  })

  it('goes to a diagonal neighbour with Up and Down', () => {
    expect(from('9-5', 'ArrowUp')).toBe('8-6')
    expect(from('9-5', 'ArrowDown')).toBe('10-5')
  })

  it('comes back where it started after Up then Down', () => {
    for (const start of ['9-5', '12-3', '6-9', '14-2']) {
      expect(from(start, 'ArrowUp', 'ArrowDown')).toBe(start)
    }
  })
})
