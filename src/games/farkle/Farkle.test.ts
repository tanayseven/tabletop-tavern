import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Farkle from './Farkle.svelte'

/**
 * The rules are covered without rendering anything; this checks the wiring:
 * which dice and buttons are live, and what the screen says. jsdom has no
 * layout, so everything about sizing stays in the e2e spec.
 *
 * The dice come from Math.random, which these tests script: each queued face
 * is turned into the value that rolls it.
 */
let faces: number[] = []

function queue(...next: number[]) {
  faces.push(...next)
}

/** Walks the pre-game screens into a hot-seat game with Player 1 rolling first. */
async function startHotSeat() {
  const user = userEvent.setup()
  render(Farkle)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  // Math.random is scripted to 0 by default, so the flip is heads and the
  // caller -- Player 1 -- wins the toss.
  await user.click(screen.getByRole('button', { name: 'Roll first' }))
  return user
}

function dice(): HTMLButtonElement[] {
  return Array.from(
    screen.getByRole('group', { name: 'Dice' }).querySelectorAll('button'),
  )
}

function rollButton() {
  return screen.getByRole('button', { name: 'Roll' })
}

function bankButton() {
  return screen.getByRole('button', { name: 'Bank' })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

describe('Farkle', () => {
  beforeEach(() => {
    location.hash = '#/game/farkle'
    faces = []
    vi.spyOn(Math, 'random').mockImplementation(() => {
      const face = faces.shift()
      return face === undefined ? 0 : (face - 1) / 6 + 0.01
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers the roll order to the toss winner', async () => {
    const user = userEvent.setup()
    render(Farkle)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    expect(screen.getByText(/Player 1 chooses the order/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      screen.getByRole('heading', { name: 'Player 1, roll first or second?' }),
    ).toBeInTheDocument()
  })

  it('lets the player chosen to roll first roll first', async () => {
    const user = userEvent.setup()
    render(Farkle)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Roll second' }))
    expect(status()).toBe('Player 2 to roll.')
  })

  it('starts with six blank dice, Roll live and Bank not', async () => {
    await startHotSeat()
    expect(dice()).toHaveLength(6)
    expect(dice()[0]).toHaveAccessibleName('Die 1: not rolled yet')
    expect(rollButton()).toBeEnabled()
    expect(bankButton()).toBeDisabled()
  })

  it('needs a scoring set before Roll or Bank work again', async () => {
    const user = await startHotSeat()
    queue(1, 5, 2, 3, 6, 6)
    await user.click(rollButton())

    expect(status()).toBe(
      'Player 1 rolled 1, 5, 2, 3, 6, 6. Player 1 to choose dice.',
    )
    expect(rollButton()).toBeDisabled()
    expect(bankButton()).toBeDisabled()

    // A non-scoring die keeps both off; the 1 alone is a scoring set.
    await user.click(dice()[2])
    expect(screen.getByText(/not a scoring set/)).toBeInTheDocument()
    expect(bankButton()).toBeDisabled()
    await user.click(dice()[2])
    await user.click(dice()[0])
    expect(rollButton()).toBeEnabled()
    expect(bankButton()).toBeEnabled()
  })

  it('marks a chosen die with a word, and puts it back on a second tap', async () => {
    const user = await startHotSeat()
    queue(1, 5, 2, 3, 6, 6)
    await user.click(rollButton())

    await user.click(dice()[0])
    expect(dice()[0]).toHaveAccessibleName('Die 1: 1, kept')
    expect(dice()[0]).toHaveAttribute('aria-pressed', 'true')
    expect(dice()[0]).toHaveTextContent('kept')

    await user.click(dice()[0])
    expect(dice()[0]).toHaveAccessibleName('Die 1: 1')
    expect(dice()[0]).not.toHaveTextContent('kept')
  })

  it('sets kept dice aside and rolls only the rest', async () => {
    const user = await startHotSeat()
    queue(1, 5, 2, 3, 6, 6)
    await user.click(rollButton())
    await user.click(dice()[0])
    queue(5, 2, 3, 4, 6)
    await user.click(rollButton())

    expect(dice()[0]).toHaveAccessibleName('Die 1: 1, set aside')
    expect(dice()[0]).toBeDisabled()
    expect(dice()[0]).toHaveTextContent('aside')
    expect(dice()[1]).toHaveAccessibleName('Die 2: 5')
    expect(screen.getByText(/^Turn total: 100/)).toBeInTheDocument()
  })

  it('banks the turn and passes it on', async () => {
    const user = await startHotSeat()
    queue(1, 5, 2, 3, 6, 6)
    await user.click(rollButton())
    await user.click(dice()[0])
    await user.click(dice()[1])
    await user.click(bankButton())

    expect(status()).toBe('Player 1 banked 150. Player 2 to roll.')
    expect(
      screen.getByRole('group', { name: 'Player 1: 150 points' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: 'Player 2: 0 points, to roll' }),
    ).toBeInTheDocument()
  })

  it('reports a farkle and how much it lost', async () => {
    const user = await startHotSeat()
    queue(1, 5, 2, 3, 6, 6)
    await user.click(rollButton())
    await user.click(dice()[0])
    queue(2, 3, 4, 6, 6)
    await user.click(rollButton())

    expect(status()).toBe(
      'Player 1 rolled 2, 3, 4, 6, 6 — Farkle! Lost 100. Player 2 to roll.',
    )
    expect(bankButton()).toBeDisabled()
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
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('lets the computer play its own turns', async () => {
    vi.useFakeTimers()
    try {
      render(Farkle)
      const click = (name: string) =>
        screen.getByRole('button', { name }).click()
      click('Player vs Computer')
      await vi.advanceTimersByTimeAsync(0)
      click('Easy')
      await vi.advanceTimersByTimeAsync(0)
      // Tails against a heads flip: the computer wins the toss, chooses to
      // roll first, and the order screen is skipped.
      click('Tails')
      await vi.advanceTimersByTimeAsync(0)
      expect(screen.getByText(/Computer rolls first/)).toBeInTheDocument()
      click('Continue')
      await vi.advanceTimersByTimeAsync(0)
      expect(status()).toBe('Computer to roll.')
      expect(rollButton()).toBeDisabled()

      // Roll 1, 1, 1, 2, 3, 4: Easy keeps the three 1s and banks 1,000.
      queue(1, 1, 1, 2, 3, 4)
      await vi.advanceTimersByTimeAsync(5_000)
      expect(status()).toBe('Computer banked 1,000. Player to roll.')
      expect(rollButton()).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })
})
