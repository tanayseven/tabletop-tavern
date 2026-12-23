import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHAIN, chainGame, gameFor } from './fixtures'
import { play, type Game } from './game'
import { forgetOptions } from './session'
import TriPeaksSolitaire from './TriPeaksSolitaire.svelte'

/**
 * Which cards are buttons, what each is called, and when the end-of-game row
 * opens up are all decided here rather than in the rules, so they are tested
 * through the component. jsdom has no layout, so sizing stays in the e2e
 * spec.
 */

const SEVENS = {
  tableau: { 18: '8S', 19: '6C', 20: '7S', 21: '9D', 22: '8H' },
  pile: '7H',
}

function table() {
  return screen.getByRole('group', { name: 'TriPeaks table' })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function score() {
  const tiles = screen.getByRole('group', { name: 'Game stats' })
  const labels = within(tiles)
    .getAllByRole('group')
    .map((tile) => tile.getAttribute('aria-label'))
  return [...labels, document.querySelector('.deal')?.textContent].join(' · ')
}

function endgame() {
  return document.querySelector('.endgame') as HTMLElement
}

function openOn(start: Game) {
  const user = userEvent.setup()
  render(TriPeaksSolitaire, { start })
  return user
}

describe('TriPeaksSolitaire options', () => {
  beforeEach(() => {
    location.hash = '#/game/tripeaks-solitaire'
    forgetOptions()
  })

  it('starts with King and Ace connecting and a deal number', () => {
    render(TriPeaksSolitaire, { rng: () => 0 })
    expect(
      screen.getByRole('radio', { name: 'King and Ace connect' }),
    ).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Deal number' })).toHaveValue(
      '1',
    )
  })

  it('deals the chosen number, showing only the bottom row face up', async () => {
    const user = userEvent.setup()
    render(TriPeaksSolitaire, { rng: () => 0 })
    const input = screen.getByRole('textbox', { name: 'Deal number' })
    await user.clear(input)
    await user.type(input, '42')
    await user.click(screen.getByRole('button', { name: 'Deal' }))

    expect(score()).toBe('Score: 0 · Run: 0 · Peaks: 0 of 3 · Deal 42')
    // Ten face-up cards and the stock are the only buttons on the table.
    const buttons = within(table()).getAllByRole('button')
    expect(buttons).toHaveLength(11)
    expect(
      within(table()).getAllByRole('img', { name: 'Face-down card' }),
    ).toHaveLength(18)
    expect(
      within(table()).getByRole('button', {
        name: 'Stock, 23 cards left. Turn one over',
      }),
    ).toBeInTheDocument()
    expect(
      within(table()).getByRole('img', { name: /^Pile: / }),
    ).toBeInTheDocument()
  })

  it('refuses to deal a number that is not a deal', async () => {
    const user = userEvent.setup()
    render(TriPeaksSolitaire, { rng: () => 0 })
    const input = screen.getByRole('textbox', { name: 'Deal number' })
    await user.clear(input)
    await user.type(input, 'abc')
    expect(screen.getByRole('button', { name: 'Deal' })).toBeDisabled()
  })

  it('remembers the option and offers the next deal when opened again', async () => {
    const user = userEvent.setup()
    const first = render(TriPeaksSolitaire, { rng: () => 0 })
    await user.click(
      screen.getByRole('radio', { name: "King and Ace don't connect" }),
    )
    await user.click(screen.getByRole('button', { name: 'Deal' }))
    first.unmount()

    render(TriPeaksSolitaire, { rng: () => 0.5 })
    expect(
      screen.getByRole('radio', { name: "King and Ace don't connect" }),
    ).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Deal number' })).toHaveValue(
      '2',
    )
  })

  it('goes back to the menu from the options screen', async () => {
    const user = userEvent.setup()
    render(TriPeaksSolitaire)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })
})

