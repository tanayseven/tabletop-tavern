import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { deal, puzzlesFor, type Decks } from './library'
import type { Level } from './grid'
import { seededLcg } from '../shared/testing'

/** Deals `count` puzzles of `level` in a row, returning their ids. */
function dealMany(level: Level, count: number, rng: Rng): string[] {
  let decks: Decks = {}
  const ids: string[] = []
  for (let i = 0; i < count; i++) {
    const dealt = deal(decks, level, rng)
    decks = dealt.decks
    ids.push(dealt.spec.id)
  }
  return ids
}

describe('deal', () => {
  it.each(['easy', 'medium', 'hard'] as const)(
    'deals only %s puzzles for that level',
    (level) => {
      const ids = dealMany(level, 5, seededLcg(1))
      const valid = new Set(puzzlesFor(level).map((spec) => spec.id))
      for (const id of ids) expect(valid.has(id)).toBe(true)
    },
  )

  it.each(['easy', 'medium', 'hard'] as const)(
    'does not repeat a %s puzzle until every one has been seen',
    (level) => {
      const total = puzzlesFor(level).length
      for (const seed of [1, 2, 3, 4, 5]) {
        const ids = dealMany(level, total, seededLcg(seed))
        expect(new Set(ids).size).toBe(total)
      }
    },
  )

  it('never deals the same puzzle twice in a row across a reshuffle', () => {
    const total = puzzlesFor('easy').length
    for (let seed = 0; seed < 40; seed++) {
      const ids = dealMany('easy', total * 3, seededLcg(seed))
      for (let i = 1; i < ids.length; i++) {
        expect(ids[i]).not.toBe(ids[i - 1])
      }
    }
  })

  it('keeps each level its own deck', () => {
    let decks: Decks = {}
    decks = deal(decks, 'easy', seededLcg(1)).decks
    const before = decks.easy
    decks = deal(decks, 'hard', seededLcg(2)).decks
    expect(decks.easy).toBe(before)
    expect(decks.hard?.remaining.length).toBe(puzzlesFor('hard').length - 1)
  })

  it('gives New Puzzle a different puzzle of the same difficulty', () => {
    const rng = seededLcg(9)
    const first = deal({}, 'medium', rng)
    const second = deal(first.decks, 'medium', rng)
    expect(second.spec.level).toBe('medium')
    expect(second.spec.id).not.toBe(first.spec.id)
  })
})
