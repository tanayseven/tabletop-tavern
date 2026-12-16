import { describe, expect, it } from 'vitest'
import { cardId } from './cards'
import { cardAt, dealFrom, isAvailable, outcome, type Ref } from './game'
import { clean, CLEAR_ALL_BUT_TOP, oneHope, hopeless } from './fixtures'
import {
  canUndo,
  clickCard,
  clickStock,
  IDLE_PROMPT,
  isSelected,
  newTable,
  passText,
  replay,
  statusText,
  undo,
  type Table,
} from './table'

/** Clicks in the doc's notation: a position, `W` for the waste, `S` the stock. */
function click(table: Table, ...clicks: (number | 'W' | 'S')[]): Table {
  for (const c of clicks) {
    table =
      c === 'S' ? clickStock(table) : clickCard(table, c === 'W' ? 'waste' : c)
  }
  return table
}

const cleanTable = (passes: 'standard' | 'strict' = 'standard') =>
  newTable(dealFrom(clean(), passes))

const top = (table: Table, ref: Ref) => {
  const card = cardAt(table.game, ref)
  return card ? cardId(card) : null
}

describe('selecting', () => {
  it('starts with nothing selected and the idle prompt', () => {
    const table = cleanTable()
    expect(table.selected).toBeNull()
    expect(statusText(table)).toBe(IDLE_PROMPT)
  })

  it('selects an available card and names it with its partner', () => {
    const table = click(cleanTable(), 23) // 2♠
    expect(isSelected(table, 23)).toBe(true)
    expect(statusText(table)).toBe(
      '2♠ selected — pick a card that makes 13 with it (a J).',
    )
    expect(table.history).toEqual([])
  })

  it('removes a pair that totals 13', () => {
    const table = click(cleanTable(), 21, 22)
    expect(table.game.pyramid[21]).toBeNull()
    expect(table.game.pyramid[22]).toBeNull()
    expect(table.selected).toBeNull()
    expect(statusText(table)).toBe('Removed the A♠ and the Q♠.')
  })

  it('removes a King with one click, selection or not', () => {
    const alone = click(cleanTable(), 27)
    expect(alone.game.pyramid[27]).toBeNull()
    expect(statusText(alone)).toBe('Removed the K♣ on its own.')

    const withSelection = click(cleanTable(), 21, 27)
    expect(withSelection.game.pyramid[27]).toBeNull()
    expect(withSelection.game.pyramid[21]).not.toBeNull()
    expect(withSelection.selected).toBeNull()
  })

  it('moves the selection when two cards do not total 13', () => {
    const table = click(cleanTable(), 21, 23) // A♠ then 2♠
    expect(table.game.pyramid[21]).not.toBeNull()
    expect(table.game.pyramid[23]).not.toBeNull()
    expect(isSelected(table, 23)).toBe(true)
    expect(statusText(table)).toBe(
      'A♠ and 2♠ make 3, not 13. 2♠ selected instead.',
    )
  })

  it('clears the selection when the selected card is clicked again', () => {
    const table = click(cleanTable(), 21, 21)
    expect(table.selected).toBeNull()
    expect(statusText(table)).toBe('Selection cleared.')
  })

  it('refuses a covered card, says why, and keeps the selection', () => {
    const table = click(cleanTable(), 21, 16) // A♠, then the covered 9♥
    expect(isSelected(table, 21)).toBe(true)
    expect(statusText(table)).toBe(
      'The 9♥ is covered — remove both cards on top of it first.',
    )
    expect(table.history).toEqual([])
  })

  it('makes a card selectable once both its covers are gone', () => {
    const table = click(cleanTable(), 21, 22, 15)
    expect(isSelected(table, 15)).toBe(true)
  })

  it('ignores a click on a removed card', () => {
    const table = click(cleanTable(), 21, 22)
    expect(click(table, 21)).toBe(table)
  })
})

