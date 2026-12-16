import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { cards, type Card } from './cards'
import { BASE_DEAL, plays, position } from './fixtures'
import {
  choosePass,
  choosePlay,
  computerPlay,
  DIFFICULTIES,
  moonThreat,
  viewFor,
  type SeatView,
} from './ai'
import {
  collectTrick,
  legalCards,
  legalFrom,
  newGame,
  nextHand,
  passCards,
  playCard,
  SEATS,
  type Game,
  type Play,
  type Seat,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** A seat's view of a trick in progress, after the first trick. */
function view(
  hand: string,
  trick: string,
  extra: Partial<SeatView> = {},
): SeatView {
  return {
    seat: 3,
    hand: cards(hand),
    trick: plays(trick),
    firstTrick: false,
    heartsBroken: true,
    played: plays(trick),
    points: [0, 0, 0, 0],
    ...extra,
  }
}

describe('the difficulty list', () => {
  it('offers the four shared levels, Hard promising nothing perfect', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
    expect(DIFFICULTIES[3].blurb).toMatch(/beatable/)
  })
})

describe('Very Easy', () => {
  it('plays any legal card, at random', () => {
    const v = view('9C JC AC 3D', 'W:5C')
    const seen = new Set<Card>()
    const rng = seeded(1)
    for (let i = 0; i < 40; i++) {
      const card = choosePlay(v, 'very-easy', rng)
      expect(cards('9C JC AC')).toContain(card)
      seen.add(card)
    }
    expect(seen.size).toBe(3)
  })

  it('passes three different cards of its own', () => {
    const hand = BASE_DEAL[1]
    for (let seed = 1; seed <= 20; seed++) {
      const chosen = choosePass(hand, 'very-easy', seeded(seed))
      expect(new Set(chosen).size).toBe(3)
      for (const card of chosen) expect(hand).toContain(card)
    }
  })
})

describe('Easy', () => {
  it('follows suit with its lowest card', () => {
    expect(choosePlay(view('9C JC AC 3D', 'W:KC'), 'easy')).toBe('9C')
  })

  it('throws its highest card when it cannot follow', () => {
    expect(choosePlay(view('3D KD 4H', 'W:5C'), 'easy')).toBe('KD')
  })

  it('leads its lowest card', () => {
    expect(choosePlay(view('9C 3D KD 4S', ''), 'easy')).toBe('3D')
  })

  it('passes its three highest cards', () => {
    const chosen = choosePass(cards('2C 9C AC 3D QD 5S QS 4H KH'), 'easy')
    expect([...chosen].sort()).toEqual(cards('AC KH QS').sort())
  })
})

describe('Medium', () => {
  it('ducks under the winning card when it can', () => {
    expect(choosePlay(view('3C 9C JC AC', 'W:10C N:2C'), 'medium')).toBe('9C')
  })

  it('plays its highest card when it cannot duck, but never the Queen', () => {
    expect(choosePlay(view('QS KS 7D', 'W:5S N:2S'), 'medium')).toBe('KS')
  })

  it('takes a pointless trick when last, shedding its highest card', () => {
    expect(choosePlay(view('3C 9C AC', 'Y:10C W:2C N:4C'), 'medium')).toBe('AC')
  })

  it('throws the Queen of Spades as soon as it cannot follow', () => {
    expect(choosePlay(view('3D QS AH', 'W:5C'), 'medium')).toBe('QS')
  })

  it('throws the Ace or King of spades while the Queen is out, then hearts', () => {
    expect(choosePlay(view('3D AS AH', 'W:5C'), 'medium')).toBe('AS')
    expect(choosePlay(view('3D 4H AH', 'W:5C'), 'medium')).toBe('AH')
  })

  it('leads low, avoiding the top spades while the Queen is out', () => {
    expect(choosePlay(view('KS 9D', ''), 'medium')).toBe('9D')
    const queenGone = view('KS 9D', '', { played: plays('N:QS') })
    expect(choosePlay(queenGone, 'medium')).toBe('9D')
    expect(choosePlay(view('AS KS', ''), 'medium')).toBe('KS')
  })

  it('passes the Queen, Ace and King of spades first, then high hearts', () => {
    const hand = cards('2C AC 3D 5S KS QS AS 4H KH')
    expect([...choosePass(hand, 'medium')].sort()).toEqual(
      cards('AS KS QS').sort(),
    )
    const noSpades = cards('2C AC 3D 4H KH QH')
    expect([...choosePass(noSpades, 'medium')].sort()).toEqual(
      cards('KH QH 4H').sort(),
    )
  })
})

