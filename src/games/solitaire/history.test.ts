import { describe, expect, it } from 'vitest'
import { cardFromCode, withFace } from './cards'
import { gameOf } from './game'
import { changeOf } from './history'
import {
  clickColumn,
  clickFoundation,
  clickStock,
  clickWaste,
  newTable,
  undo,
  type Table,
} from './table'

const up = cardFromCode
const down = (code: string) => withFace(cardFromCode(code), false)

function table(draw: 1 | 3 = 1): Table {
  return newTable(
    gameOf({
      draw,
      stock: [down('9C'), down('AS'), down('4D')],
      tableau: [[down('QH'), up('7C'), up('6D')], [up('8H')], [up('AH')]],
    }),
  )
}

const text = (from: Table, to: Table) => changeOf(from, to)?.text

describe('Solitaire history', () => {
  it('names the cards moved, where they went and what turned up', () => {
    const from = table()
    const to = clickColumn(clickColumn(from, 0, 1), 1, 0)
    expect(changeOf(from, to)).toEqual({
      kind: 'move',
      text: '7 of clubs and 1 more to column 2. Turned up Queen of hearts',
    })
    expect(changeOf(to, undo(to))).toEqual({
      kind: 'undo',
      text: 'Took back: 7 of clubs and 1 more to column 2',
    })
  })

  it('logs draws, turning the waste over, and the foundation', () => {
    let at = table()
    let next = clickStock(at)
    expect(text(at, next)).toBe('Drew 4 of diamonds')
    at = next
    next = clickStock(at)
    expect(text(at, next)).toBe('Drew Ace of spades')
    const home = clickFoundation(clickWaste(next), 0)
    expect(text(next, home)).toBe('Ace of spades to its foundation')
    at = clickStock(home)
    expect(text(at, clickStock(at))).toBe('Turned the waste over')
  })

  it('names all three cards of a Draw Three', () => {
    const at = table(3)
    expect(text(at, clickStock(at))).toBe(
      'Drew 4 of diamonds, Ace of spades, 9 of clubs',
    )
  })

  it('has nothing to log for a selection or a refusal', () => {
    const at = table()
    const selected = clickColumn(at, 2, 0)
    expect(changeOf(at, selected)).toBeNull()
    expect(changeOf(selected, clickColumn(selected, 1, 0))).toBeNull()
  })
})
