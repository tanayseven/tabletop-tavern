import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { bestBox, commonFace, computerStep, decide, hardKeep, PAR } from './ai'
import {
  BOX_IDS,
  canHold,
  canRoll,
  canScore,
  choose,
  isOver,
  leaders,
  newGame,
  openBoxes,
  roll,
  rollFaces,
  setHolds,
  total,
  type Game,
  type PlayerCount,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

function d(faces: string): number[] {
  return Array.from(faces, Number)
}

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** A solo game with `faces` just rolled. */
function rolled(faces: string, game: Game = newGame(1)): Game {
  return roll(game, d(faces))
}

/** Dice that land on these faces in order, five to a roll. */
function dice(...rolls: string[]): Rng {
  const faces = rolls.flatMap(d)
  let i = 0
  return () => (faces[Math.min(i++, faces.length - 1)] - 1) / 6 + 0.01
}

/**
 * Plays out one computer turn as the component does, step by step, with the
 * rolls landing on these faces in turn (held dice ignore theirs). Returns the
 * game after the score and every set of holds the computer chose.
 */
function playTurn(
  game: Game,
  level: Difficulty,
  rolls: string[],
): { game: Game; holds: boolean[][] } {
  const rng = dice(...rolls)
  const holds: boolean[][] = []
  for (let steps = 0; steps < 20; steps++) {
    const before = game
    game = computerStep(game, level, rng)
    if (game.rolls === 0) return { game, holds }
    if (game.rolls === before.rolls) holds.push([...game.held])
  }
  throw new Error('turn never ended')
}

describe('helpers', () => {
  it('picks the most common face, the higher one on a tie', () => {
    expect(commonFace(d('22536'))).toBe(2)
    expect(commonFace(d('22553'))).toBe(5)
    expect(commonFace(d('12345'))).toBe(5)
  })

  it('takes the most raw points, the earlier box on a tie', () => {
    expect(bestBox(d('33556'), BOX_IDS, false)).toBe('choice')
    expect(bestBox(d('11111'), ['ones', 'twos'], false)).toBe('ones')
    // A tie at zero goes to the earlier box.
    expect(bestBox(d('66666'), ['ones', 'twos'], false)).toBe('ones')
  })

  it('judges boxes against par, saving Choice from a poor roll', () => {
    const open = BOX_IDS
    // 11236 is worth 13 in Choice, 9 below par; 2 in Ones is level with par.
    expect(bestBox(d('11236'), open, true)).toBe('ones')
    // A zero is dumped on the cheapest box, not a straight.
    expect(
      bestBox(d('11366'), ['ones', 'little-straight', 'big-straight'], true),
    ).toBe('ones')
    expect(PAR.choice).toBeGreaterThan(PAR.ones)
  })
})

describe('very easy', () => {
  it('never rolls more than once', () => {
    const rng = seeded(1)
    for (let t = 0; t < 20; t++) {
      const game = rolled(rollFaces(rng).join(''))
      expect(decide(game, 'very-easy', rng).kind).toBe('score')
    }
  })

  it('scores in a random open box, even a poor one', () => {
    const game = rolled('66666')
    expect(decide(game, 'very-easy', () => 0)).toEqual({
      kind: 'score',
      box: 'ones',
    })
  })
})

describe('easy', () => {
  it('keeps its most common face and rolls the rest', () => {
    expect(decide(rolled('22536'), 'easy', () => 0)).toEqual({
      kind: 'roll',
      hold: [true, true, false, false, false],
    })
  })

  it('stops early only on five of a kind', () => {
    expect(decide(rolled('22222'), 'easy', () => 0)).toEqual({
      kind: 'score',
      box: 'yacht',
    })
    // A made straight is not enough for Easy: it rolls on.
    expect(decide(rolled('12345'), 'easy', () => 0).kind).toBe('roll')
  })

  it('plays the doc case: two 2s held, rolled into a Yacht', () => {
    const { game, holds } = playTurn(newGame(1), 'easy', ['22536', '22222'])
    expect(holds).toEqual([[true, true, false, false, false]])
    expect(game.last).toEqual({ seat: 0, box: 'yacht', points: 50, rolls: 2 })
  })

  it('fills the box with the most points after the third roll', () => {
    let game = rolled('12346')
    game = roll(setHolds(game, [false, false, false, false, true]), d('12346'))
    game = roll(game, d('12346'))
    expect(decide(game, 'easy', () => 0)).toEqual({
      kind: 'score',
      box: 'choice',
    })
  })
})

describe('medium', () => {
  it('chases a straight from four in a run', () => {
    expect(decide(rolled('12346'), 'medium', () => 0)).toEqual({
      kind: 'roll',
      hold: [true, true, true, true, false],
    })
    const { game } = playTurn(newGame(1), 'medium', ['12346', '55555'])
    expect(game.last).toEqual({
      seat: 0,
      box: 'little-straight',
      points: 30,
      rolls: 2,
    })
  })

  it('keeps only one die of each face in the run', () => {
    expect(decide(rolled('34456'), 'medium', () => 0)).toEqual({
      kind: 'roll',
      hold: [true, true, false, true, true],
    })
  })

  it('stops at once on a made Full House, straight or Yacht', () => {
    for (const faces of ['22333', '12345', '23456', '44444']) {
      expect(decide(rolled(faces), 'medium', () => 0).kind).toBe('score')
    }
  })

  it('plays like Easy when no straight box is open', () => {
    let game = newGame(1)
    game = choose(rolled('12345', game), 'little-straight')
    game = choose(rolled('23456', game), 'big-straight')
    expect(decide(rolled('12346', game), 'medium', () => 0)).toEqual({
      kind: 'roll',
      hold: [false, false, false, false, true],
    })
  })
})

describe('hard', () => {
  it('takes a Yacht at once', () => {
    expect(decide(rolled('55555'), 'hard', () => 0)).toEqual({
      kind: 'score',
      box: 'yacht',
    })
  })

  it('makes the same choices for the same sheet and dice', () => {
    const a = playTurn(newGame(1), 'hard', ['12446', '35152', '61625'])
    const b = playTurn(newGame(1), 'hard', ['12446', '35152', '61625'])
    expect(a).toEqual(b)
    // The doc's worked example: 4 4 6 kept, then 3 5 4 6, then Choice.
    expect(a.holds[0]).toEqual([false, false, true, true, true])
    expect(a.game.last).toEqual({
      seat: 0,
      box: 'choice',
      points: 24,
      rolls: 3,
    })
  })

  it('stops early when keeping all five is best', () => {
    expect(hardKeep(d('12345'), 1, ['little-straight'])).toBe(0b11111)
  })

  it('stays within a few milliseconds a decision', () => {
    const start = performance.now()
    hardKeep(d('12446'), 1, BOX_IDS)
    expect(performance.now() - start).toBeLessThan(500)
  })
})

/**
 * Plays a whole game of computer seats through `computerStep`, as the
 * component does. Every state is checked for legality as it is reached, and
 * the step cap turns a game that could never end into a failure.
 */
function playOut(
  players: PlayerCount,
  levels: Difficulty[],
  rng: Rng,
  first = 0,
): Game {
  let game = newGame(players, first)
  for (let steps = 0; steps < 2000; steps++) {
    if (isOver(game)) return game
    const before = game
    game = computerStep(game, levels[game.turn], rng)
    expect(game).not.toBe(before)
    if (game.rolls === 0) {
      // A box was filled: exactly one, on the right sheet.
      const filled = (g: Game) => 12 - openBoxes(g.sheets[before.turn]).length
      expect(filled(game)).toBe(filled(before) + 1)
      expect(canScore(before)).toBe(true)
    } else if (game.rolls > before.rolls) {
      expect(canRoll(before)).toBe(true)
    } else {
      expect(canHold(before)).toBe(true)
    }
    if (levels[before.turn] === 'very-easy') expect(game.rolls).toBeLessThan(2)
  }
  throw new Error('game never finished')
}

describe('whole games', () => {
  it.each(LEVELS)(
    'a game of four %s computer players always finishes',
    (level) => {
      for (let seed = 1; seed <= 3; seed++) {
        const game = playOut(4, [level, level, level, level], seeded(seed))
        for (const sheet of game.sheets) expect(openBoxes(sheet)).toEqual([])
      }
    },
    30_000,
  )

  it('Hard beats Easy in a clear majority of two-player games', () => {
    let hardWins = 0
    const games = 40
    for (let g = 0; g < games; g++) {
      const game = playOut(2, ['hard', 'easy'], seeded(100 + g), g % 2)
      if (leaders(game).length === 1 && leaders(game)[0] === 0) hardWins++
      expect(total(game.sheets[0])).toBeLessThanOrEqual(297)
    }
    expect(hardWins).toBeGreaterThan(games * 0.65)
  }, 30_000)
})
