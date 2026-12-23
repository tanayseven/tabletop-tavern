import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import Ludo from './Ludo.svelte'

/**
 * Which tokens may move is real logic that changes on every roll, and the
 * seats, the opening roll and the computer's turns all live in the component,
 * so it gets a test of its own. jsdom has no layout, so sizing stays in e2e.
 */

/**
 * A die that comes up these faces in order and then keeps showing the last.
 * The opening roll takes the first ones, one per player.
 */
function dice(...values: number[]): Rng {
  let i = 0
  return () => {
    const value = values[Math.min(i++, values.length - 1)]
    return (value - 1) / 6 + 0.01
  }
}

/**
 * Two players, both people, through to the board. Ruby rolls 5 and Amber 2
 * in the opening, so Ruby starts; `rolls` are the game's rolls after that.
 */
async function startHotSeat(...rolls: number[]) {
  const user = userEvent.setup()
  render(Ludo, { props: { rng: dice(5, 2, ...rolls) } })

  await user.click(screen.getByRole('button', { name: '2 players' }))
  const amber = screen.getByRole('group', { name: 'Amber' })
  await user.click(within(amber).getByRole('button', { name: 'Person' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Roll for first turn' }))
  await user.click(screen.getByRole('button', { name: 'Start' }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Ludo board' })
}

function token(name: RegExp): HTMLButtonElement {
  return within(board()).getByRole('button', { name })
}

function movableNames(): string[] {
  return Array.from(board().querySelectorAll('button'))
    .filter((b) => !b.disabled)
    .map((b) => b.textContent!.trim())
}

describe('Ludo', () => {
  beforeEach(() => {
    location.hash = '#/game/ludo'
  })

  describe('setup', () => {
    it('offers only the corners in play, named by colour', async () => {
      const user = userEvent.setup()
      render(Ludo)
      await user.click(screen.getByRole('button', { name: '3 players' }))

      expect(screen.getByRole('group', { name: 'Ruby' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Jade' })).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Amber' })).toBeInTheDocument()
      expect(screen.queryByRole('group', { name: 'Umber' })).toBeNull()
    })

    it('asks for one difficulty, with three levels, when a seat is the computer', async () => {
      const user = userEvent.setup()
      render(Ludo)
      await user.click(screen.getByRole('button', { name: '2 players' }))
      // Amber defaults to the computer.
      await user.click(screen.getByRole('button', { name: 'Continue' }))

      for (const level of ['Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name: level })).toBeInTheDocument()
      }
      expect(screen.queryByRole('button', { name: 'Very Easy' })).toBeNull()
      // The blurb is announced as the description, apart from the name.
      expect(
        screen.getByRole('button', { name: 'Hard' }),
      ).toHaveAccessibleDescription(/Strong, but dice are dice\./)
    })

    it('goes back one screen at a time', async () => {
      const user = userEvent.setup()
      render(Ludo)
      await user.click(screen.getByRole('button', { name: '4 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Who sits where?')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('How many players?')).toBeInTheDocument()
    })

    it('shows the opening roll, re-rolling only the tied players', async () => {
      const user = userEvent.setup()
      render(Ludo, { props: { rng: dice(4, 6, 6, 1, 3, 5) } })
      await user.click(screen.getByRole('button', { name: '4 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Easy' }))
      await user.click(
        screen.getByRole('button', { name: 'Roll for first turn' }),
      )

      expect(
        screen.getByText('Rolls: Ruby 4, Jade 6, Amber 6, Umber 1'),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Tied, so again: Jade 3, Amber 5'),
      ).toBeInTheDocument()
      expect(screen.getByText('Amber goes first.')).toBeInTheDocument()
    })
  })

  describe('play', () => {
    it('starts with every token in its yard and the opening in the status', async () => {
      await startHotSeat()
      expect(within(board()).getAllByRole('button')).toHaveLength(8)
      expect(screen.getByLabelText('Ruby: 0 home, to play')).toBeInTheDocument()
      expect(screen.getByLabelText('Amber: 0 home')).toBeInTheDocument()
      expect(
        screen.getByText("Ruby's turn — roll the die."),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Opening roll: Ruby 5, Amber 2. Ruby goes first.'),
      ).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Die, not rolled yet' }))
    })

    it('passes the turn with a message when no token can move', async () => {
      const user = await startHotSeat(3)
      await user.click(screen.getByRole('button', { name: 'Roll' }))

      expect(
        screen.getByText('Ruby rolled 3: no token can move.'),
      ).toBeInTheDocument()
      expect(
        screen.getByText("Amber's turn — roll the die."),
      ).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Die shows 3' }))
      expect(movableNames()).toEqual([])
    })

    it('does not let a double-click roll for the next player too', async () => {
      const user = await startHotSeat(3, 6)
      await user.dblClick(screen.getByRole('button', { name: 'Roll' }))

      // Ruby's 3 could not be used and passed the turn; the second click must
      // not have rolled Amber's 6.
      expect(
        screen.getByText('Ruby rolled 3: no token can move.'),
      ).toBeInTheDocument()
      expect(
        screen.getByText("Amber's turn — roll the die."),
      ).toBeInTheDocument()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Roll' })).toBeEnabled(),
      )
    })

    it('lights up only the tokens that may move, and waits for a choice', async () => {
      const user = await startHotSeat(6)
      await user.click(screen.getByRole('button', { name: 'Roll' }))

      expect(movableNames()).toEqual(['R1', 'R2', 'R3', 'R4'])
      expect(screen.getByRole('button', { name: 'Roll' })).toBeDisabled()
      expect(
        screen.getByText('Ruby: choose a highlighted token to move 6.'),
      ).toBeInTheDocument()
      expect(token(/^Ruby token 1, in the yard, can move$/)).toHaveClass(
        'movable',
      )
      expect(token(/^Amber token 1, in the yard$/)).toBeDisabled()
    })

    it('brings a token out on a 6 and gives another roll', async () => {
      const user = await startHotSeat(6, 4)
      await user.click(screen.getByRole('button', { name: 'Roll' }))
      await user.click(token(/^Ruby token 1/))

      expect(token(/^Ruby token 1, on its start square$/)).toBeDisabled()
      expect(
        screen.getByText(
          'Ruby rolled 6 and moved R1 out of the yard. Ruby rolls again.',
        ),
      ).toBeInTheDocument()
      expect(
        screen.getByText("Ruby's turn — roll the die."),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Roll' }))
      expect(movableNames()).toEqual(['R1'])
      await user.click(token(/^Ruby token 1/))
      expect(
        token(/^Ruby token 1, on the track, 4 squares past its start$/),
      ).toBeInTheDocument()
      expect(
        screen.getByText("Amber's turn — roll the die."),
      ).toBeInTheDocument()
    })

    it('ignores a click on a token that cannot move', async () => {
      const user = await startHotSeat(6)
      await user.click(screen.getByRole('button', { name: 'Roll' }))
      await user.click(token(/^Amber token 1/))
      expect(movableNames()).toEqual(['R1', 'R2', 'R3', 'R4'])
    })

    it('shows how many tokens each player has home', async () => {
      await startHotSeat()
      expect(
        screen.getByRole('img', { name: 'Ruby: 0 of 4 home' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('img', { name: 'Jade: not playing' }),
      ).toBeInTheDocument()
    })

    it('marks whose yard it is in words as well as on the board', async () => {
      await startHotSeat()
      expect(
        screen.getByRole('group', {
          name: "Ruby's yard, 0 of 4 home, to play",
        }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('group', { name: "Amber's yard, 0 of 4 home" }),
      ).toBeInTheDocument()
    })

    it('keeps the endgame buttons mounted but inert while playing', async () => {
      await startHotSeat()
      const playAgain = screen.getByRole('button', {
        name: 'Play Again',
        hidden: true,
      })
      const row = playAgain.closest('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
      // Svelte sets `inert` as a property, not an attribute.
      expect(row.inert).toBe(true)
    })
  })

  describe('computer seats', () => {
    it('roll and move on their own, then hand the turn back', async () => {
      const user = userEvent.setup()
      // Opening: Ruby 1, Amber 6, so the computer starts. It rolls 6, brings a
      // token out, rolls 2 and moves it on.
      render(Ludo, { props: { rng: dice(1, 6, 6, 2) } })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Hard' }))
      await user.click(
        screen.getByRole('button', { name: 'Roll for first turn' }),
      )
      await user.click(screen.getByRole('button', { name: 'Start' }))

      expect(screen.getByRole('button', { name: 'Roll' })).toBeDisabled()
      expect(
        screen.getByText('Amber (computer) is rolling…'),
      ).toBeInTheDocument()

      await waitFor(
        () =>
          expect(
            screen.getByText("Ruby's turn — roll the die."),
          ).toBeInTheDocument(),
        { timeout: 4000 },
      )
      expect(
        token(/^Amber token 1, on the track, 2 squares past its start$/),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Roll' })).toBeEnabled()
    }, 10_000)
  })
})
