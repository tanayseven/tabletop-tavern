import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Carrom from './Carrom.svelte'
import { X_MAX } from './game'

/**
 * jsdom has no layout, so sizing stays in the e2e spec. The movement is
 * covered by the rules tests; here "Instant result" is switched on wherever a
 * stroke has to finish, so a test never waits on animation frames.
 */

/** Heads always comes up, so calling heads wins the toss for Player 1. */
function fixToss() {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
}

async function startHotSeat(colour: 'White' | 'Black' = 'White') {
  fixToss()
  const user = userEvent.setup()
  render(Carrom)
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: colour }))
  return user
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function slider(name: string): HTMLInputElement {
  return screen.getByRole('slider', { name }) as HTMLInputElement
}

function setSlider(name: string, value: number) {
  fireEvent.input(slider(name), { target: { value: String(value) } })
}

describe('Carrom', () => {
  beforeEach(() => {
    location.hash = '#/game/carrom'
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('draws the board with the full pack and Player 1 to break', async () => {
    await startHotSeat()
    expect(screen.getByRole('img', { name: /^Carrom board/ })).toBeVisible()
    expect(status()).toBe('Player 1 (White) to break. Break attempt 1 of 3.')
    expect(
      screen.getByLabelText('Player 1 (White): 0 pts, 9 left, to play'),
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Player 2 (Black): 0 pts, 9 left'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Board: 1/8')).toBeInTheDocument()
    expect(screen.getByText('Queen on the board')).toBeInTheDocument()
  })

  it('gives the break to Player 2 when Player 1 chooses Black', async () => {
    await startHotSeat('Black')
    expect(status()).toMatch(/^Player 2 \(White\) to break/)
    expect(
      screen.getByRole('img', { name: /Striker on the top baseline/ }),
    ).toBeInTheDocument()
  })

  it('limits Position to the baseline and Aim to 85 degrees', async () => {
    await startHotSeat()
    expect(slider('Position')).toHaveAttribute('min', '151')
    expect(slider('Position')).toHaveAttribute('max', '589')
    expect(slider('Aim')).toHaveAttribute('min', '-85')
    expect(slider('Aim')).toHaveAttribute('max', '85')
    expect(slider('Aim')).toHaveAttribute('step', '0.1')
  })

  it('shows the end of a stroke at once with Instant result', async () => {
    const user = await startHotSeat()
    await user.click(screen.getByRole('checkbox', { name: 'Instant result' }))
    // A gentle sideways stroke from the right end that touches nothing.
    setSlider('Position', X_MAX)
    setSlider('Aim', 85)
    setSlider('Power', 8)
    await user.click(screen.getByRole('button', { name: 'Strike' }))
    expect(status()).toBe(
      'Player 1 pocketed nothing. Missed the pack: break attempt 2 of 3. ' +
        'Player 1 (White) to break. Break attempt 2 of 3.',
    )
  })

  it('passes the break after three misses', async () => {
    const user = await startHotSeat()
    await user.click(screen.getByRole('checkbox', { name: 'Instant result' }))
    setSlider('Position', X_MAX)
    setSlider('Aim', 85)
    setSlider('Power', 8)
    const strikeButton = screen.getByRole('button', { name: 'Strike' })
    for (let i = 0; i < 3; i++) await user.click(strikeButton)
    expect(status()).toMatch(/Three missed breaks: Player 2 breaks now/)
    expect(
      screen.getByRole('img', { name: /Striker on the top baseline/ }),
    ).toBeInTheDocument()
  })

  it('disables every control while the pieces move', async () => {
    const user = await startHotSeat()
    setSlider('Power', 100)
    await user.click(screen.getByRole('button', { name: 'Strike' }))
    expect(status()).toBe('Pieces moving…')
    expect(screen.getByRole('button', { name: 'Strike' })).toBeDisabled()
    expect(slider('Position')).toBeDisabled()
    expect(slider('Aim')).toBeDisabled()
    expect(slider('Power')).toBeDisabled()
  })

  it('keeps the end-of-board row mounted but inert while playing', async () => {
    await startHotSeat()
    const next = screen.getByRole('button', {
      name: 'Next board',
      hidden: true,
    })
    expect(next).toBeInTheDocument()
    const row = next.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    expect(row.inert).toBe(true)
  })

  it('tells every kind of piece apart by shape', async () => {
    await startHotSeat()
    const board = screen.getByRole('img', { name: /^Carrom board/ })
    // Nine open rings with a dot, nine solid discs, one Q.
    expect(board.querySelectorAll('.coin-white')).toHaveLength(9)
    expect(board.querySelectorAll('.dot')).toHaveLength(9)
    expect(board.querySelectorAll('.coin-black')).toHaveLength(9)
    expect(board.textContent).toContain('Q')
    // The waiting striker, with its hole.
    expect(board.querySelectorAll('.hole')).toHaveLength(1)
  })

  it('lets the computer break when it wins the toss', async () => {
    vi.useFakeTimers()
    // Tails comes up, so calling heads loses the toss.
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(Carrom)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // The computer takes White, so the colour screen is skipped.
    expect(status()).toMatch(/^Computer \(White\) to break/)
    expect(status()).toContain('lining up a shot')
    expect(screen.getByRole('button', { name: 'Strike' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Instant result' }))

    await vi.advanceTimersByTimeAsync(2000)
    expect(status()).toMatch(/^Computer pocketed/)
  })

  it('goes back from the colour screen to the toss', async () => {
    fixToss()
    const user = userEvent.setup()
    render(Carrom)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText(/pick your colour/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Call the coin')).toBeInTheDocument()
  })
})