describe('TriPeaksSolitaire play', () => {
  beforeEach(() => {
    location.hash = '#/game/tripeaks-solitaire'
    forgetOptions()
  })

  it('names the pile and the ranks that fit', () => {
    openOn(gameFor(SEVENS))
    expect(status()).toBe(
      'Pile: 7 of hearts. Play a 6 or an 8, or turn a card from the stock.',
    )
  })

  it('announces face-up cards by rank and suit', () => {
    openOn(gameFor(SEVENS))
    for (const name of [
      '8 of spades',
      '6 of clubs',
      '7 of spades',
      '9 of diamonds',
      '8 of hearts',
    ]) {
      expect(within(table()).getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('plays a card that fits with one click and scores it', async () => {
    const user = openOn(gameFor(SEVENS))
    await user.click(screen.getByRole('button', { name: '8 of spades' }))

    expect(
      screen.queryByRole('button', { name: '8 of spades' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Pile: 8 of spades' })).toBeVisible()
    expect(status()).toBe(
      'Played the 8 of spades for 1 point. Pile: 8 of spades. Play a 7 or a 9, or turn a card from the stock.',
    )
    expect(score()).toMatch(/^Score: 1 · Run: 1 /)
  })

  it('refuses a card that does not fit, with a reason', async () => {
    const user = openOn(gameFor(SEVENS))
    await user.click(screen.getByRole('button', { name: '7 of spades' }))

    expect(
      screen.getByRole('button', { name: '7 of spades' }),
    ).toBeInTheDocument()
    expect(status()).toMatch(
      /^The 7 of spades can't go on the 7 of hearts: it must be one rank higher or lower\./,
    )
    expect(score()).toMatch(/^Score: 0 /)
  })

  it('turns a stock card, ending the run', async () => {
    const user = openOn(gameFor({ ...SEVENS, stockFirst: ['5H'] }))
    await user.click(screen.getByRole('button', { name: '8 of spades' }))
    await user.click(screen.getByRole('button', { name: /^Stock, 23 cards/ }))

    expect(screen.getByRole('img', { name: 'Pile: 5 of hearts' })).toBeVisible()
    expect(
      screen.getByRole('button', { name: /^Stock, 22 cards/ }),
    ).toBeInTheDocument()
    expect(score()).toMatch(/^Score: 1 · Run: 0 /)
  })

  it('keeps the end-of-game buttons hidden and inert until the game ends', async () => {
    const start = chainGame()
    // All but the last card, so one click wins.
    let game = start
    for (const place of CHAIN.slice(0, -1)) game = play(game, place).game
    const user = openOn(game)

    expect(endgame()).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(endgame().inert).toBe(true)

    const lastCard = within(table()).getAllByRole('button')[0]
    await user.click(lastCard)

    expect(status()).toMatch(/^All three peaks cleared — you win! Final score/)
    expect(endgame()).not.toHaveClass('hidden')
    expect(endgame().inert).toBe(false)
    expect(screen.getByRole('button', { name: /^Stock, / })).toBeDisabled()
  })

  it('deals the next number with the same option and a score of 0 on Deal Again', async () => {
    let game = gameFor({ ...SEVENS, connect: false })
    game = { ...game, deal: 41 }
    for (const place of [18]) game = play(game, place).game
    // Force the end: an empty stock with nothing that fits.
    const user = openOn({ ...game, result: 'lost' })

    await user.click(screen.getByRole('button', { name: 'Deal Again' }))
    expect(score()).toBe('Score: 0 · Run: 0 · Peaks: 0 of 3 · Deal 42')
    expect(status()).toMatch(/^Pile: /)
    expect(endgame()).toHaveClass('hidden')
  })

  it('abandons a game part-way through with New Deal', async () => {
    const user = openOn({ ...gameFor(SEVENS), deal: 7 })
    await user.click(screen.getByRole('button', { name: '8 of spades' }))
    await user.click(screen.getByRole('button', { name: 'New Deal' }))

    expect(score()).toBe('Score: 0 · Run: 0 · Peaks: 0 of 3 · Deal 8')
    expect(status()).not.toMatch(/^Played/)
  })

  it('returns to the menu from the end of the game', async () => {
    const user = openOn({ ...gameFor(SEVENS), result: 'lost' })
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })

  it('reports a loss with the final score', () => {
    openOn({ ...gameFor(SEVENS), result: 'lost', score: 9, peaksCleared: 1 })
    expect(status()).toBe(
      'No moves left and the stock is empty — game over. Final score 9, 1 of 3 peaks cleared.',
    )
    for (const card of within(table()).getAllByRole('button')) {
      expect(card).toBeDisabled()
    }
  })
})
