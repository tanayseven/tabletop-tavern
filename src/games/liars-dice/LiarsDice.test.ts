import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import LiarsDice from './LiarsDice.svelte'

/**
 * Who may bid, what the controls allow, which dice are hidden and the computer
 * players' turns all live in the component, so it gets a test of its own.
 * jsdom has no layout, so sizing stays in the e2e spec.
 */

/** The computer's pause is 650ms; give each wait for it some room. */
const COMPUTER = { timeout: 3_000 }

/**
 * A die that comes up these faces in order and then keeps showing the last.
 * The opening roll takes the first ones, one per player, then each hand is
 * dealt in seat order.
 */
function dice(...values: number[]): Rng {
  let i = 0
  return () => {
    const value = values[Math.min(i++, values.length - 1)]
    return (value - 1) / 6 + 0.01
  }
}

/**
 * Two players against Medium, who never uses the rng. You roll 6 and Computer
 * A 2 in the opening, so you bid first; `hands` are dealt after that.
 */
async function start(rng: Rng, players = 2, level = 'Medium') {
  const user = userEvent.setup()
  render(LiarsDice, { props: { rng } })

  await user.click(screen.getByRole('button', { name: `${players} players` }))
  await user.click(screen.getByRole('button', { name: level }))
  await user.click(screen.getByRole('button', { name: 'Roll for first bid' }))
  await user.click(screen.getByRole('button', { name: 'Start' }))
  return user
}

function status(): string {
  return document.querySelector('.status')!.textContent!.trim()
}

function diceOf(name: string): string[] {
  const group = screen.getByRole('group', { name })
  return within(group)
    .getAllByRole('img')
    .map((die) => die.getAttribute('aria-label')!)
}

const bidButton = () => screen.getByRole('button', { name: /^Bid / })
const liarButton = () => screen.getByRole('button', { name: 'Liar!' })
const nextButton = () => screen.getByRole('button', { name: 'Next round' })

/**
 * Picks a face and moves the quantity to `quantity` -- or as far as it goes,
 * for `Infinity` -- then bids it.
 */
async function bidFor(
  user: ReturnType<typeof userEvent.setup>,
  quantity: number,
  face: number,
) {
  await user.click(
    screen.getByRole('button', { name: new RegExp(`^Face ${face},`) }),
  )
  const more = screen.getByRole('button', { name: 'More dice' })
  const fewer = screen.getByRole('button', { name: 'Fewer dice' })
  const amount = () => Number(screen.getByLabelText('Quantity').textContent)
  while (amount() < quantity && !(more as HTMLButtonElement).disabled) {
    await user.click(more)
  }
  while (amount() > quantity) await user.click(fewer)
  await user.click(bidButton())
}