describe('Hard', () => {
  it('leads spades below the Queen to drive her out', () => {
    expect(choosePlay(view('9C 3D 7S JS', ''), 'hard')).toBe('JS')
  })

  it('stops driving once the Queen has been played', () => {
    const gone = view('9C 3D 7S JS', '', { played: plays('N:QS') })
    expect(choosePlay(gone, 'hard')).toBe('3D')
  })

  it('does not drive with the Queen in its own hand', () => {
    expect(choosePlay(view('9C 3D 7S QS', ''), 'hard')).toBe('3D')
  })

  it('stops a player who is about to shoot the moon', () => {
    // West has every point so far, 14 of them, and is winning a trick with a
    // heart in it. Medium ducks; Hard takes the trick to spoil the moon.
    const v = view('3H AH 4D', 'W:KH N:2H', { points: [0, 14, 0, 0] })
    expect(moonThreat(v)).toBe(1)
    expect(choosePlay(v, 'medium')).toBe('3H')
    expect(choosePlay(v, 'hard')).toBe('AH')
  })

  it('spoils a moon with a card above the Queen rather than the Queen', () => {
    // West leads the Jack of spades and North, out of spades, drops a heart
    // on it. A King takes the trick just as well as the Queen, without
    // adding thirteen points to it.
    const v = view('QS KS 4D', 'W:JS N:2H', { points: [0, 14, 0, 0] })
    expect(moonThreat(v)).toBe(1)
    expect(choosePlay(v, 'hard')).toBe('KS')
    // With only the Queen able to win, it still spoils the moon.
    const onlyQueen = view('QS 4S 4D', 'W:JS N:2H', { points: [0, 14, 0, 0] })
    expect(choosePlay(onlyQueen, 'hard')).toBe('QS')
  })

  it('stops feeding the shooter hearts when it cannot follow', () => {
    const v = view('9D 4H AH', 'W:KC N:2C', {
      points: [0, 14, 0, 0],
      played: plays('W:QS E:2H W:KC N:2C'),
    })
    expect(choosePlay(v, 'medium')).toBe('AH')
    expect(choosePlay(v, 'hard')).toBe('9D')
  })

  it('sees no moon while points are split or few', () => {
    expect(moonThreat(view('3H', '', { points: [0, 9, 0, 0] }))).toBeNull()
    expect(moonThreat(view('3H', '', { points: [1, 13, 0, 0] }))).toBeNull()
    expect(moonThreat(view('3H', '', { points: [0, 0, 0, 14] }))).toBeNull()
  })

  it('keeps the top spades when five or more spades protect them', () => {
    const long = cards('2C 3C 4D 2S 3S 5S QS KS AS 4H 9H')
    const chosen = choosePass(long, 'hard')
    expect(chosen).not.toContain('QS')
    expect(chosen).not.toContain('AS')
  })

  it('prefers to empty a short club or diamond suit', () => {
    const hand = cards('KC 2D 3D 4D 5D 6D 2S 3S 4S 2H 3H 4H 5H')
    expect(choosePass(hand, 'hard')).toContain('KC')
    expect(choosePass(hand, 'medium')).not.toContain('KC')
    const shortDiamond = cards('JC QC 9D 2S 3S 4S 2H 3H 4H 5H 6H 7H 8H')
    expect(choosePass(shortDiamond, 'hard')).toContain('9D')
    expect(choosePass(shortDiamond, 'medium')).not.toContain('9D')
  })
})

