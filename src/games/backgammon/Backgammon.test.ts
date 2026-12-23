import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import Backgammon from './Backgammon.svelte'

/**
 * Which points offer what is real logic that changes on every step, and a bug
 * in how the screen maps it onto the board is invisible to the rules tests.
 * jsdom has no layout, so everything about sizing stays in the e2e spec.
 */

/** A coin flip of heads: the rng reads below a half. Calling tails loses. */
const HEADS = 0.1

/** The rng value that makes `rollDie` throw `n`. */
function die(n: number): number {
  return (n - 1) / 6 + 0.01
}

/** Hands out `values` in order, then the first option for ever. */
function queue(...values: number[]): Rng {
  const left = [...values]
  return () => left.shift() ?? 0
}

/**
 * Walks the setup into hot-seat play. The coin always lands heads, so calling
 * heads makes Player 1 the chooser; whichever colour `side` names is then
 * drawn at the bottom.
 */
async function startHotSeat(
  rolls: number[] = [],
  { call = 'Heads', side = 'Light' } = {},
) {
  const user = userEvent.setup()
  render(Backgammon, { rng: queue(HEADS, ...rolls) })

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: call }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Backgammon board' })
}

function point(n: number): HTMLButtonElement {
  return within(board()).getByRole('button', {
    name: new RegExp(`^Point ${n}:`),
  })
}

function status() {
  return document.querySelector('.status')!
}

