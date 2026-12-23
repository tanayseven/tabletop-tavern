import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import Yacht from './Yacht.svelte'

/**
 * Which dice can be held and which boxes can be filled changes on every roll,
 * and the seats and the computer's turns live in the component, so it gets a
 * test of its own. jsdom has no layout, so sizing stays in e2e.
 */

/** Dice that land on these faces in order, five to a roll. */
function dice(...rolls: string[]): Rng {
  const faces = rolls.flatMap((r) => Array.from(r, Number))
  let i = 0
  return () => (faces[Math.min(i++, faces.length - 1)] - 1) / 6 + 0.01
}

/** Through setup to the sheet with `players` people and no computer. */
async function startHotSeat(players: number, ...rolls: string[]) {
  const user = userEvent.setup()
  render(Yacht, { props: { rng: dice(...rolls) } })
  await user.click(
    screen.getByRole('button', {
      name: players === 1 ? '1 player' : `${players} players`,
    }),
  )
  for (let seat = 2; seat <= players; seat++) {
    const group = screen.getByRole('group', { name: `Seat ${seat}` })
    await user.click(within(group).getByRole('button', { name: 'Person' }))
  }
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  return user
}

function die(n: number): HTMLButtonElement {
  return screen.getByRole('button', { name: new RegExp(`^Die ${n}:`) })
}

function rollButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /^Roll/ })
}

function sheet() {
  return screen.getByRole('table', { name: 'Score sheet' })
}

/** The score sheet row for a box, by its full name. */
function row(name: string) {
  return within(sheet())
    .getByRole('rowheader', { name })
    .closest('[role="row"]') as HTMLElement
}

function prompt() {
  return document.querySelector('.prompt')!.textContent
}

