import { describe, expect, it } from 'vitest'
import { KOMI } from './board'
import {
  DEAD_CHAIN,
  EVEN,
  KO,
  at,
  fromDiagram,
  replay,
  walls,
} from './fixtures'
import {
  acceptScore,
  attempt,
  currentCount,
  isRefusal,
  legalPoints,
  newGame,
  pass,
  resign,
  resume,
  toggleDead,
  type Game,
} from './game'
import { seededRng } from '../shared/random'

/** Plays `name` and insists it was allowed. */
function play(game: Game, name: string): Game {
  const next = attempt(game, at(name, game.size))
  if (isRefusal(next)) throw new Error(`${name} refused: ${next}`)
  return next
}

describe('placing stones and turn order', () => {
  it('starts empty with Black to move', () => {
    const game = newGame(9)
    expect(game.turn).toBe('black')
    expect(game.points.every((p) => p === null)).toBe(true)
    expect(game.points).toHaveLength(81)
    expect(newGame(13).points).toHaveLength(169)
  })

  it('alternates strictly', () => {
    let game = newGame(9)
    game = play(game, 'E5')
    expect(game.turn).toBe('white')
    game = play(game, 'D4')
    expect(game.turn).toBe('black')
    expect(game.points[at('E5')]).toBe('black')
    expect(game.points[at('D4')]).toBe('white')
  })

  it('refuses an occupied point without using up the turn', () => {
    const game = replay('E5')
    expect(attempt(game, at('E5'))).toBe('occupied')
    expect(game.turn).toBe('white')
  })

  it('records the last move', () => {
    const game = replay('E5')
    expect(game.last).toEqual({
      kind: 'place',
      stone: 'black',
      point: at('E5'),
    })
  })

  it('does not change the game it was given', () => {
    const game = newGame(9)
    play(game, 'E5')
    expect(game.points[at('E5')]).toBeNull()
    expect(game.moves).toBe(0)
  })
})

describe('liberties and capture', () => {
  it('captures a stone whose last liberty is filled, and counts it', () => {
    const game = play(replay('E5 E6 D6 J9 F6 J8'), 'E7')
    expect(game.points[at('E6')]).toBeNull()
    expect(game.captures).toEqual({ black: 1, white: 0 })
  })

  it('captures a chain all at once', () => {
    const game = play(replay('D5 E5 F5 E6 E4 J9 D6 J8 F6 J7'), 'E7')
    expect(game.points[at('E5')]).toBeNull()
    expect(game.points[at('E6')]).toBeNull()
    expect(game.captures.black).toBe(2)
  })

  it('captures two chains with one stone', () => {
    const game = play(replay('C5 D5 D4 F5 D6 J9 G5 J8 F4 J7 F6 J6'), 'E5')
    expect(game.points[at('D5')]).toBeNull()
    expect(game.points[at('F5')]).toBeNull()
    expect(game.captures.black).toBe(2)
  })

  it('takes a corner stone with only two', () => {
    const game = play(replay('E5 A1 A2 J9'), 'B1')
    expect(game.points[at('A1')]).toBeNull()
    expect(game.captures.black).toBe(1)
  })

  it('allows a stone with no liberties when it captures', () => {
    // F5 is surrounded by White F6, G5, F4 and E5; taking E5 gives it room.
    const game = play(replay(KO), 'F5')
    expect(game.points[at('F5')]).toBe('black')
    expect(game.points[at('E5')]).toBeNull()
    expect(game.captures.black).toBe(1)
  })

  it('allows a snapback, because it makes a new position', () => {
    const before = replay('A3 A2 B3 B2 C3 C2 D2 C1 D1 J9 B1 A1')
    expect(before.captures.white).toBe(1)
    const game = play(before, 'B1')
    for (const name of ['A1', 'A2', 'B2', 'C2', 'C1']) {
      expect(game.points[at(name)]).toBeNull()
    }
    expect(game.captures).toEqual({ black: 5, white: 1 })
  })
})

describe('suicide and repetition', () => {
  it('refuses a lone stone with no liberties that captures nothing', () => {
    const game = replay('E6 J9 D5 J8 F5 J7 E4')
    expect(attempt(game, at('E5'))).toBe('suicide')
    expect(game.turn).toBe('white')
  })

  it("refuses a move that takes its own chain's last liberty", () => {
    const game = replay('D5 E5 F5 J9 E4 J8 D6 J7 F6 J6 E7')
    expect(attempt(game, at('E6'))).toBe('suicide')
  })

  it('refuses retaking a ko straight away', () => {
    const game = replay(`${KO} F5`)
    expect(attempt(game, at('E5'))).toBe('repeat')
    expect(game.turn).toBe('white')
  })

  it('allows the ko to be retaken after a move elsewhere', () => {
    const game = play(replay(`${KO} F5 A1 B9`), 'E5')
    expect(game.points[at('F5')]).toBeNull()
    expect(game.captures).toEqual({ black: 1, white: 1 })
  })

  it('refuses any earlier whole-board position, such as a triple ko', () => {
    // Three kos. Black and White each take one in turn, and the sixth capture
    // would put every ko back as it started -- never an immediate retake, so
    // only the whole-board rule catches it.
    let game = fromDiagram(
      [
        '.XO...XO.',
        'XO.O.XO.O',
        '.XO...XO.',
        '.........',
        '.XO......',
        'X.XO.....',
        '.XO......',
        '.........',
        '.........',
      ],
      'black',
    )
    for (const name of ['C8', 'B4', 'H8', 'B8', 'C4']) {
      game = play(game, name)
    }
    expect(attempt(game, at('G8'))).toBe('repeat')
    expect(legalPoints(game)).not.toContain(at('G8'))
  })

  it('never counts a pass as a repetition', () => {
    let game = replay('E5')
    game = pass(game, seededRng(1))
    expect(game.phase).toBe('play')
    expect(game.turn).toBe('black')
  })
})

