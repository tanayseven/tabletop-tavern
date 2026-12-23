import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BASE_DEAL } from './fixtures'
import Hearts from './Hearts.svelte'

/**
 * Which cards you may click, the passing picks and the pacing of the computer
 * seats all live in the component, so it gets a test of its own. jsdom has no
 * layout, so sizing stays in the e2e spec.
 *
 * Every test deals the design doc's base hand and plays against Easy, which
 * never draws on the rng, so each computer card is known in advance.
 */

const COMPUTER_MS = 600
const TRICK_MS = 1000

async function start(level = 'Easy', length = 'To 100 points') {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(Hearts, { props: { deal: BASE_DEAL, rng: () => 0 } })
  await user.click(screen.getByRole('button', { name: level }))
  await user.click(screen.getByRole('button', { name: length }))
  return user
}

function status() {
  return screen.getByRole('status')
}

function hand() {
  return screen.getByRole('group', { name: 'Your hand' })
}

function card(name: string): HTMLButtonElement {
  return within(hand()).getByRole('button', {
    name: new RegExp(`^${name}(,|$)`),
  })
}

/** Passes the three named cards (hand 1 passes left, to West). */
async function pass(user: ReturnType<typeof userEvent.setup>, names: string[]) {
  for (const name of names) await user.click(card(name))
  await user.click(screen.getByRole('button', { name: 'Pass 3 cards' }))
}

