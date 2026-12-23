import { describe, expect, it } from 'vitest'
import { drop, emptyGame } from './game'
import { changesBetween } from './history'

function lastOf(columns: readonly number[]) {
  let before = emptyGame()
  let after = before
  for (const column of columns) {
    before = after
    after = drop(before, column - 1)
  }
  return changesBetween(before, after)
}

describe('four in a row history', () => {
  it('names the column as the board does', () => {
    expect(lastOf([4])).toEqual([
      { side: 'solid', kind: 'move', text: 'Column 4' },
    ])
    expect(lastOf([4, 7])).toEqual([
      { side: 'ring', kind: 'move', text: 'Column 7' },
    ])
  })

  it('adds the result', () => {
    expect(lastOf([1, 1, 2, 2, 3, 3, 4]).at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'Solid wins, four in a row',
    })
  })

  it('says nothing about a full column', () => {
    expect(lastOf([1, 1, 1, 1, 1, 1, 1])).toEqual([])
  })
})
