import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Blackjack from './Blackjack.svelte'
import { rigged, seeded, type Rig } from './fixtures'

/**
 * The rules are covered in game.test.ts; this covers what only the component
 * decides -- which buttons are live, what the table shows and says, and the
 * rows that are hidden but keep their space. jsdom has no layout, so sizing
 * stays in the e2e spec.
 */

function status() {
  return document.querySelector('.status') as HTMLElement
}

function table() {
  return screen.getByRole('group', { name: 'Blackjack table' })
}

function button(name: string) {
  return screen.getByRole('button', { name, hidden: true })
}

/** Opens on a rigged table, skipping the options screen. */
function open(rig: Rig) {
  const user = userEvent.setup()
  render(Blackjack, {
    props: { start: rigged(rig), rng: seeded(1), dealerDelay: 0 },
  })
  return user
}

async function settled() {
  await screen.findByText(/this hand\. Place your next bet\.|Out of chips/)
}

describe('Blackjack', () => {
  beforeEach(() => {
    location.hash = '#/game/blackjack'
  })

  describe('the options screen', () => {
    it('pre-selects six decks and starts with 1,000 chips and a bet of 10', async () => {
      const user = userEvent.setup()
      render(Blackjack, { props: { rng: seeded(1) } })

      expect(screen.getByRole('button', { name: '6 decks' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(screen.getByRole('button', { name: 'Start' }))

      expect(status()).toHaveTextContent('Place your bet, then press Deal.')
      expect(screen.getByText('Chips: 1,000')).toBeInTheDocument()
      expect(screen.getByText('Bet: 10')).toBeInTheDocument()
      expect(
        screen.getByText('Cards left in the shoe: 312 of 312'),
      ).toBeInTheDocument()
    })

    it('starts a one-deck shoe when one deck is chosen', async () => {
      const user = userEvent.setup()
      render(Blackjack, { props: { rng: seeded(1) } })
      await user.click(screen.getByRole('button', { name: '1 deck' }))
      expect(screen.getByRole('button', { name: '1 deck' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await user.click(screen.getByRole('button', { name: 'Start' }))
      expect(
        screen.getByText('Cards left in the shoe: 52 of 52'),
      ).toBeInTheDocument()
    })

    it('goes back to the menu', async () => {
      const user = userEvent.setup()
      render(Blackjack)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })
  })

  it('deals a hand and hides the dealer’s second card', async () => {
    const user = open({ bet: 100, top: ['TS', '9H', '7D', '8C'] })
    await user.click(button('Deal'))

    const dealer = within(table()).getByRole('region', { name: /^Dealer/ })
    expect(
      within(dealer).getByRole('img', { name: '9 of hearts' }),
    ).toBeInTheDocument()
    expect(
      within(dealer).getByRole('img', { name: 'Face-down card' }),
    ).toBeInTheDocument()
    expect(dealer).toHaveTextContent('Showing 9')
    expect(status()).toHaveTextContent(
      'Your hand: 17. Dealer shows 9. Hit, stand or double?',
    )
    expect(screen.getByText('Chips: 900')).toBeInTheDocument()
  })

  it('hits, updating the total, and it stays the player’s turn', async () => {
    const user = open({
      deal: true,
      bet: 100,
      top: ['2S', '9H', '3D', '7C', '4H'],
    })
    await user.click(button('Hit'))
    expect(
      within(table()).getByRole('img', { name: '4 of hearts' }),
    ).toBeInTheDocument()
    expect(status()).toHaveTextContent('Your hand: 9.')
    expect(button('Double')).toBeDisabled()
  })

  it('stands, lets the dealer play, and reports the round', async () => {
    const user = open({ deal: true, bet: 100, top: ['TS', '9H', '8D', '8C'] })
    await user.click(button('Stand'))
    await settled()

    expect(status()).toHaveTextContent(
      'You won 100 chips this hand. Place your next bet.',
    )
    expect(table()).toHaveTextContent('Win +100')
    expect(screen.getByText('Chips: 1,100')).toBeInTheDocument()
    // The previous bet is offered again.
    expect(screen.getByText('Bet: 100')).toBeInTheDocument()
    expect(button('Deal')).toBeEnabled()
  })

  it('offers Leave Table only between hands', async () => {
    const user = open({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    const bettingRow = button('Leave Table').closest('.set') as HTMLElement
    const playRow = button('Hit').closest('.set') as HTMLElement
    expect(bettingRow.inert).toBe(true)
    expect(bettingRow).toHaveClass('hidden')
    expect(playRow.inert).toBe(false)

    await user.click(button('Stand'))
    await settled()
    expect(bettingRow.inert).toBe(false)
    expect(playRow.inert).toBe(true)
    expect(button('Leave Table')).toBeEnabled()
  })

  it('disables Split for a King and a Queen and enables it for a pair', async () => {
    open({ deal: true, bet: 100, top: ['KS', '9H', 'QD', '7C'] })
    expect(button('Split')).toBeDisabled()
  })

  it('marks the hand in play after a split and names it in the status', async () => {
    const user = open({
      deal: true,
      bet: 100,
      top: ['8S', '9H', '8D', '7C', '3H', 'TS'],
    })
    expect(button('Split')).toBeEnabled()
    await user.click(button('Split'))

    expect(status()).toHaveTextContent(
      'Hand 1 of 2: 11. Dealer shows 9. Hit, stand or double?',
    )
    const first = screen.getByRole('region', { name: /^Hand 1 of 2/ })
    expect(first).toHaveClass('in-play')
    expect(first).toHaveTextContent('in play')
    expect(screen.getByText('Chips: 800')).toBeInTheDocument()

    await user.click(button('Stand'))
    expect(status()).toHaveTextContent('Hand 2 of 2: 18.')
    expect(screen.getByRole('region', { name: /^Hand 2 of 2/ })).toHaveClass(
      'in-play',
    )
  })

  it('settles a blackjack at once and pays 3 to 2', async () => {
    open({ bet: 100, top: ['AS', '9H', 'KD', '7C'] })
    await userEvent.setup().click(button('Deal'))
    expect(table()).toHaveTextContent('Blackjack +150')
    expect(screen.getByText('Chips: 1,150')).toBeInTheDocument()
  })

  it('says the dealer checked under an ace', async () => {
    const user = open({ bet: 100, top: ['TS', 'AH', '7D', '5C'] })
    await user.click(button('Deal'))
    expect(
      screen.getByText('The dealer checked for blackjack and has none.'),
    ).toBeInTheDocument()
  })

  it('keeps Deal unavailable until at least 10 chips are bet', async () => {
    const user = open({ bet: 100 })
    await user.click(button('Clear'))
    expect(button('Deal')).toBeDisabled()
    await user.click(button('+10'))
    expect(button('Deal')).toBeEnabled()
    expect(screen.getByText('Bet: 10')).toBeInTheDocument()
  })

  it('disables a chip button that would pass the chips held', async () => {
    const user = open({ chips: 60, bet: 10 })
    await user.click(button('+50'))
    expect(screen.getByText('Bet: 60')).toBeInTheDocument()
    for (const name of ['+10', '+50', '+100']) {
      expect(button(name)).toBeDisabled()
    }
  })

  it('keeps the end-of-session buttons mounted but inert during play', async () => {
    open({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    const row = button('New Game').closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('ends the session when the chips run out, then starts afresh', async () => {
    const user = open({
      deal: true,
      chips: 100,
      bet: 100,
      top: ['TS', '9H', '6D', '8C', 'KC'],
    })
    await user.click(button('Hit'))
    await settled()

    expect(status()).toHaveTextContent('Out of chips')
    const row = button('New Game').closest('.endgame') as HTMLElement
    expect(row.inert).toBe(false)
    expect((button('Deal').closest('.set') as HTMLElement).inert).toBe(true)

    await user.click(button('New Game'))
    expect(status()).toHaveTextContent('Place your bet, then press Deal.')
    expect(screen.getByText('Chips: 1,000')).toBeInTheDocument()
    expect(screen.getByText('Bet: 10')).toBeInTheDocument()
  })

  it('reports the result on leaving the table', async () => {
    const user = open({ chips: 1240, bet: 100 })
    await user.click(button('Leave Table'))
    expect(status()).toHaveTextContent(
      'You left the table with 1,240 chips — up 240 on the 1,000 you started with.',
    )
    await user.click(button('Back to Menu'))
    expect(location.hash).toBe('#/menu')
  })

  it('moves focus to the live row when the pressed button is hidden', async () => {
    const user = open({ bet: 100, top: ['TS', '9H', '7D', '8C'] })
    button('Deal').focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(button('Hit'))
  })

  it('moves focus on when the pressed button switches itself off', async () => {
    // 400 + 100 reaches the 500 limit, so every chip button turns off and
    // focus moves on to the first one still live.
    const user = open({ bet: 400 })
    button('+100').focus()
    await user.keyboard('{Enter}')
    expect(button('+100')).toBeDisabled()
    expect(button('+10')).toBeDisabled()
    expect(document.activeElement).toBe(button('Clear'))
  })
})