describe('Hearts', () => {
  beforeEach(() => {
    location.hash = '#/game/hearts'
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('setup', () => {
    it('asks for one difficulty, then the length of the game', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      render(Hearts)
      for (const level of ['Very Easy', 'Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name: level })).toBeInTheDocument()
      }
      await user.click(screen.getByRole('button', { name: 'Hard' }))
      expect(
        screen.getByRole('button', { name: 'To 100 points' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'To 50 points' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })

    it('deals at once, starting with the pass', async () => {
      await start()
      expect(within(hand()).getAllByRole('button')).toHaveLength(13)
      expect(status()).toHaveTextContent(
        'Choose 3 cards to pass to West (0 of 3 chosen).',
      )
      expect(screen.getByLabelText('Hand: 1')).toBeVisible()
      expect(screen.getByLabelText('Passing: Left')).toBeVisible()
    })
  })

  describe('passing', () => {
    it('needs exactly three cards, refuses a fourth and puts one back', async () => {
      const user = await start()
      const passButton = screen.getByRole('button', { name: 'Pass 3 cards' })
      expect(passButton).toBeDisabled()

      await user.click(card('Ace of hearts'))
      await user.click(card('Jack of hearts'))
      expect(passButton).toBeDisabled()
      await user.click(card('8 of hearts'))
      expect(passButton).toBeEnabled()
      expect(card('Ace of hearts')).toHaveAccessibleName(
        'Ace of hearts, chosen to pass',
      )

      await user.click(card('Ace of clubs'))
      expect(status()).toHaveTextContent(/already chosen 3 cards/)
      expect(card('Ace of clubs')).toHaveAttribute('aria-pressed', 'false')

      await user.click(card('8 of hearts'))
      expect(card('8 of hearts')).toHaveAttribute('aria-pressed', 'false')
      expect(passButton).toBeDisabled()
      expect(status()).toHaveTextContent('(2 of 3 chosen)')
    })

    it('swaps the cards and names the three you were given', async () => {
      const user = await start()
      await pass(user, ['Ace of hearts', 'Jack of hearts', '8 of hearts'])

      // Passing left, you receive from East, whose Easy player passes its
      // three highest: the ace of diamonds, the ace of spades, the King of hearts.
      expect(status()).toHaveTextContent(/^East passed you A♦, A♠, K♥\./)
      expect(within(hand()).getAllByRole('button')).toHaveLength(13)
      expect(
        within(hand()).queryByRole('button', { name: /^Jack of hearts/ }),
      ).toBeNull()
      expect(card('Ace of spades')).toHaveAccessibleName(
        'Ace of spades, passed to you',
      )
    })
  })

  describe('playing', () => {
    /** Passes, then lets West lead the 2♣ and North and East follow. */
    async function toYourTurn() {
      const user = await start()
      await pass(user, ['Ace of hearts', 'Jack of hearts', '8 of hearts'])
      expect(status()).toHaveTextContent(/West is playing…/)
      // Clicks do nothing while it is not your turn.
      expect(card('9 of clubs')).toBeDisabled()
      await vi.advanceTimersByTimeAsync(COMPUTER_MS * 3)
      return user
    }

    it('lets the computer holding the 2♣ lead it on its own', async () => {
      await toYourTurn()
      const trick = screen.getByRole('group', { name: 'Current trick' })
      expect(
        within(trick).getByRole('img', { name: 'West: 2 of clubs' }),
      ).toBeInTheDocument()
      expect(within(trick).getAllByRole('img')).toHaveLength(3)
      expect(status()).toHaveTextContent('Your turn: clubs were led.')
    })

    it('marks the cards you may not play and says why one is refused', async () => {
      const user = await toYourTurn()
      expect(card('3 of diamonds')).toHaveAccessibleName(
        '3 of diamonds, cannot be played now',
      )
      expect(card('3 of diamonds')).toHaveClass('unplayable')
      expect(card('9 of clubs')).not.toHaveClass('unplayable')

      await user.click(card('3 of diamonds'))
      expect(status()).toHaveTextContent(
        'You must follow clubs while you hold any.',
      )
      expect(card('3 of diamonds')).toBeInTheDocument()
    })

    it('plays a legal card, shows the finished trick and its winner', async () => {
      const user = await toYourTurn()
      await user.click(card('Ace of clubs'))

      expect(status()).toHaveTextContent('You take the trick (no points).')
      const trick = screen.getByRole('group', { name: 'Current trick' })
      expect(
        within(trick).getByRole('img', {
          name: 'You: Ace of clubs, takes the trick',
        }),
      ).toBeInTheDocument()
      expect(within(hand()).getAllByRole('button')).toHaveLength(12)

      await vi.advanceTimersByTimeAsync(TRICK_MS)
      expect(within(trick).queryAllByRole('img')).toHaveLength(0)
      expect(status()).toHaveTextContent('Your lead.')
      expect(
        screen.getByRole('group', { name: /^You, 12 cards, total 0/ }),
      ).toBeInTheDocument()
    })

    it('keeps a keyboard player in the hand as buttons come and go', async () => {
      const user = await start()
      for (const name of ['Ace of hearts', 'Jack of hearts', '8 of hearts']) {
        await user.click(card(name))
      }
      screen.getByRole('button', { name: 'Pass 3 cards' }).focus()
      await user.keyboard('{Enter}')
      // The Pass button hides itself; focus waits on the hand, not the page.
      expect(document.activeElement).toBe(hand())

      await vi.advanceTimersByTimeAsync(COMPUTER_MS * 3)
      // Your turn: focus lands on the first card you may play.
      expect(document.activeElement).toBe(card('4 of clubs'))

      await user.keyboard('{Enter}')
      expect(document.activeElement).toBe(hand())
    })

    it('refuses a heart lead before hearts are broken', async () => {
      const user = await toYourTurn()
      await user.click(card('Ace of clubs'))
      await vi.advanceTimersByTimeAsync(TRICK_MS)

      await user.click(card('King of hearts'))
      expect(status()).toHaveTextContent(/Hearts are not broken yet/)
      expect(screen.getByLabelText('♥ broken: No')).toBeInTheDocument()
    })
  })

  it('keeps the end-of-game buttons mounted but inert while playing', async () => {
    await start()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    expect(playAgain).toBeInTheDocument()
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('gives every seat a spoken summary, marking the one to play', async () => {
    const user = await start()
    await pass(user, ['Ace of hearts', 'Jack of hearts', '8 of hearts'])
    expect(
      screen.getByRole('group', {
        name: 'West, 13 cards, total 0, 0 this hand, to play',
      }),
    ).toBeInTheDocument()
  })
})
