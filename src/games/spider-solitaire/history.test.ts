import { describe, expect, it } from 'vitest'
import { fillerRow, fullRun, layout } from './fixtures'
import { changeOf } from './history'
import {
  clickCard,
  clickEmpty,
  clickStock,
  newTable,
  undo,
  type Table,
} from './table'

const table = (spec: Parameters<typeof layout>[0]) => newTable(layout(spec))

function check(from: Table, to: Table, text: string, taken: string) {
  expect(changeOf(from, to)).toEqual({ kind: 'move', text })
  expect(changeOf(to, undo(to))).toEqual({
    kind: 'undo',
    text: `Took back: ${taken}`,
  })
}

describe('Spider Solitaire history', () => {
  it('names the cards moved and what turned up, but not on the way back', () => {
    const start = table({ cols: [['-3S', '8H', '7H'], ['9H']] })
    const picked = clickCard(start, 0, 1)
    expect(changeOf(start, picked)).toBeNull()
    check(
      picked,
      clickCard(picked, 1, 0),
      '8 of hearts and 1 more to column 2. Turned up 3 of spades',
      '8 of hearts and 1 more to column 2',
    )
  })

  it('names a move that finishes a run', () => {
    const run = fullRun('S')
    const start = table({ cols: [run.slice(0, 11), run.slice(11), ['5H']] })
    const picked = clickCard(start, 1, 0)
    check(
      picked,
      clickCard(picked, 0, 10),
      '2 of spades and 1 more to column 1. Run of spades complete, 1 of 8',
      '2 of spades and 1 more to column 1',
    )
  })

  it('follows a King into an empty column', () => {
    const start = table({ cols: [['4H', 'KS'], []] })
    const picked = clickCard(start, 0, 1)
    check(
      picked,
      clickEmpty(picked, 1),
      'King of spades to column 2',
      'King of spades to column 2',
    )
  })

  it('logs a deal as one entry, without naming what is still face down', () => {
    const start = table({
      cols: fillerRow('9S').map((code) => [code]),
      stock: [...fillerRow('2S'), ...fillerRow('4S')],
    })
    check(start, clickStock(start), 'Dealt a row of ten', 'Dealt a row of ten')
  })
})