describe('Yacht', () => {
  beforeEach(() => {
    location.hash = '#/game/yacht'
  })

  describe('setup', () => {
    it('asks for one difficulty, with four levels, when a seat is the computer', async () => {
      const user = userEvent.setup()
      render(Yacht)
      await user.click(screen.getByRole('button', { name: '2 players' }))
      // Seat 2 defaults to the computer.
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      for (const level of ['Very Easy', 'Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name: level })).toBeInTheDocument()
      }
      expect(
        screen.getByRole('button', { name: 'Hard' }),
      ).toHaveAccessibleDescription(/Strong, but beatable\./)
    })

    it('goes straight to play with no computer seat, and has no toss', async () => {
      await startHotSeat(2)
      expect(sheet()).toBeInTheDocument()
      expect(prompt()).toBe("Player 1's turn — roll the dice.")
    })

    it('goes back one screen at a time', async () => {
      const user = userEvent.setup()
      render(Yacht)
      await user.click(screen.getByRole('button', { name: '3 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Who sits where?')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('How many players?')).toBeInTheDocument()
    })
  })

  describe('play', () => {
    it('rolls all five dice on the first roll', async () => {
      const user = await startHotSeat(1, '31526')
      expect(rollButton()).toHaveTextContent('Roll (3 left)')
      await user.click(rollButton())
      expect(
        [1, 2, 3, 4, 5].map((n) => die(n).getAttribute('aria-label')),
      ).toEqual(['Die 1: 3', 'Die 2: 1', 'Die 3: 5', 'Die 4: 2', 'Die 5: 6'])
      expect(rollButton()).toHaveTextContent('Roll (2 left)')
      expect(prompt()).toMatch(/roll 1 of 3/)
      expect(screen.getByLabelText('Player 1: 0')).toBeInTheDocument()
    })

    it('holds nothing and fills nothing before the first roll', async () => {
      await startHotSeat(1)
      expect(die(1)).toBeDisabled()
      expect(die(1)).toHaveAccessibleName('Die 1: not rolled')
      expect(within(sheet()).queryAllByRole('button')).toEqual([])
    })

    it('keeps held dice, and lets a hold be released before the roll', async () => {
      const user = await startHotSeat(1, '11236', '44444')
      await user.click(rollButton())
      await user.click(die(1))
      await user.click(die(2))
      expect(die(1)).toHaveAccessibleName('Die 1: 1, held')
      expect(die(1)).toHaveAttribute('aria-pressed', 'true')
      expect(die(1)).toHaveTextContent('Held')
      await user.click(die(2))
      expect(die(2)).toHaveAccessibleName('Die 2: 1')

      await user.click(rollButton())
      expect(die(1)).toHaveAccessibleName('Die 1: 1, held')
      expect(die(2)).toHaveAccessibleName('Die 2: 4')
      expect(die(5)).toHaveAccessibleName('Die 5: 4')
    })

    it('stops at three rolls', async () => {
      const user = await startHotSeat(1, '12346', '12355', '12666')
      for (let i = 0; i < 3; i++) await user.click(rollButton())
      expect(rollButton()).toHaveTextContent('Roll (0 left)')
      expect(rollButton()).toBeDisabled()
      expect(die(1)).toBeDisabled()
      expect(prompt()).toBe("Player 1's turn — no rolls left: choose a box.")
    })

    it('previews every open box, in brackets', async () => {
      const user = await startHotSeat(1, '33356')
      await user.click(rollButton())
      const previews = within(sheet())
        .getAllByRole('button')
        .map((b) => b.textContent)
      expect(previews).toEqual([
        '(0)',
        '(0)',
        '(9)',
        '(0)',
        '(5)',
        '(6)',
        '(0)',
        '(0)',
        '(0)',
        '(0)',
        '(20)',
        '(0)',
      ])
      expect(
        screen.getByRole('button', { name: 'Score Threes for 9 points' }),
      ).toBeInTheDocument()
    })

    it('scores after one roll, ends the turn and names it in the status', async () => {
      const user = await startHotSeat(2, '66651')
      await user.click(rollButton())
      await user.click(
        screen.getByRole('button', { name: 'Score Sixes for 18 points' }),
      )

      expect(within(row('Sixes')).getAllByRole('cell')[0]).toHaveTextContent(
        /^18$/,
      )
      expect(
        screen.getByText('Player 1 scored 18 in Sixes after 1 roll.'),
      ).toBeInTheDocument()
      expect(prompt()).toBe("Player 2's turn — roll the dice.")
      expect(screen.getByLabelText('Player 1: 18')).toBeInTheDocument()
      expect(screen.getByLabelText('Player 2: 0, to play')).toBeInTheDocument()
      expect(
        within(sheet()).getByRole('columnheader', {
          name: 'Player 2, playing now',
        }),
      ).toHaveTextContent('▶')
      expect(rollButton()).toHaveTextContent('Roll (3 left)')
      expect(rollButton()).toHaveFocus()
    })

    it('never offers a filled box again', async () => {
      const user = await startHotSeat(1, '33345', '33333')
      await user.click(rollButton())
      await user.click(screen.getByRole('button', { name: /^Score Threes/ }))
      await user.click(rollButton())
      expect(screen.queryByRole('button', { name: /^Score Threes/ })).toBeNull()
      expect(
        screen.getByRole('button', { name: 'Score Yacht for 50 points' }),
      ).toBeInTheDocument()
    })

    it('keeps the endgame buttons mounted but inert while playing', async () => {
      await startHotSeat(1)
      const playAgain = screen.getByRole('button', {
        name: 'Play Again',
        hidden: true,
      })
      const endgame = playAgain.closest('.endgame') as HTMLElement
      expect(endgame).toHaveClass('hidden')
      // Svelte sets `inert` as a property, not an attribute.
      expect(endgame.inert).toBe(true)
    })

    it('ends a solo game after twelve turns, then plays again', async () => {
      // Five of a kind every turn: each box takes whatever it is worth.
      const user = await startHotSeat(1, '66666')
      for (let t = 0; t < 12; t++) {
        await user.click(rollButton())
        await user.click(within(sheet()).getAllByRole('button')[0])
      }
      expect(prompt()).toMatch(/^Game over — final score \d+\.$/)
      expect(rollButton()).toBeDisabled()
      const playAgain = screen.getByRole('button', { name: 'Play Again' })
      expect(playAgain.closest('.endgame')).not.toHaveClass('hidden')

      await user.click(playAgain)
      expect(prompt()).toBe("Player 1's turn — roll the dice.")
      expect(within(row('Total')).getByRole('cell')).toHaveTextContent('0')
    })
  })

  describe('computer seats', () => {
    it('roll and score on their own, then hand the turn back', async () => {
      const user = userEvent.setup()
      // The person scores 66651 in Sixes; Very Easy then rolls once and
      // scores at random.
      render(Yacht, { props: { rng: dice('66651', '12346') } })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Very Easy' }))

      await user.click(rollButton())
      await user.click(
        screen.getByRole('button', { name: 'Score Sixes for 18 points' }),
      )
      expect(prompt()).toBe('Computer 2 is rolling…')
      expect(rollButton()).toBeDisabled()

      await waitFor(
        () => expect(prompt()).toBe("Player 1's turn — roll the dice."),
        { timeout: 4000 },
      )
      expect(document.querySelector('.event')!.textContent).toMatch(
        /^Computer 2 scored \d+ in .+ after 1 roll\.$/,
      )
      expect(rollButton()).toBeEnabled()
    }, 10_000)
  })
})