describe('Backgammon', () => {
  beforeEach(() => {
    location.hash = '#/game/backgammon'
  })

  it('says on the side screen that the opening roll decides who starts', async () => {
    const user = userEvent.setup()
    render(Backgammon, { rng: queue(HEADS) })
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByText(/Player 1, choose a side/)).toBeInTheDocument()
    expect(
      screen.getByText('Who moves first is decided by the opening roll.'),
    ).toBeInTheDocument()
  })

  it('lays out 24 points, two bars and two trays', async () => {
    await startHotSeat()
    expect(within(board()).getAllByRole('button')).toHaveLength(28)
  })

  it('draws the starting position from Player 1’s side', async () => {
    await startHotSeat()
    expect(point(24)).toHaveAccessibleName('Point 24: 2 Light checkers')
    expect(point(13)).toHaveAccessibleName('Point 13: 5 Light checkers')
    expect(point(8)).toHaveAccessibleName('Point 8: 3 Light checkers')
    expect(point(6)).toHaveAccessibleName('Point 6: 5 Light checkers')
    expect(point(1)).toHaveAccessibleName('Point 1: 2 Dark checkers')
    expect(point(12)).toHaveAccessibleName('Point 12: 5 Dark checkers')
    expect(point(17)).toHaveAccessibleName('Point 17: 3 Dark checkers')
    expect(point(19)).toHaveAccessibleName('Point 19: 5 Dark checkers')

    expect(
      screen.getByLabelText('Light (Player 1): 167 pips, 0 pts'),
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Dark (Player 2): 167 pips, 0 pts'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Opening roll' }),
    ).toBeInTheDocument()
  })

  it('numbers the board from Dark’s side when Player 1 plays Dark', async () => {
    await startHotSeat([], { side: 'Dark' })
    expect(point(24)).toHaveAccessibleName('Point 24: 2 Dark checkers')
    expect(point(1)).toHaveAccessibleName('Point 1: 2 Light checkers')
  })

  it('lets the toss winner pick a colour without deciding who starts', async () => {
    // Player 2 wins the toss and takes Light; Player 1 is then Dark, and the
    // opening roll (Light 2, Dark 5) still hands Dark the first move.
    await startHotSeat([die(2), die(5)], { call: 'Tails', side: 'Light' })
    expect(point(24)).toHaveAccessibleName('Point 24: 2 Dark checkers')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))
    expect(status()).toHaveTextContent(
      'Opening roll: Light 2, Dark 5. Dark (Player 1) starts, playing 5-2.',
    )
  })

  it('rolls a tied opening again, then starts the higher die', async () => {
    const user = await startHotSeat([die(3), die(3), die(6), die(1)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))
    expect(status()).toHaveTextContent('both sides rolled 3 — roll again')
    expect(screen.queryByLabelText('Dice')?.children).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Opening roll' }))
    expect(status()).toHaveTextContent(
      'Light (Player 1) starts, playing 6-1. Light (Player 1) to move.',
    )
  })

  it('marks exactly the points a picked checker can reach', async () => {
    const user = await startHotSeat([die(6), die(1)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))

    await user.click(point(8))
    expect(point(8)).toHaveAccessibleName('Point 8: 3 Light checkers, selected')
    expect(point(7)).toHaveAccessibleName(
      'Point 7: empty, move here with the 1',
    )
    expect(point(2)).toHaveAccessibleName(
      'Point 2: empty, move here with the 6',
    )
    const marked = within(board())
      .getAllByRole('button')
      .filter((b) => b.classList.contains('target'))
    expect(marked).toHaveLength(2)

    await user.click(point(2))
    expect(point(2)).toHaveAccessibleName('Point 2: 1 Light checker')
    expect(screen.getByLabelText('6, used')).toBeInTheDocument()
    expect(screen.getByLabelText('1')).toBeInTheDocument()
  })

  it('ignores presses on opposing checkers and blocked points', async () => {
    const user = await startHotSeat([die(6), die(5)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))

    await user.click(point(1))
    expect(point(1)).toHaveAccessibleName('Point 1: 2 Dark checkers')

    await user.click(point(24))
    await user.click(point(19))
    expect(point(24)).toHaveAccessibleName(
      'Point 24: 2 Light checkers, selected',
    )
    expect(screen.getByLabelText('6')).toBeInTheDocument()
    expect(screen.getByLabelText('5')).toBeInTheDocument()
  })

  it('undoes this turn’s steps one at a time', async () => {
    const user = await startHotSeat([die(6), die(1)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo).toBeDisabled()

    await user.click(point(8))
    await user.click(point(7))
    expect(point(8)).toHaveAccessibleName('Point 8: 2 Light checkers')
    expect(undo).toBeEnabled()

    await user.click(undo)
    expect(point(8)).toHaveAccessibleName('Point 8: 3 Light checkers')
    expect(undo).toBeDisabled()
  })

  it('ends the turn by itself and names the move', async () => {
    const user = await startHotSeat([die(6), die(1)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))

    await user.click(point(13))
    await user.click(point(7))
    await user.click(point(8))
    await user.click(point(7))

    expect(status()).toHaveTextContent(
      'Light (Player 1) played 13/7 8/7. Dark (Player 2) to roll.',
    )
    expect(screen.getByRole('button', { name: 'Roll' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('names Dark’s moves with Player 1’s numbers', async () => {
    // Dark opens 5-2 from its own 13 point, which the board calls 12.
    const user = await startHotSeat([die(2), die(5)])
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))

    await user.click(point(12))
    expect(point(17)).toHaveAccessibleName(
      'Point 17: 3 Dark checkers, move here with the 5',
    )
    await user.click(point(17))
    expect(point(17)).toHaveAccessibleName('Point 17: 4 Dark checkers')

    await user.click(point(12))
    await user.click(point(14))
    expect(status()).toHaveTextContent('Dark (Player 2) played 12/17 12/14.')
  })

  it('moves between points with the arrow keys', async () => {
    const user = await startHotSeat()
    const buttons = within(board()).getAllByRole('button')
    buttons[0].focus()
    expect(buttons[0]).toHaveAccessibleName(/^Point 13:/)

    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(buttons[1])
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(buttons[15])
    expect(buttons[15]).toHaveAccessibleName(/^Point 11:/)
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(buttons[1])
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await startHotSeat()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    expect(playAgain).toBeInTheDocument()

    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    expect(row.inert).toBe(true)
  })

  it('lets a computer that wins the opening roll move by itself', async () => {
    const user = userEvent.setup()
    render(Backgammon, {
      rng: queue(HEADS, die(1), die(4)),
      delayMs: 0,
    })
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Light' }))

    await user.click(screen.getByRole('button', { name: 'Opening roll' }))
    await waitFor(() =>
      expect(status()).toHaveTextContent(
        /Dark \(computer\) rolled 4-1 and played .+\. Light \(you\) to roll\./,
      ),
    )
  })

  it('ignores presses while the computer is thinking', async () => {
    const user = userEvent.setup()
    render(Backgammon, {
      rng: queue(HEADS, die(1), die(4)),
      delayMs: 60_000,
    })
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Light' }))
    await user.click(screen.getByRole('button', { name: 'Opening roll' }))

    expect(status()).toHaveTextContent('Dark (computer) is thinking…')
    await user.click(point(1))
    expect(point(1)).toHaveAccessibleName('Point 1: 2 Dark checkers')
    expect(screen.getByRole('button', { name: 'Roll' })).toBeDisabled()
  })
})
