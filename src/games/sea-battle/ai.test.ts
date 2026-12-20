import { describe, expect, it } from 'vitest'
import { chooseShot, shipCounts, type Difficulty } from './ai'
import { FLEET_A, FLEET_B } from './fixtures'
import {
  beside,
  CELL_COUNT,
  columnOf,
  parseCell,
  randomFleet,
  rowOf,
} from './fleet'
import { fire, isOver, newGame, type Game, type Mark } from './game'
import { seededRng } from '../shared/random'

const cell = parseCell
const ALL: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** An untried sea with the named cells set to `mark`. */
function sea(marks: Partial<Record<Mark, string[]>>): Mark[] {
  const out = Array<Mark>(CELL_COUNT).fill('untried')
  for (const [mark, names] of Object.entries(marks)) {
    for (const name of names ?? []) out[cell(name)] = mark as Mark
  }
  return out
}

/** Picks the first of every choice, so the random levels are testable. */
const firstChoice = () => 0

describe('chooseShot', () => {
  it('only ever picks an untried cell, at every difficulty', () => {
    const marks = sea({
      miss: ['A1', 'E5', 'J10'],
      hit: ['C3'],
      sunk: ['H8'],
      water: ['G7', 'G8', 'G9', 'H7', 'H9', 'I7', 'I8', 'I9'],
    })
    for (const difficulty of ALL) {
      for (let seed = 1; seed <= 30; seed++) {
        const shot = chooseShot(marks, difficulty, seededRng(seed))
        expect(marks[shot]).toBe('untried')
      }
    }
  })

  it('Very Easy fires anywhere, even straight after a hit', () => {
    const marks = sea({ hit: ['E5'] })
    const shots = new Set<number>()
    for (let seed = 1; seed <= 60; seed++) {
      shots.add(chooseShot(marks, 'very-easy', seededRng(seed)))
    }
    const besideHit = beside(cell('E5'))
    expect([...shots].some((s) => !besideHit.includes(s))).toBe(true)
  })

  it('Easy fires next to a hit', () => {
    const marks = sea({ hit: ['E5'] })
    for (let seed = 1; seed <= 30; seed++) {
      const shot = chooseShot(marks, 'easy', seededRng(seed))
      expect(beside(cell('E5'))).toContain(shot)
    }
  })

  it('Easy fires anywhere when nothing is hit', () => {
    const shots = new Set<number>()
    for (let seed = 1; seed <= 30; seed++) {
      shots.add(chooseShot(sea({}), 'easy', seededRng(seed)))
    }
    expect(shots.size).toBeGreaterThan(10)
  })

  it('Medium follows a line of hits from either end', () => {
    const marks = sea({ hit: ['E4', 'E5'] })
    for (let seed = 1; seed <= 30; seed++) {
      const shot = chooseShot(marks, 'medium', seededRng(seed))
      expect([cell('E3'), cell('E6')]).toContain(shot)
    }
  })

  it('Medium turns to the other end once one end is a miss', () => {
    const marks = sea({ hit: ['C5', 'D5'], miss: ['B5'] })
    expect(chooseShot(marks, 'medium', firstChoice)).toBe(cell('E5'))
  })

  it('Medium tries the sides of a single hit', () => {
    const marks = sea({ hit: ['E5'] })
    for (let seed = 1; seed <= 30; seed++) {
      expect(beside(cell('E5'))).toContain(
        chooseShot(marks, 'medium', seededRng(seed)),
      )
    }
  })

  it('Medium hunts on a checkerboard', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const shot = chooseShot(sea({}), 'medium', seededRng(seed))
      expect((rowOf(shot) + columnOf(shot)) % 2).toBe(0)
    }
  })

  it('Hard opens near the middle of the sea', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const shot = chooseShot(sea({}), 'hard', seededRng(seed))
      expect(rowOf(shot)).toBeGreaterThanOrEqual(2)
      expect(rowOf(shot)).toBeLessThanOrEqual(7)
      expect(columnOf(shot)).toBeGreaterThanOrEqual(2)
      expect(columnOf(shot)).toBeLessThanOrEqual(7)
    }
  })

  it('Hard finishes a ship it has found before looking elsewhere', () => {
    const marks = sea({ hit: ['E5'] })
    for (let seed = 1; seed <= 30; seed++) {
      expect(beside(cell('E5'))).toContain(
        chooseShot(marks, 'hard', seededRng(seed)),
      )
    }
    // With two hits in a row, the line's ends are the only cells left.
    const line = sea({ hit: ['E4', 'E5'] })
    expect([cell('E3'), cell('E6')]).toContain(
      chooseShot(line, 'hard', firstChoice),
    )
  })

  it('Hard counts nothing where a ship would touch a sunk one', () => {
    // A sunk Sloop at A1 with its water: B1 and A2 are water, and the
    // counts never put a ship across them.
    const marks = sea({ sunk: ['A1'], water: ['A2', 'B1', 'B2'] })
    const counts = shipCounts(marks)
    for (const name of ['A1', 'A2', 'B1', 'B2']) {
      expect(counts[cell(name)]).toBe(0)
    }
  })

  it('never looks at the fleet: the same marks give the same shot over any fleet', () => {
    // `chooseShot` is only ever handed the marks, so this is structural; the
    // check here is that two games with different fleets but identical marks
    // so far produce the same next shot.
    const a = newGame([FLEET_A, FLEET_A], 1)
    const b = newGame([FLEET_B, FLEET_B], 1)
    for (const difficulty of ALL) {
      expect(chooseShot(a.marks[0], difficulty, seededRng(3))).toBe(
        chooseShot(b.marks[0], difficulty, seededRng(3)),
      )
    }
  })
})