describe("Liar's Dice", () => {
  beforeEach(() => {
    location.hash = '#/game/liars-dice'
  })

  describe('setup', () => {
    it('asks for players, then one difficulty with four levels', async () => {
      const user = userEvent.setup()
      render(LiarsDice)
      for (const n of [2, 3, 4]) {
        expect(
          screen.getByRole('button', { name: `${n} players` }),
        ).toBeInTheDocument()
      }
      expect(
        screen.queryByRole('button', { name: 'Player vs Player' }),
      ).toBeNull()

      await user.click(screen.getByRole('button', { name: '3 players' }))
      for (const level of ['Very Easy', 'Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name: level })).toBeInTheDocument()
      }
      // Strong but beatable: the difficulty screen promises nothing more.
      expect(screen.queryByText(/perfect|unbeatable/i)).toBeNull()
    })

    it('shows the opening roll, re-rolling only the tied players', async () => {
      const user = userEvent.setup()
      // You and Computer B tie on 5; B wins the re-roll.
      render(LiarsDice, { props: { rng: dice(5, 3, 5, 2, 4, 3) } })
      await user.click(screen.getByRole('button', { name: '3 players' }))
      await user.click(screen.getByRole('button', { name: 'Medium' }))
      await user.click(
        screen.getByRole('button', { name: 'Roll for first bid' }),
      )

      expect(
        screen.getByText(/You 5, Computer A 3, Computer B 5\./),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/Tie, rolled again: You 2, Computer B 4\./),
      ).toBeInTheDocument()
      expect(screen.getByText(/Computer B bids first\./)).toBeInTheDocument()
    })

    it('rolls again rather than replaying after Back', async () => {
      const user = userEvent.setup()
      render(LiarsDice, { props: { rng: dice(6, 2, 3, 4) } })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      await user.click(screen.getByRole('button', { name: 'Easy' }))
      await user.click(
        screen.getByRole('button', { name: 'Roll for first bid' }),
      )
      expect(screen.getByText(/You bid first/)).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(
        screen.getByRole('button', { name: 'Roll for first bid' }),
      )
      expect(screen.getByText(/You 3, Computer A 4/)).toBeInTheDocument()
      expect(screen.getByText(/Computer A bids first/)).toBeInTheDocument()
    })
  })

  describe('play', () => {
    // Opening 6 v 2; you hold 2 2 3 4 5, Computer A holds 6 6 6 6 6.
    const table = () => dice(6, 2, 2, 2, 3, 4, 5, 6, 6, 6, 6, 6)

    it("shows your dice and hides everyone else's", async () => {
      await start(table())
      expect(diceOf('Your dice')).toEqual(['2', '2', '3', '4', '5'])
      expect(diceOf("Computer A's dice")).toEqual(Array(5).fill('hidden die'))
    })

    it('names whose turn it is and who won the opening roll', async () => {
      await start(table())
      expect(status()).toMatch(/^You won the opening roll with a 6\./)
      expect(status()).toMatch(/Your turn — open the bidding\./)
      expect(
        screen.getByRole('group', { name: /^You, 5 dice, to bid/ }),
      ).toBeInTheDocument()
    })

    it("won't let the first bidder call Liar, or open on ones", async () => {
      const user = await start(table())
      expect(liarButton()).toBeDisabled()

      await user.click(screen.getByRole('button', { name: /^Face 1,/ }))
      expect(bidButton()).toBeDisabled()
      expect(
        screen.getByText(/opening bid of a round can't be on ones/),
      ).toBeInTheDocument()
    })

    it('marks the selected face beyond colour', async () => {
      const user = await start(table())
      const four = screen.getByRole('button', { name: 'Face 4, fours' })
      await user.click(four)
      expect(four).toHaveAttribute('aria-pressed', 'true')
      expect(four).toHaveClass('selected')
    })

    it('passes the turn on, and the computer bids after a pause', async () => {
      const user = await start(table())
      await bidFor(user, 2, 2)

      expect(status()).toMatch(/You bid 2 twos\. Computer A is thinking…/)
      expect(screen.getByLabelText('Current bid: 2 twos')).toBeInTheDocument()
      expect(screen.getByLabelText('Dice in play: 10')).toBeInTheDocument()
      expect(bidButton()).toBeDisabled()
      await waitFor(
        () => expect(status()).toMatch(/^Computer A bid /),
        COMPUTER,
      )
      expect(status()).toMatch(/Your turn — raise it, or call Liar\./)
      expect(liarButton()).toBeEnabled()
    })

    it('lets the computer call Liar on you, then reveals and takes a die', async () => {
      const user = await start(table())
      // Nine twos: you hold two and the computer, all sixes, knows it.
      await bidFor(user, 9, 2)
      await waitFor(
        () => expect(status()).toMatch(/Computer A called Liar on your 9 twos/),
        COMPUTER,
      )
      expect(status()).toMatch(/The count is 2 \(2 twos \+ 0 ones\)/)
      expect(status()).toMatch(/You lose a die\.$/)
      expect(screen.getByText('Press Next round to go on.')).toBeInTheDocument()

      // Every die is shown now, and the counting ones are marked.
      expect(diceOf("Computer A's dice")).toEqual(Array(5).fill('6'))
      expect(diceOf('Your dice').slice(0, 2)).toEqual([
        '2, counts',
        '2, counts',
      ])
      expect(nextButton()).toBeEnabled()

      // The loser bids first, with one die fewer and an empty slot left.
      await user.click(nextButton())
      expect(diceOf('Your dice')).toHaveLength(5)
      expect(diceOf('Your dice')[4]).toBe('lost die')
      expect(diceOf("Computer A's dice")).toEqual(Array(5).fill('hidden die'))
      expect(status()).toMatch(/New round — everyone has rolled\. Your turn/)
    })

    it('keeps the endgame buttons inert until the game ends, then offers them', async () => {
      // Every die after the opening comes up 2, and you bid sixes as high as
      // the table goes: the computer calls each one, and is right.
      const user = await start(dice(6, 2, 2))
      const playAgain = screen.getByRole('button', {
        name: 'Play Again',
        hidden: true,
      })
      const row = playAgain.closest('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
      expect(row.inert).toBe(true)

      for (let round = 0; round < 5; round++) {
        await bidFor(user, Infinity, 6)
        await waitFor(
          () => expect(status()).toMatch(/Computer A called Liar/),
          COMPUTER,
        )
        if (round < 4) await user.click(nextButton())
      }

      expect(status()).toMatch(/You lose your last die and finish 2nd\.$/)
      expect(row).not.toHaveClass('hidden')
      expect(row.inert).toBe(false)

      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(diceOf('Your dice')).not.toContain('lost die')
      expect(diceOf("Computer A's dice")).toHaveLength(5)
    }, 20_000)
  })
})
