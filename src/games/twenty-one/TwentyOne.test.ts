import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import TwentyOne from './TwentyOne.svelte'
import { rigged, type Rig } from './fixtures'
import { seededRng } from '../shared/random'

/**
 * The rules are covered in game.test.ts; this covers what only the component
 * decides -- which buttons are live, what the cards and tally show and say,
 * and the rows that are hidden but keep their space. jsdom has no layout, so
 * sizing stays in the e2e spec.
 */

function status() {
  return document.querySelector('.status') as HTMLElement
}

function felt() {
  return screen.getByRole('group', { name: 'Cards in play' })
}

/** The hands won, lost and tied, as their tiles are read out. */
function tally() {
  return ['Won', 'Lost', 'Tied']
    .map((name) =>
      screen
        .getByLabelText(new RegExp(`^${name}: \\d+$`))
        .getAttribute('aria-label'),
    )
    .join(' · ')
}

function button(name: string) {
  return screen.getByRole('button', { name, hidden: true })
}

/** Opens on a rigged deal, skipping the options screen. */
function open(rig: Rig) {
  const user = userEvent.setup()
  render(TwentyOne, {
    props: { start: rigged(rig), rng: seededRng(1), dealerDelay: 0 },
  })
  return user
}

async function settled() {
  await screen.findByText(/Press Deal to play again\./)
}

