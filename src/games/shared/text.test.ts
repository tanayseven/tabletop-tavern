import { describe, expect, it } from 'vitest'
import { plural } from './text'

describe('plural', () => {
  it('counts one in the singular and anything else in the plural', () => {
    expect(plural(1, 'dart')).toBe('1 dart')
    expect(plural(0, 'dart')).toBe('0 darts')
    expect(plural(3, 'dart')).toBe('3 darts')
  })

  it('takes an irregular plural', () => {
    expect(plural(2, 'match', 'matches')).toBe('2 matches')
    expect(plural(1, 'match', 'matches')).toBe('1 match')
  })
})
