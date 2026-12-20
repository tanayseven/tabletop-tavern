import { describe, expect, it } from 'vitest'
import type { Difficulty } from '../shared/difficulty'
import {
  acceptsMarking,
  candidates,
  chooseMove,
  DIFFICULTIES,
  isAhead,
  moveLimit,
  type Choice,
} from './ai'
import { centre, type Size } from './board'
import {
  at,
  DEAD_CHAIN,
  EVEN,
  fromDiagram,
  replay,
  TWO_TARGETS,
  walls,
} from './fixtures'
import {
  acceptScore,
  attempt,
  isRefusal,
  legalPoints,
  newGame,
  pass,
  toggleDead,
  type Game,
} from './game'
import { seededRng } from '../shared/random'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** Applies a computer choice, failing the test if it was not legal. */
function apply(game: Game, choice: Choice, seed = 1): Game {
  if (choice === 'pass') return pass(game, seededRng(seed))
  const next = attempt(game, choice)
  if (isRefusal(next)) throw new Error(`computer played illegally: ${next}`)
  return next
}

/** Plays a whole game between two levels and accepts the suggested marking. */
function selfPlay(
  size: Size,
  black: Difficulty,
  white: Difficulty,
  seed: number,
) {
  const rng = seededRng(seed)
  let game = newGame(size)
  let longest = 0
  while (game.phase === 'play') {
    const level = game.turn === 'black' ? black : white
    const started = performance.now()
    const choice = chooseMove(game, level, rng)
    longest = Math.max(longest, performance.now() - started)
    game = apply(game, choice, seed)
  }
  return { game: acceptScore(game), longest }
}

describe('DIFFICULTIES', () => {
  it('offers the four shared levels in order', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('does not promise that Hard is unbeatable', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).toMatch(/beatable/i)
    expect(hard.blurb).not.toMatch(/perfect|unbeatable|never loses/i)
  })
})

