import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../lib/games'
import { categoryAnchor, gameUrl, legacyRedirect } from './content'

describe('legacyRedirect', () => {
  it('sends a link from when the game was at / on to /play/', () => {
    expect(legacyRedirect('#/game/chess')).toBe('/play/#/game/chess')
    expect(legacyRedirect('#/menu')).toBe('/play/#/menu')
  })

  it('leaves the landing page and its own anchors alone', () => {
    expect(legacyRedirect('')).toBeNull()
    expect(legacyRedirect('#download')).toBeNull()
    expect(legacyRedirect('#puzzles')).toBeNull()
  })
})

describe('gameUrl', () => {
  it('opens one game under /play/', () => {
    expect(gameUrl('tic-tac-toe')).toBe('/play/#/game/tic-tac-toe')
  })
})

describe('categoryAnchor', () => {
  it('gives every category a distinct anchor that is not a route', () => {
    const anchors = CATEGORIES.map(categoryAnchor)
    expect(anchors).toContain('board-and-strategy')
    expect(new Set(anchors).size).toBe(CATEGORIES.length)
    for (const anchor of anchors) {
      expect(legacyRedirect(`#${anchor}`)).toBeNull()
    }
  })
})
