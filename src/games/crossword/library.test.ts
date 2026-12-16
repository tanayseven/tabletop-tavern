import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { deal, puzzlesFor, shuffle, type Decks } from './library'
import type { Level } from './grid'

/** A small seeded generator, so a run is repeatable. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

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

describe('shuffle', () => {
  it('keeps every item exactly once', () => {
    const items = [1, 2, 3, 4, 5, 6, 7]
    const out = shuffle(items, seeded(3))
    expect([...out].sort()).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7]) // not mutated
  })
})

describe('deal', () => {
  it.each(['easy', 'medium', 'hard'] as const)(
    'deals only %s puzzles for that level',
    (level) => {
      const ids = dealMany(level, 5, seeded(1))
      const valid = new Set(puzzlesFor(level).map((spec) => spec.id))
      for (const id of ids) expect(valid.has(id)).toBe(true)
    },
  )

  it.each(['easy', 'medium', 'hard'] as const)(
    'does not repeat a %s puzzle until every one has been seen',
    (level) => {
      const total = puzzlesFor(level).length
      for (const seed of [1, 2, 3, 4, 5]) {
        const ids = dealMany(level, total, seeded(seed))
        expect(new Set(ids).size).toBe(total)
      }
    },
  )

  it('never deals the same puzzle twice in a row across a reshuffle', () => {
    const total = puzzlesFor('easy').length
    for (let seed = 0; seed < 40; seed++) {
      const ids = dealMany('easy', total * 3, seeded(seed))
      for (let i = 1; i < ids.length; i++) {
        expect(ids[i]).not.toBe(ids[i - 1])
      }
    }
  })

  it('keeps each level its own deck', () => {
    let decks: Decks = {}
    decks = deal(decks, 'easy', seeded(1)).decks
    const before = decks.easy
    decks = deal(decks, 'hard', seeded(2)).decks
    expect(decks.easy).toBe(before)
    expect(decks.hard?.remaining.length).toBe(puzzlesFor('hard').length - 1)
  })

  it('gives New Puzzle a different puzzle of the same difficulty', () => {
    const rng = seeded(9)
    const first = deal({}, 'medium', rng)
    const second = deal(first.decks, 'medium', rng)
    expect(second.spec.level).toBe('medium')
    expect(second.spec.id).not.toBe(first.spec.id)
  })
})
