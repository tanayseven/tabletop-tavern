import { describe, expect, it } from 'vitest'
import { FLEET, parseCell, SHIP_TYPES } from './fleet'
import type { Shot } from './game'
import { shotEntry } from './history'

const shot = (change: Partial<Shot>): Shot => ({
  shooter: 0,
  cell: parseCell('B4'),
  kind: 'miss',
  sunk: null,
  ...change,
})

describe('Sea Battle history', () => {
  it('gives the cell and what was called out', () => {
    expect(shotEntry(shot({}))).toBe('B4: miss')
    expect(shotEntry(shot({ kind: 'hit' }))).toBe('B4: hit')
  })

  it('names a ship only once it has sunk', () => {
    const sunk = FLEET[0]
    const text = `B4: sank a ${SHIP_TYPES[sunk].name}`
    expect(shotEntry(shot({ kind: 'sunk', sunk }))).toBe(text)
    expect(shotEntry(shot({ kind: 'won', sunk }))).toBe(text)
  })
})