describe('passing and resigning', () => {
  it('hands the turn over on a single pass', () => {
    const game = pass(newGame(9), seededRng(1))
    expect(game.turn).toBe('white')
    expect(game.phase).toBe('play')
    expect(game.last).toEqual({ kind: 'pass', stone: 'black' })
    expect(game.points.every((p) => p === null)).toBe(true)
  })

  it('ends play and starts marking on two passes in a row', () => {
    const game = pass(replay('E5 pass'), seededRng(1))
    expect(game.phase).toBe('marking')
  })

  it('carries on when a stone is played between two passes', () => {
    const game = pass(replay('pass E5'), seededRng(1))
    expect(game.phase).toBe('play')
    expect(game.turn).toBe('white')
  })

  it('gives the game to the other side on resigning', () => {
    const game = resign(replay('E5 E3'))
    expect(game.phase).toBe('over')
    expect(game.result).toEqual({ kind: 'resign', winner: 'white' })
  })

  it('accepts no moves once the game is over', () => {
    const game = resign(newGame(9))
    expect(attempt(game, at('E5'))).toBe('not-playing')
    expect(pass(game, seededRng(1))).toBe(game)
  })
})

describe('dead stones and counting', () => {
  function accepted(moves: string) {
    return acceptScore(replay(`${moves} pass pass`))
  }

  it('counts stones plus surrounded points, with 7.5 komi', () => {
    const marking = replay(`${EVEN} pass pass`)
    expect(currentCount(marking)).toMatchObject({ black: 36, white: 43.5 })
  })

  it('never draws: the half point settles an even board', () => {
    expect(KOMI % 1).toBe(0.5)
    expect(accepted(EVEN).result).toEqual({
      kind: 'count',
      winner: 'white',
      black: 36,
      white: 43.5,
      margin: 7.5,
    })
  })

  it('reports a Black win with its margin', () => {
    expect(accepted(walls('E', 'G')).result).toEqual({
      kind: 'count',
      winner: 'black',
      black: 45,
      white: 34.5,
      margin: 10.5,
    })
  })

  it('suggests marking shut-in stones dead, giving their points away', () => {
    const game = replay(DEAD_CHAIN, 9, seededRng(7))
    expect(game.phase).toBe('marking')
    expect(game.dead.has(at('B5'))).toBe(true)
    expect(game.dead.has(at('B6'))).toBe(true)
    // The live walls are left alone.
    expect(game.dead.has(at('C5'))).toBe(false)
    expect(game.dead.has(at('D5'))).toBe(false)
    expect(currentCount(game)).toMatchObject({ black: 27, white: 61.5 })
  })

  it('suggests no dead stones between two settled walls', () => {
    const game = replay(`${EVEN} pass pass`, 9, seededRng(3))
    expect(game.dead.size).toBe(0)
    expect(game.suggested.size).toBe(0)
  })

  it('marks and unmarks a whole chain with one tap', () => {
    let game = replay(DEAD_CHAIN, 9, seededRng(7))
    game = toggleDead(game, at('B5'))
    expect(game.dead.has(at('B5'))).toBe(false)
    expect(game.dead.has(at('B6'))).toBe(false)
    expect(currentCount(game)).toMatchObject({ black: 11, white: 63.5 })

    game = toggleDead(game, at('B6'))
    expect(game.dead.has(at('B5'))).toBe(true)
    expect(currentCount(game)).toMatchObject({ black: 27, white: 61.5 })
  })

  it('ignores a tap on an empty point while marking', () => {
    const game = replay(`${EVEN} pass pass`)
    expect(toggleDead(game, at('E5'))).toBe(game)
  })

  it('clears the marks on resume, and one more pass does not end play', () => {
    let game = replay(`${EVEN} pass pass`)
    game = toggleDead(game, at('F5'))
    game = resume(game)
    expect(game.phase).toBe('play')
    expect(game.dead.size).toBe(0)
    // Black passed first, White second, so Black moves on.
    expect(game.turn).toBe('black')

    game = pass(game, seededRng(1))
    expect(game.phase).toBe('play')
    expect(game.turn).toBe('white')
  })
})
