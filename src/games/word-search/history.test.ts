import { describe, expect, it } from 'vitest'
import { newGame, select } from './game'
import { foundText } from './history'
import { parsePuzzle } from './puzzle'

const GAME = newGame(
  parsePuzzle(['SQJXT', 'ZTUSQ', 'JXOZU', 'QRJRX', 'FUZJM'], ['STORM']),
)

describe('foundText', () => {
  it('names a found word, and passes over anything else', () => {
    expect(foundText(GAME, select(GAME, 0, 24))).toBe('Found STORM')
    expect(foundText(GAME, select(GAME, 0, 4))).toBeNull()
  })
})