describe('very easy', () => {
  it('plays a legal point, chosen at random', () => {
    const game = replay('E5')
    const legal = legalPoints(game)
    const seen = new Set<Choice>()
    for (let seed = 1; seed <= 20; seed++) {
      const choice = chooseMove(game, 'very-easy', seededRng(seed))
      expect(legal).toContain(choice)
      seen.add(choice)
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})

describe('easy', () => {
  it('captures a stone in atari', () => {
    const game = replay('E5 E6 J1 D5 J2 F5 J3')
    for (let seed = 1; seed <= 5; seed++) {
      expect(chooseMove(game, 'easy', seededRng(seed))).toBe(at('E4'))
    }
  })

  it('rescues its own stone from atari', () => {
    const game = replay('D5 E5 F5 J9 E4')
    for (let seed = 1; seed <= 5; seed++) {
      expect(chooseMove(game, 'easy', seededRng(seed))).toBe(at('E6'))
    }
  })

  it('does not put its own stones in atari when it has a choice', () => {
    // White to move; E5 would sit on one liberty among three Black stones.
    const game = replay('D5 J9 F5 J8 E4')
    for (let seed = 1; seed <= 20; seed++) {
      expect(chooseMove(game, 'easy', seededRng(seed))).not.toBe(at('E5'))
    }
  })
})

describe('medium', () => {
  it('opens on the centre point as Black', () => {
    expect(chooseMove(newGame(9), 'medium', seededRng(1))).toBe(centre(9))
    expect(chooseMove(newGame(13), 'hard', seededRng(1))).toBe(centre(13))
  })

  it('takes the larger of two captures', () => {
    const game = replay(TWO_TARGETS)
    for (let seed = 1; seed <= 5; seed++) {
      expect(chooseMove(game, 'medium', seededRng(seed))).toBe(at('H5'))
    }
  })
})

describe('hard', () => {
  it('takes the larger capture too', () => {
    const game = replay(TWO_TARGETS)
    for (let seed = 1; seed <= 3; seed++) {
      expect(chooseMove(game, 'hard', seededRng(seed))).toBe(at('H5'))
    }
  })

  it('answers promptly on 13x13, mid-game', () => {
    // A busy board: 60 random moves in.
    const rng = seededRng(11)
    let game = newGame(13)
    for (let k = 0; k < 60; k++) {
      game = apply(game, chooseMove(game, 'very-easy', rng))
    }
    const started = performance.now()
    chooseMove(game, 'hard', seededRng(2))
    // The doc's target is half a second on a slow phone; a test machine is
    // far faster, so this is a generous bound on the work, not a benchmark.
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('is deterministic given the same Rng', () => {
    const game = replay('E5 D4 C6')
    expect(chooseMove(game, 'hard', seededRng(4))).toBe(
      chooseMove(game, 'hard', seededRng(4)),
    )
  })
})

describe('ending the game', () => {
  it('passes after the opponent passes when it is ahead', () => {
    // White, with komi, leads 43.5 to 36 behind its wall.
    const game = pass(replay(EVEN), seededRng(1))
    expect(game.turn).toBe('white')
    expect(isAhead(game, seededRng(1))).toBe(true)
    for (const level of LEVELS) {
      expect(chooseMove(game, level, seededRng(1))).toBe('pass')
    }
  })

  it('plays on after the opponent passes when it is behind', () => {
    // Black leads 45 to 34.5 here.
    const game = pass(replay(walls('E', 'G')), seededRng(1))
    for (const level of LEVELS) {
      expect(chooseMove(game, level, seededRng(1))).not.toBe('pass')
    }
  })

  it('does not pass merely because it is ahead, if nobody has passed', () => {
    const game = replay(`${EVEN} E5`)
    expect(chooseMove(game, 'medium', seededRng(1))).not.toBe('pass')
  })

  it('always passes once the game reaches the move limit', () => {
    const game = { ...newGame(9), moves: moveLimit(9) }
    for (const level of LEVELS) {
      expect(chooseMove(game, level, seededRng(1))).toBe('pass')
    }
  })

  it('passes when nothing is left but its own eyes', () => {
    // White fills the board apart from two eyes; Black can play neither.
    const rows = Array.from({ length: 9 }, () => 'OOOOOOOOO')
    rows[0] = '.OOOOOOOO'
    rows[8] = 'OOOOOOOO.'
    const white = fromDiagram(rows, 'white')
    expect(legalPoints(white)).toHaveLength(2)
    expect(candidates(white)).toHaveLength(0)
    const black = fromDiagram(rows, 'black')
    expect(legalPoints(black)).toHaveLength(0)
    for (const level of LEVELS) {
      expect(chooseMove(white, level, seededRng(1))).toBe('pass')
      expect(chooseMove(black, level, seededRng(1))).toBe('pass')
    }
  })

  it('never fills one of its own eyes', () => {
    // White has a living group with two eyes at A9 and C9 in the corner.
    const game = fromDiagram(
      [
        '.O.O.....',
        'OOOO.....',
        '.........',
        '.........',
        '....X....',
        '.........',
        '.........',
        '.........',
        '.........',
      ],
      'white',
    )
    const eyes = [at('A9'), at('C9')]
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 10; seed++) {
        expect(eyes).not.toContain(chooseMove(game, level, seededRng(seed)))
      }
    }
  })
})

describe('marking dead stones', () => {
  const marking = () => replay(`${EVEN} pass pass`, 9, seededRng(3))

  it('accepts a marking that matches its own', () => {
    expect(acceptsMarking(marking(), 'white')).toBe(true)
    expect(acceptsMarking(marking(), 'black')).toBe(true)
  })

  it('refuses a marking worse for it', () => {
    const game = toggleDead(marking(), at('F5'))
    expect(acceptsMarking(game, 'white')).toBe(false)
  })

  it('lets the player concede more', () => {
    // Black marking its own wall dead only helps White.
    const game = toggleDead(marking(), at('D5'))
    expect(acceptsMarking(game, 'white')).toBe(true)
    expect(acceptsMarking(game, 'black')).toBe(false)
  })

  it('refuses an opposing stone it thinks dead being marked alive', () => {
    const game = replay(DEAD_CHAIN, 9, seededRng(7))
    expect(game.dead.has(at('B5'))).toBe(true)
    const revived = toggleDead(game, at('B5'))
    expect(acceptsMarking(revived, 'black')).toBe(false)
    expect(acceptsMarking(game, 'black')).toBe(true)
  })
})

describe('games between difficulties', () => {
  const pairs: [Difficulty, Difficulty][] = [
    ['very-easy', 'very-easy'],
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['hard', 'very-easy'],
  ]

  for (const [black, white] of pairs) {
    it(`${black} against ${white} always ends legally`, () => {
      for (let seed = 1; seed <= 2; seed++) {
        const { game } = selfPlay(9, black, white, seed)
        expect(game.phase).toBe('over')
        expect(game.result?.kind).toBe('count')
        // The computer never resigns, and the safety net bounds the length.
        expect(game.moves).toBeLessThanOrEqual(moveLimit(9) + 2)
      }
    })
  }

  it('finishes a 13x13 game between Medium and Hard, answering promptly', () => {
    const { game, longest } = selfPlay(13, 'medium', 'hard', 1)
    expect(game.phase).toBe('over')
    expect(longest).toBeLessThan(500)
  })

  it('lets Hard beat Very Easy', () => {
    for (let seed = 1; seed <= 2; seed++) {
      const { game } = selfPlay(9, 'hard', 'very-easy', seed)
      expect(game.result?.winner).toBe('black')
    }
  })
})
