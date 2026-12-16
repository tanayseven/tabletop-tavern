import type { Rng } from '../shared/difficulty'
import {
  cardFromCode,
  codeOf,
  type Card,
  type Suit,
  type SuitCount,
} from './cards'
import { gameOf, type Game } from './game'

/**
 * Prepared layouts for the tests, written as card codes (`KS`, `-5H`) rather
 * than objects. Not imported by the game itself.
 */

let nextId = 1000

/** Cards from codes, each with a fresh id so `{#each}` keys never collide. */
export function cards(codes: readonly string[]): Card[] {
  return codes.map((code) => cardFromCode(code, nextId++))
}

/** King down to Ace of one suit, face up: a run ready to leave the table. */
export function fullRun(suit: 'S' | 'H' | 'D' | 'C'): string[] {
  const ranks = ['K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']
  return [...ranks, 'A'].map((rank) => rank + suit)
}

/**
 * A layout: columns bottom card first, the stock in dealing order (the first
 * ten cards are the next row), and any runs already completed.
 */
export function layout(spec: {
  cols: string[][]
  stock?: string[]
  completed?: Suit[]
  suits?: SuitCount
}): Game {
  return gameOf({
    tableau: spec.cols.map(cards),
    stock: cards(spec.stock ?? []),
    completed: spec.completed,
    suits: spec.suits,
  })
}

/** Ten face-up filler cards, one per column, that never build on each other. */
export function fillerRow(code = '5D'): string[] {
  return Array.from({ length: 10 }, () => code)
}

export function codes(pile: readonly Card[]): string[] {
  return pile.map(codeOf)
}

/** A small seeded generator, so a deal is reproducible. */
export function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}