/**
 * Plays a full game between two difficulties on random fleets and returns it,
 * checking every shot is legal along the way. Bounded: a sea has a hundred
 * cells, so two hundred shots must finish it.
 */
function playOut(first: Difficulty, second: Difficulty, seed: number): Game {
  const rng = seededRng(seed)
  const levels = [first, second] as const
  let game = newGame([randomFleet(rng), randomFleet(rng)], 0)
  for (let shot = 0; shot < 2 * CELL_COUNT && !isOver(game); shot++) {
    const target = game.turn === 0 ? 1 : 0
    const marks = game.marks[target]
    const cellToFire = chooseShot(marks, levels[game.turn], rng)
    expect(marks[cellToFire]).toBe('untried')
    const next = fire(game, cellToFire)
    expect(next).not.toBe(game)
    game = next
  }
  return game
}

describe('full games', () => {
  it('always end legally with one winner, between every pair of levels', () => {
    let seed = 1
    for (const first of ALL) {
      for (const second of ALL) {
        for (let round = 0; round < 3; round++) {
          const game = playOut(first, second, seed++)
          expect(game.winner).not.toBeNull()
          const loser = game.winner === 0 ? 1 : 0
          // The winner's fleet is never also gone: there is no draw.
          expect(
            game.fleets[game.winner!].every((ship) =>
              ship.cells.every((c) => game.marks[game.winner!][c] === 'sunk'),
            ),
          ).toBe(false)
          expect(
            game.fleets[loser].every((ship) =>
              ship.cells.every((c) => game.marks[loser][c] === 'sunk'),
            ),
          ).toBe(true)
        }
      }
    }
  })

  it('Hard wastes fewer shots than Very Easy', () => {
    const shotsToWin = (difficulty: Difficulty) => {
      let total = 0
      for (let seed = 1; seed <= 10; seed++) {
        const rng = seededRng(seed)
        let game = newGame([randomFleet(rng), randomFleet(rng)], 0)
        let shots = 0
        // One-sided: only seat 0 fires, so a miss hands the turn straight back.
        while (!isOver(game)) {
          game = fire(game, chooseShot(game.marks[1], difficulty, rng))
          game = { ...game, turn: 0 }
          shots++
        }
        total += shots
      }
      return total
    }
    expect(shotsToWin('hard')).toBeLessThan(shotsToWin('very-easy'))
    expect(shotsToWin('medium')).toBeLessThan(shotsToWin('very-easy'))
  })

  it('takes well under a frame to choose a Hard shot', () => {
    const marks = sea({ miss: ['A1', 'C3', 'E5', 'G7'] })
    const started = performance.now()
    for (let i = 0; i < 20; i++) chooseShot(marks, 'hard', seededRng(i + 1))
    expect((performance.now() - started) / 20).toBeLessThan(16)
  })
})