describe('Twenty-One', () => {
  beforeEach(() => {
    location.hash = '#/game/twenty-one'
  })

  describe('the options screen', () => {
    it('pre-selects six decks and starts with an empty tally', async () => {
      const user = userEvent.setup()
      render(TwentyOne, { props: { rng: seededRng(1) } })

      expect(screen.getByRole('button', { name: '6 decks' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(screen.getByRole('button', { name: 'Start' }))

      expect(status()).toHaveTextContent('Press Deal to start.')
      expect(tally()).toBe('Won: 0 · Lost: 0 · Tied: 0')
      expect(screen.getByLabelText('Shoe of 312: 312')).toBeInTheDocument()
    })

    it('starts a one-deck shoe when one deck is chosen', async () => {
      const user = userEvent.setup()
      render(TwentyOne, { props: { rng: seededRng(1) } })
      await user.click(screen.getByRole('button', { name: '1 deck' }))
      expect(screen.getByRole('button', { name: '1 deck' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(screen.getByRole('button', { name: 'Start' }))
      expect(screen.getByLabelText('Shoe of 52: 52')).toBeInTheDocument()
    })

    it('goes back to the menu', async () => {
      const user = userEvent.setup()
      render(TwentyOne)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })
  })

  it('offers nothing to wager: no chips, bets or limits anywhere', () => {
    open({ top: ['TS', '9H', '7D', '8C'] })
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/chip|bet|wager|stake|pay/i)
    const names = screen
      .getAllByRole('button', { hidden: true })
      .map((b) => b.textContent?.trim())
    expect(names).toEqual(['History', 'Deal', 'Hit', 'Stand', 'Split'])
  })

  it('deals a hand and hides the dealer’s second card', async () => {
    const user = open({ top: ['TS', '9H', '7D', '8C'] })
    await user.click(button('Deal'))

    const dealer = within(felt()).getByRole('region', { name: /^Dealer/ })
    expect(
      within(dealer).getByRole('img', { name: '9 of hearts' }),
    ).toBeInTheDocument()
    expect(
      within(dealer).getByRole('img', { name: 'Face-down card' }),
    ).toBeInTheDocument()
    expect(dealer).toHaveTextContent('Showing 9')
    expect(status()).toHaveTextContent(
      'Your hand: 17. Dealer shows 9. Hit or stand?',
    )
  })

  it('hits, updating the total, and it stays the player’s turn', async () => {
    const user = open({ deal: true, top: ['2S', '9H', '3D', '7C', '4H'] })
    await user.click(button('Hit'))
    expect(
      within(felt()).getByRole('img', { name: '4 of hearts' }),
    ).toBeInTheDocument()
    expect(status()).toHaveTextContent('Your hand: 9.')
  })

  it('stands, lets the dealer play, and counts the hand', async () => {
    const user = open({ deal: true, top: ['TS', '9H', '8D', '8C'] })
    await user.click(button('Stand'))
    await settled()

    expect(status()).toHaveTextContent(
      'You won this hand. Press Deal to play again.',
    )
    expect(felt()).toHaveTextContent('Win')
    expect(tally()).toBe('Won: 1 · Lost: 0 · Tied: 0')
    expect(button('Deal')).toBeEnabled()
  })

  it('shows the Deal row only between rounds', async () => {
    const user = open({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    const dealRow = button('Deal').closest('.set') as HTMLElement
    const playRow = button('Hit').closest('.set') as HTMLElement
    expect(dealRow.inert).toBe(true)
    expect(dealRow).toHaveClass('hidden')
    expect(playRow.inert).toBe(false)

    await user.click(button('Stand'))
    await settled()
    expect(dealRow.inert).toBe(false)
    expect(playRow.inert).toBe(true)
  })

  it('disables Split for a King and a Queen and enables it for a pair', async () => {
    open({ deal: true, top: ['KS', '9H', 'QD', '7C'] })
    expect(button('Split')).toBeDisabled()
  })

  it('marks the hand in play after a split and counts both hands', async () => {
    const user = open({
      deal: true,
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
    })
    expect(button('Split')).toBeEnabled()
    await user.click(button('Split'))

    expect(status()).toHaveTextContent(
      'Hand 1 of 2: 18. Dealer shows 9. Hit or stand?',
    )
    const first = screen.getByRole('region', { name: /^Hand 1 of 2/ })
    expect(first).toHaveClass('in-play')
    expect(first).toHaveTextContent('in play')

    await user.click(button('Stand'))
    expect(status()).toHaveTextContent('Hand 2 of 2: 13.')
    expect(screen.getByRole('region', { name: /^Hand 2 of 2/ })).toHaveClass(
      'in-play',
    )

    await user.click(button('Stand'))
    await settled()
    expect(status()).toHaveTextContent('This round: 1 won, 1 lost.')
    expect(tally()).toBe('Won: 1 · Lost: 1 · Tied: 0')
  })

  it('settles a natural at once as a win', async () => {
    const user = open({ top: ['AS', '9H', 'KD', '7C'] })
    await user.click(button('Deal'))
    expect(felt()).toHaveTextContent('Natural 21')
    expect(felt()).toHaveTextContent('Win')
    expect(tally()).toBe('Won: 1 · Lost: 0 · Tied: 0')
  })

  it('says the dealer checked under an ace', async () => {
    const user = open({ top: ['TS', 'AH', '7D', '5C'] })
    await user.click(button('Deal'))
    expect(
      screen.getByText('The dealer checked for a natural and has none.'),
    ).toBeInTheDocument()
  })

  it('keeps the tally going from round to round', async () => {
    const user = open({
      tally: { won: 2, lost: 1, tied: 0 },
      deal: true,
      top: ['TS', '9H', '7D', 'TC'],
    })
    expect(tally()).toBe('Won: 2 · Lost: 1 · Tied: 0')
    await user.click(button('Stand'))
    await settled()
    expect(tally()).toBe('Won: 2 · Lost: 2 · Tied: 0')
  })

  it('moves focus to the live row when the pressed button is hidden', async () => {
    const user = open({ top: ['TS', '9H', '7D', '8C'] })
    button('Deal').focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(button('Hit'))
  })

  it('moves focus on when the pressed button switches itself off', async () => {
    // A split of eights against a 9 leaves the first hand on 11: Split turns
    // off, and focus moves on to Hit.
    const user = open({
      deal: true,
      top: ['8S', '9H', '8D', '7C', '3H', 'TS'],
    })
    button('Split').focus()
    await user.keyboard('{Enter}')
    expect(button('Split')).toBeDisabled()
    expect(document.activeElement).toBe(button('Hit'))
  })
})