describe('what the computer players can see', () => {
  it('a seat’s view holds no other seat’s hand', () => {
    const game = newGame(100, seeded(5))
    const v = viewFor(game, 2)
    expect(v.hand).toEqual(game.hands[2])
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(game.hands[1]))
    expect(Object.keys(v).sort()).toEqual(
      [
        'firstTrick',
        'hand',
        'heartsBroken',
        'played',
        'points',
        'seat',
        'trick',
      ].sort(),
    )
  })

  it('chooses the same card whatever the hidden hands hold', () => {
    const mine = cards('9C 3D 7S JS AH')
    const a = position({
      hands: [cards('2D 3H'), mine, cards('4D 5H'), cards('QS 6H')],
      turn: 1,
    })
    const b = position({
      hands: [cards('QS 3H'), mine, cards('4D 5H'), cards('2D 6H')],
      turn: 1,
    })
    for (const level of LEVELS) {
      expect(computerPlay(a, level, firstChoice)).toBe(
        computerPlay(b, level, firstChoice),
      )
    }
  })
})

/** Plays a whole game with a level per seat; every card must be legal. */
function playGame(levels: readonly Difficulty[], seed: number): Game {
  const rng = seeded(seed)
  let game = newGame(100, rng)
  let hands = 0
  let plays: Play[] = []
  while (game.phase !== 'game-over') {
    expect(hands).toBeLessThan(60)
    if (game.phase === 'passing') {
      const g = game
      game = passCards(
        g,
        SEATS.map((seat) => choosePass(g.hands[seat], levels[seat], rng)),
      )
      expect(game).not.toBe(g)
    } else if (game.phase === 'playing') {
      const seat: Seat = game.turn
      const card = computerPlay(game, levels[seat], rng)
      expect(legalCards(game)).toContain(card)
      expect(legalFrom(viewFor(game, seat))).toContain(card)
      plays.push({ seat, card })
      game = playCard(game, card)
    } else if (game.phase === 'trick-complete') {
      game = collectTrick(game)
    } else {
      expect(plays).toHaveLength(52)
      expect(game.handScores!.reduce((a, b) => a + b)).toBeGreaterThanOrEqual(
        26,
      )
      plays = []
      hands += 1
      game = nextHand(game, rng)
    }
  }
  return game
}

describe('whole games', () => {
  const lineups: Difficulty[][] = [
    ['very-easy', 'very-easy', 'very-easy', 'very-easy'],
    ['easy', 'medium', 'hard', 'very-easy'],
    ['hard', 'hard', 'hard', 'hard'],
    ['medium', 'easy', 'medium', 'easy'],
    ['very-easy', 'hard', 'easy', 'medium'],
  ]

  for (const [i, lineup] of lineups.entries()) {
    it(`${lineup.join(', ')} plays only legal cards to the end`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const game = playGame(lineup, seed * 31 + i)
        expect(game.phase).toBe('game-over')
        expect(Math.max(...game.totals)).toBeGreaterThanOrEqual(100)
        // Every hand adds 26, or 78 for a moon, so the totals stay in step.
        expect(game.totals.reduce((a, b) => a + b) % 26).toBe(0)
      }
    })
  }

  it('Hard beats Very Easy over many hands', () => {
    let hardTotal = 0
    let easyTotal = 0
    for (let seed = 1; seed <= 6; seed++) {
      const game = playGame(['hard', 'very-easy', 'hard', 'very-easy'], seed)
      hardTotal += game.totals[0] + game.totals[2]
      easyTotal += game.totals[1] + game.totals[3]
    }
    expect(hardTotal).toBeLessThan(easyTotal)
  })
})
