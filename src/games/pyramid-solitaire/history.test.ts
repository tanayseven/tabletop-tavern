import { describe, expect, it } from 'vitest'
import { clean, hopeless, oneHope } from './fixtures'
import { dealFrom } from './game'
import { changeOf, endText } from './history'
import { clickCard, clickStock, newTable, undo } from './table'

describe('Pyramid Solitaire history', () => {
  it('names the cards removed, once they go', () => {
    const start = newTable(dealFrom(clean(), 'standard'))
    const picked = clickCard(start, 21)
    expect(changeOf(start, picked)).toBeNull()
    const gone = clickCard(picked, 22)
    expect(changeOf(picked, gone)).toEqual({
      kind: 'move',
      text: 'Removed A♠ and Q♠',
    })
    expect(changeOf(gone, undo(gone))).toEqual({
      kind: 'undo',
      text: 'Took back: Removed A♠ and Q♠',
    })
    expect(changeOf(start, clickCard(start, 27))?.text).toBe('Removed K♣')
  })

  it('names a pair with the waste, the cards turned and a new pass', () => {
    let at = newTable(dealFrom(clean(), 'standard'))
    let next = clickStock(at)
    expect(changeOf(at, next)?.text).toBe('Turned 10♦')
    at = clickCard(next, 25)
    next = clickCard(at, 'waste')
    expect(changeOf(at, next)?.text).toBe('Removed 3♥ and 10♦')
    at = next
    while (at.game.stock.length > 0) at = clickStock(at)
    expect(changeOf(at, clickStock(at))?.text).toBe(
      'Turned the waste back over for pass 2',
    )
  })

  it('says how it ended', () => {
    expect(endText(dealFrom(oneHope(), 'strict'))).toBeNull()
    expect(endText(dealFrom(hopeless(), 'strict'))).toMatch(
      /^No moves left: 28 cards still in the pyramid$|^null$/,
    )
    const won = {
      ...dealFrom(clean(), 'strict'),
      pyramid: Array(28).fill(null),
    }
    expect(endText(won)).toBe('Pyramid cleared: you win')
  })
})
