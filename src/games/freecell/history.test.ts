import { describe, expect, it } from 'vitest'
import { fixedDeal, orderedDeal } from './fixtures'
import { changeOf, dealText } from './history'
import { clickCell, clickColumn, newTable, setAuto, undo } from './table'
import type { Table } from './table'

const foot = (table: Table, column: number) =>
  table.game.columns[column].length - 1

/** A♦ goes up at the deal; moving 9♣ onto 10♥ then uncovers 2♦. */
const AUTO_2D = { 0: ['2D', '9C'], 1: ['10H'], 2: ['AD'] }

function select(table: Table, column: number): Table {
  return clickColumn(table, column, foot(table, column))
}

describe('FreeCell history', () => {
  it('names the move and what it sent up, once each', () => {
    const start = newTable(fixedDeal(AUTO_2D))
    expect(dealText(start)).toBe('A♦ went up on its own')
    const picked = select(start, 0)
    expect(changeOf(start, picked)).toBeNull()
    const moved = clickColumn(picked, 1, foot(picked, 1))
    expect(changeOf(picked, moved)).toEqual({
      kind: 'move',
      text: '9♣ to column 2. 2♦ went up on its own',
    })
    expect(changeOf(moved, undo(moved))).toEqual({
      kind: 'undo',
      text: 'Took back: 9♣ to column 2. 2♦ went up on its own',
    })
  })

  it('names the free cell, the foundation and the first card of a run', () => {
    const start = newTable(
      fixedDeal({ 0: ['10S', '9H'], 1: ['JD'], 2: ['AS'] }),
      { auto: false },
    )
    const picked = select(start, 0)
    const celled = clickCell(picked, 1)
    expect(changeOf(picked, celled)?.text).toBe('9♥ to free cell 2')
    const ace = select(start, 2)
    const up = clickColumn(ace, 2, foot(ace, 2))
    expect(changeOf(ace, up)?.text).toBe('A♠ to its foundation')
    const run = clickColumn(start, 0, foot(start, 0) - 1)
    const moved = clickColumn(run, 1, foot(run, 1))
    expect(changeOf(run, moved)?.text).toBe('10♠ and 1 more to column 2')
  })

  it('logs what switching auto-move on sends up, as one entry', () => {
    const off = newTable(orderedDeal(), { auto: false })
    expect(dealText(off)).toBe('')
    const text = changeOf(off, setAuto(off, true))?.text
    expect(text).toMatch(/^A\S and \d+ more went up on their own$/)
    const plain = newTable(fixedDeal({}), { auto: false })
    expect(changeOf(plain, setAuto(plain, true))).toBeNull()
  })
})
