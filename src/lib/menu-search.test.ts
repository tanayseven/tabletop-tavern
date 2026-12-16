import { describe, expect, it } from 'vitest'
import { GAMES as REGISTRY, type GameEntry } from './games'
import { menuSections, normalise } from './menu-search'

const game = (
  id: string,
  title: string,
  category: GameEntry['category'],
): GameEntry => ({ id, title, category, status: 'wip' })

const GAMES: GameEntry[] = [
  game('tic-tac-toe', 'Tic Tac Toe', 'Board & strategy'),
  game('sudoku', 'Sudoku', 'Puzzles'),
  game('chess', 'Chess', 'Board & strategy'),
  game('ludo', 'Ludo', 'Dice & race'),
  game('liars-dice', "Liar's Dice", 'Dice & race'),
]

const ids = (query: string) =>
  menuSections(GAMES, query).map((s) => [s.category, s.games.map((g) => g.id)])

describe('menu search', () => {
  it('groups every game by category, in category order, with no query', () => {
    expect(ids('')).toEqual([
      ['Board & strategy', ['tic-tac-toe', 'chess']],
      ['Dice & race', ['ludo', 'liars-dice']],
      ['Puzzles', ['sudoku']],
    ])
  })

  it('treats a blank query as no query', () => {
    expect(ids('   ')).toEqual(ids(''))
  })

  it('matches titles ignoring case', () => {
    expect(ids('CHESS')).toEqual([['Board & strategy', ['chess']]])
  })

  it('matches any part of a title', () => {
    expect(ids('tac')).toEqual([['Board & strategy', ['tic-tac-toe']]])
  })

  it('needs every word to match, in any order', () => {
    expect(ids('toe tic')).toEqual([['Board & strategy', ['tic-tac-toe']]])
    expect(ids('tic chess')).toEqual([])
  })

  it('ignores punctuation, so "liars" finds Liar\'s Dice', () => {
    expect(ids('liars')).toEqual([['Dice & race', ['liars-dice']]])
  })

  it('matches the category name, so "dice" finds the whole section', () => {
    expect(ids('dice')).toEqual([['Dice & race', ['ludo', 'liars-dice']]])
  })

  it('drops sections with no matches', () => {
    expect(ids('sudoku').map(([category]) => category)).toEqual(['Puzzles'])
  })

  it('returns nothing when nothing matches', () => {
    expect(ids('zzz')).toEqual([])
  })

  it('folds accents and ampersands', () => {
    expect(normalise('Café & Crème')).toBe('cafe and creme')
  })
})

describe('keywords', () => {
  it('match like the title, so "kalah" finds Mancala', () => {
    const mancala = {
      ...game('mancala', 'Mancala', 'Board & strategy'),
      keywords: ['Kalah'],
    }
    expect(menuSections([...GAMES, mancala], 'kalah')).toEqual([
      { category: 'Board & strategy', games: [mancala] },
    ])
  })

  it('are wired up in the real registry', () => {
    const hits = menuSections(REGISTRY, 'kalah').flatMap((s) => s.games)
    expect(hits.map((g) => g.id)).toEqual(['mancala'])
  })
})
