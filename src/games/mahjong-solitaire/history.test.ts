import { describe, expect, it } from 'vitest'
import { seededRng } from '../shared/random'
import { arrange } from './fixtures'
import { clickTile, gameOf, hint, shuffle, undo, type Game } from './game'
import { changeOf, endText } from './history'
import { geometryOf, placeAt } from './layout'

const at = (x: number, y: number) => placeAt(geometryOf('teacup'), x, y, 0)

function table(fill: 'order' | 'stuck' = 'order', shufflesLeft = 3): Game {
  const named = [{ a: [0, 2, 0], b: [5, 2, 0], fa: 'b5' }] as const
  return gameOf(
    'teacup',
    'random',
    arrange('teacup', fill === 'stuck' ? [] : named, fill),
    { shufflesLeft },
  )
}

describe('Mahjong Solitaire history', () => {
  it('names the pair removed, and not a selection or a hint', () => {
    const start = table()
    const picked = clickTile(start, at(0, 2))
    expect(changeOf(start, picked)).toBeNull()
    expect(changeOf(start, hint(start))).toBeNull()
    const gone = clickTile(picked, at(5, 2))
    expect(changeOf(picked, gone)).toEqual({
      kind: 'move',
      text: 'Removed a pair of 5 of Bamboo',
    })
    expect(changeOf(gone, undo(gone))).toEqual({
      kind: 'undo',
      text: 'Took back: Removed a pair of 5 of Bamboo',
    })
  })

  it('counts the shuffles left', () => {
    const start = table()
    const next = shuffle(start, seededRng(1))
    expect(changeOf(start, next)?.text).toBe(
      'Shuffled the tiles, 2 shuffles left',
    )
    expect(changeOf(next, undo(next))?.text).toBe(
      'Took back: Shuffled the tiles',
    )
  })

  it('says how it ended', () => {
    expect(endText(table())).toBeNull()
    const size = geometryOf('teacup').size
    expect(endText(table('stuck', 0))).toBe(
      `No pairs or shuffles left: ${size} tiles remain`,
    )
    const start = table()
    expect(endText({ ...start, faces: start.faces.map(() => null) })).toBe(
      `Cleared all ${size} tiles`,
    )
  })
})
