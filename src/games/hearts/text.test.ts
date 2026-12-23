import { describe, expect, it } from 'vitest'
import { cards } from './cards'
import { BASE_DEAL, LEAD_DEAL, plays, position } from './fixtures'
import { collectTrick, passCards, playCard, startHand, type Game } from './game'
import { back, EMPTY_SETUP, stepFor } from './setup'
import { describeStat } from '../shared/hud/stat'
import { handSummary, resultText, statsOf, statusText } from './text'

describe('the status line', () => {
  it('counts your picks while passing, naming who receives them', () => {
    const game = startHand({ hands: BASE_DEAL })
    expect(statusText(game, 1)).toBe(
      'Choose 3 cards to pass to West (1 of 3 chosen).',
    )
    const across = startHand({ hands: BASE_DEAL, handNumber: 3 })
    expect(statusText(across, 0)).toMatch(/to North/)
  })

  it('names the cards you were passed, and who from', () => {
    const game = passCards(startHand({ hands: BASE_DEAL }), [
      cards('AC QD AH'),
      cards('KD KS 10H'),
      cards('KC QS QH'),
      cards('AD AS KH'),
    ])
    expect(statusText(game, 0)).toMatch(/^East passed you A♦, A♠, K♥\./)
  })

  it('says whose turn it is and which suit was led', () => {
    let game = startHand({ hands: BASE_DEAL, handNumber: 4 })
    expect(statusText(game, 0)).toBe('West is playing…')
    game = playCard(game, '2C')
    expect(statusText(game, 0)).toBe('North is playing, clubs led…')
    game = playCard(playCard(game, '3C'), '7C')
    expect(statusText(game, 0)).toBe('Your turn: clubs were led.')
  })

  it('tells you to lead the 2♣ when you hold it', () => {
    const game = startHand({ hands: LEAD_DEAL, handNumber: 4 })
    expect(statusText(game, 0)).toBe('Your lead: lead the 2♣.')
  })

  it('announces who took the trick and for how many points', () => {
    let game: Game = position({
      hands: [cards('2D'), cards('3D'), cards('4H'), cards('5D')],
      heartsBroken: true,
      turn: 0,
    })
    for (const card of cards('2D 3D 4H 5D')) game = playCard(game, card)
    expect(statusText(game, 0)).toBe('East takes the trick (1 point).')

    let yours: Game = position({
      hands: [cards('AD'), cards('3D'), cards('4D'), cards('5D')],
      turn: 0,
    })
    for (const card of cards('AD 3D 4D 5D')) yours = playCard(yours, card)
    expect(statusText(yours, 0)).toBe('You take the trick (no points).')
    expect(statusText(collectTrick(yours), 0)).toBe('Your lead.')
  })
})

describe('the hand and game summaries', () => {
  const scored = (overrides: Partial<Game>): Game =>
    position({ hands: [[], [], [], []], ...overrides })

  it('lists each seat’s score for the hand', () => {
    const game = scored({ handScores: [3, 13, 0, 10], phase: 'hand-over' })
    expect(handSummary(game)).toBe('You 3, West 13, North 0, East 10.')
    expect(statusText({ ...game, handNumber: 1 }, 0)).toBe(
      'Hand 1: You 3, West 13, North 0, East 10. The next hand passes to the right.',
    )
    expect(statusText({ ...game, handNumber: 3 }, 0)).toMatch(
      /has no passing\.$/,
    )
  })

  it('calls out a moon', () => {
    const game = scored({ handScores: [26, 26, 0, 26], moon: 2 })
    expect(handSummary(game)).toBe(
      'North shot the moon! Everyone else takes 26.',
    )
  })

  it('names the winner, or the winners sharing it', () => {
    const over = (totals: number[]) =>
      scored({ totals, phase: 'game-over', handScores: [0, 0, 0, 0] })
    expect(resultText(over([40, 101, 60, 70]))).toBe('You win with 40!')
    expect(resultText(over([60, 101, 40, 70]))).toBe('North wins with 40.')
    expect(resultText(over([40, 101, 40, 70]))).toBe(
      'You and North share the win with 40.',
    )
    expect(resultText(over([40, 40, 40, 101]))).toBe(
      'You, West and North share the win with 40.',
    )
    expect(statusText(over([40, 101, 60, 70]), 0)).toBe(
      'Game over. You 0, West 0, North 0, East 0. You win with 40!',
    )
  })
})

describe('the tiles', () => {
  it('says which hand, the passing and whether hearts are broken', () => {
    const game = startHand({ hands: BASE_DEAL, handNumber: 2 })
    expect(statsOf(game).map(describeStat)).toEqual([
      'Hand: 2',
      'Passing: Right',
      '♥ broken: No',
    ])
    expect(
      statsOf({
        ...game,
        handNumber: 4,
        heartsBroken: true,
        trick: plays(''),
      }).map(describeStat),
    ).toEqual(['Hand: 4', 'Passing: None', '♥ broken: Yes'])
  })
})

describe('the setup screens', () => {
  it('goes difficulty, then length, then play', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('difficulty')
    expect(stepFor({ difficulty: 'hard', target: null })).toBe('length')
    expect(stepFor({ difficulty: 'hard', target: 50 })).toBe('play')
  })

  it('steps back one screen at a time, then to the menu', () => {
    expect(back({ difficulty: 'hard', target: 50 })).toEqual({
      difficulty: 'hard',
      target: null,
    })
    expect(back({ difficulty: 'hard', target: null })).toEqual(EMPTY_SETUP)
    expect(back(EMPTY_SETUP)).toBeNull()
  })
})