describe('stock and waste', () => {
  it('turns one card and clears the selection', () => {
    const table = click(cleanTable(), 21, 'S')
    expect(top(table, 'waste')).toBe('10D')
    expect(table.game.stock).toHaveLength(23)
    expect(table.selected).toBeNull()
    expect(statusText(table)).toBe('Turned the 10♦ onto the waste.')
  })

  it('pairs the waste with a pyramid card', () => {
    const table = click(cleanTable(), 'S', 'W', 25)
    expect(table.game.waste).toEqual([])
    expect(table.game.pyramid[25]).toBeNull()
  })

  it('turns the waste back over and names the new pass', () => {
    let table = cleanTable()
    for (let i = 0; i < 24; i++) table = clickStock(table)
    table = clickStock(table)
    expect(table.game.stock).toHaveLength(24)
    expect(statusText(table)).toBe('Waste turned back over. Pass 2 begins.')
    expect(passText(table.game)).toBe('Pass 2 of 3')
  })

  it('says so when no passes are left, and records nothing', () => {
    let table = cleanTable('strict')
    for (let i = 0; i < 24; i++) table = clickStock(table)
    const before = table.history.length
    table = clickStock(table)
    expect(table.history).toHaveLength(before)
    expect(statusText(table)).toBe('No passes left — the stock stays empty.')
    expect(passText(table.game)).toBe('Pass 1 of 1')
  })

  it('shows an unlimited pass count on Relaxed', () => {
    const table = newTable(dealFrom(clean(), 'relaxed'))
    expect(passText(table.game)).toBe('Pass 1 (no limit)')
  })
})

describe('the end of the game', () => {
  function won(): Table {
    return click(cleanTable(), ...CLEAR_ALL_BUT_TOP, 0)
  }

  it('wins on clearing the pyramid and reports what was left', () => {
    const table = won()
    expect(outcome(table.game)).toBe('won')
    expect(statusText(table)).toBe(
      'Pyramid cleared — you win! 24 cards left in the stock and waste.',
    )
  })

  it('ignores every click after a win', () => {
    const table = won()
    expect(clickStock(table)).toBe(table)
    expect(clickCard(table, 'waste')).toBe(table)
  })

  it('reports a hopeless deal as lost at once', () => {
    const table = newTable(dealFrom(hopeless(), 'strict'))
    expect(statusText(table)).toBe(
      "No moves left — 28 pyramid cards can't be removed. You lose.",
    )
    expect(canUndo(table)).toBe(false)
  })

  it('ends as soon as the last useful card is used', () => {
    const table = click(newTable(dealFrom(oneHope(), 'strict')), 'S', 'W', 25)
    expect(outcome(table.game)).toBe('lost')
    expect(statusText(table)).toMatch(/^No moves left — 27 pyramid cards/)
  })
})

describe('undo', () => {
  it('takes back the last removal', () => {
    const table = undo(click(cleanTable(), 21, 22))
    expect(top(table, 21)).toBe('AS')
    expect(top(table, 22)).toBe('QS')
    expect(isAvailable(table.game, 15)).toBe(false)
    expect(statusText(table)).toBe('Undone.')
  })

  it('takes back a turn of the stock', () => {
    let table = undo(click(cleanTable(), 'S'))
    expect(table.game.waste).toEqual([])
    expect(table.game.stock).toHaveLength(24)
    table = clickStock(table)
    expect(top(table, 'waste')).toBe('10D')
  })

  it('does not record selecting as an action', () => {
    const table = click(cleanTable(), 21)
    expect(canUndo(table)).toBe(false)
  })

  it('returns a lost game to play', () => {
    const lost = click(newTable(dealFrom(oneHope(), 'strict')), 'S', 'W', 25)
    expect(canUndo(lost)).toBe(true)
    const back = undo(lost)
    expect(outcome(back.game)).toBe('playing')
    expect(top(back, 'waste')).toBe('JC')
    expect(top(back, 25)).toBe('2S')
  })

  it('is not offered after a win', () => {
    const table = click(cleanTable(), ...CLEAR_ALL_BUT_TOP, 0)
    expect(canUndo(table)).toBe(false)
    expect(undo(table)).toBe(table)
  })

  it('goes all the way back to the deal', () => {
    let table = click(cleanTable(), 'S', 21, 22, 27, 'S')
    while (canUndo(table)) table = undo(table)
    expect(table.game).toBe(table.initial)
  })
})

describe('replay', () => {
  it('starts the same deal again from the beginning', () => {
    const played = click(cleanTable(), 21, 22, 'S')
    const again = replay(played)
    expect(again.game).toBe(played.initial)
    expect(again.history).toEqual([])
    expect(again.selected).toBeNull()
  })
})
