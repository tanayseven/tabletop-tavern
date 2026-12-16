import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Darts from './Darts.svelte'

/**
 * The rules, the computer and the timing engine are covered without rendering
 * anything; this checks the wiring: the setup screens, what the Play screen
 * says, and which controls are live. jsdom has no layout, so sizing stays in
 * the e2e spec.
 *
 * Math.random is pinned at 0.25. The coin then comes up heads, and a throw
 * has no scatter -- Box-Muller with v = 1/4 is a cosine of zero -- so with
 * reduced motion every dart lands exactly 10 units right of the aim point
 * (the sway at a quarter of its loop).
 */

function reduceMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

async function setUp(
  mode: 'Player vs Player' | 'Player vs Computer',
  options: string[] = [],
  user = userEvent.setup(),
) {
  render(Darts)
  await user.click(screen.getByRole('button', { name: mode }))
  if (mode === 'Player vs Computer') {
    await user.click(screen.getByRole('button', { name: 'Medium' }))
  }
  for (const option of options) {
    await user.click(screen.getByRole('button', { name: option }))
  }
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Throw first' }))
  return user
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function seats() {
  return Array.from(document.querySelectorAll('.seat')).map((el) =>
    el.textContent?.replace(/\s+/g, ' ').trim(),
  )
}

function throwButton() {
  return screen.getByRole('button', { name: 'Throw' }) as HTMLButtonElement
}

function board() {
  return screen.getByRole('button', { name: /^Dartboard/ })
}

describe('Darts', () => {
  beforeEach(() => {
    location.hash = '#/game/darts'
    vi.spyOn(Math, 'random').mockReturnValue(0.25)
    reduceMotion(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('walks mode, options, toss and order into play on 501', async () => {
    await setUp('Player vs Player')
    expect(status()).toBe('Player 1 to throw — 501 left, 3 darts to throw.')
    expect(seats()).toEqual([
      'Player 1 501 Legs 0 Throwing',
      'Player 2 501 Legs 0',
    ])
  })

  it('preselects 501 and first to 1 leg', async () => {
    const user = userEvent.setup()
    render(Darts)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    expect(screen.getByRole('button', { name: '501' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'First to 1 leg' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('starts both players on 301 when 301 is chosen', async () => {
    await setUp('Player vs Player', ['301', 'First to 3 legs'])
    expect(status()).toBe('Player 1 to throw — 301 left, 3 darts to throw.')
    expect(seats()[1]).toContain('301')
  })

  it('aims from the list and throws', async () => {
    const user = await setUp('Player vs Player')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Aim at' }),
      'D20',
    )
    expect(screen.getByText('Aim: Double 20.')).toBeInTheDocument()

    await user.click(throwButton())
    expect(status()).toBe(
      'Double 20, 40. Player 1 to throw — 461 left, 2 darts to throw.',
    )
    expect(screen.getByText('This visit: D20 (40)')).toBeInTheDocument()
  })

  it('moves the aim with the arrow keys and throws with Enter', async () => {
    const user = await setUp('Player vs Player')
    board().focus()
    // From treble 20 into treble 5, the wedge to its left.
    await user.keyboard(
      '{ArrowDown}{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}',
    )
    expect(screen.getByText('Aim: Treble 5.')).toBeInTheDocument()
    expect(status()).toMatch(/501 left, 3 darts/)

    await user.keyboard('{Enter}')
    expect(status()).toBe(
      'Treble 5, 15. Player 1 to throw — 486 left, 2 darts to throw.',
    )
  })

  it('never throws on a tap of the board', async () => {
    const user = await setUp('Player vs Player')
    await user.click(board())
    expect(status()).toBe('Player 1 to throw — 501 left, 3 darts to throw.')
    expect(screen.getByText('This visit: no darts yet')).toBeInTheDocument()
  })

  it('disables throwing while paused', async () => {
    const user = await setUp('Player vs Player')
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(throwButton().disabled).toBe(true)
    expect(status()).toMatch(/^Paused/)

    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(throwButton().disabled).toBe(false)
  })

  it('ignores aiming and throwing from the keyboard while paused', async () => {
    const user = await setUp('Player vs Player')
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    board().focus()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(screen.getByText('Aim: Treble 20.')).toBeInTheDocument()
    expect(screen.getByText('This visit: no darts yet')).toBeInTheDocument()
    expect(status()).toMatch(/^Paused/)
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await setUp('Player vs Player')
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    expect(playAgain).toBeInTheDocument()
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('lets the computer throw by itself, ignoring the player', async () => {
    vi.useFakeTimers()
    const user = await setUp(
      'Player vs Computer',
      [],
      userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    )
    expect(status()).toBe('Player to throw — 501 left, 3 darts to throw.')

    for (let i = 0; i < 3; i++) await user.click(throwButton())
    expect(status()).toMatch(/Player scored 180 this visit, 321 left/)

    // A second of review, then the computer's turn.
    await vi.advanceTimersByTimeAsync(1200)
    expect(status()).toBe('Computer is throwing — 501 left, 3 darts to throw.')
    expect(screen.getByText('Computer aims at Treble 20.')).toBeInTheDocument()
    expect(throwButton().disabled).toBe(true)

    // About two-thirds of a second later its first dart lands.
    await vi.advanceTimersByTimeAsync(800)
    expect(status()).toMatch(/^Treble 20, 60\. Computer is throwing — 441 left/)
  })
})
