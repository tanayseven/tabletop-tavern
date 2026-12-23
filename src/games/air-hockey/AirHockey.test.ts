import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AirHockey from './AirHockey.svelte'

/**
 * The rules are covered tick by tick in game.test.ts; this covers the thin
 * layer over them -- the setup screens, the status line, pause and the
 * keyboard. The table runs on real animation frames, so the tests that need
 * play to go live wait out the one-second "get ready". jsdom has no layout, so
 * everything about sizing stays in the e2e spec.
 */

/** Makes the toss come up heads, so calling heads wins it for Player 1. */
function rigToss() {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
}

async function startHotSeat(colour: 'Rust' | 'Teal' = 'Rust') {
  const user = userEvent.setup()
  render(AirHockey)
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: colour }))
  return user
}

function table() {
  return screen.getByRole('application', { name: 'Air hockey table' })
}

function status() {
  return document.querySelector('.status') as HTMLElement
}

function mallet(side: 0 | 1) {
  const g = document.querySelector(`.mallet.side-${side}`) as SVGGElement
  return { x: Number(g.dataset.x), y: Number(g.dataset.y), el: g }
}

async function waitForPlay() {
  await waitFor(() => expect(status()).toHaveTextContent('Play!'), {
    timeout: 3000,
  })
}

describe('AirHockey', () => {
  beforeEach(() => {
    location.hash = '#/game/air-hockey'
    rigToss()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers a match length on the mode screen, 7 by default', () => {
    render(AirHockey)
    const group = screen.getByRole('group', { name: 'First to' })
    expect(group).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'First to 7 goals' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'First to 3 goals' }),
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('asks for a difficulty only against the computer', async () => {
    const user = userEvent.setup()
    render(AirHockey)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    for (const name of ['Very Easy', 'Easy', 'Medium', 'Hard']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('lets the toss winner pick a colour, then announces their serve', async () => {
    await startHotSeat('Teal')
    expect(status()).toHaveTextContent('Player 1 serves — get ready.')
    expect(mallet(0).el).toHaveClass('teal')
    expect(mallet(1).el).toHaveClass('rust')
  })

  it('names each side by name, number and colour in the score tiles', async () => {
    await startHotSeat()
    expect(screen.getByLabelText('Player 1 (Rust): 0')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2 (Teal): 0')).toBeInTheDocument()
    expect(screen.getByLabelText('First to: 7')).toBeInTheDocument()
  })

  it('carries the chosen match length into the match', async () => {
    const user = userEvent.setup()
    render(AirHockey)
    await user.click(screen.getByRole('button', { name: 'First to 3 goals' }))
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Rust' }))
    expect(screen.getByLabelText('First to: 3')).toBeInTheDocument()
  })

  it('labels the computer’s mallet C', async () => {
    const user = userEvent.setup()
    render(AirHockey)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Rust' }))
    expect(mallet(1).el).toHaveTextContent('C')
    expect(status()).toHaveTextContent('You serve — get ready.')
  })

  it('goes live after the get-ready wait', async () => {
    await startHotSeat()
    await waitForPlay()
  })

  it('moves the bottom mallet with the arrow keys once play is live', async () => {
    await startHotSeat()
    await waitForPlay()
    const before = mallet(0)
    await fireEvent.keyDown(table(), { key: 'ArrowLeft' })
    await waitFor(() => expect(mallet(0).x).toBeLessThan(before.x - 5))
    await fireEvent.keyUp(table(), { key: 'ArrowLeft' })
    expect(mallet(1).x).toBe(100)
  })

  it('moves the top mallet with W A S D in hot-seat play', async () => {
    await startHotSeat()
    await waitForPlay()
    const before = mallet(1)
    await fireEvent.keyDown(table(), { key: 'd' })
    await waitFor(() => expect(mallet(1).x).toBeGreaterThan(before.x + 5))
    await fireEvent.keyUp(table(), { key: 'd' })
  })

  it('pauses and resumes from the Pause button', async () => {
    const user = await startHotSeat()
    const pause = screen.getByRole('button', { name: 'Pause' })
    await user.click(pause)
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(status()).toHaveTextContent('Paused.')

    // Paused: nothing moves, not even the get-ready wait.
    const before = mallet(0)
    await fireEvent.keyDown(table(), { key: 'ArrowUp' })
    await new Promise((r) => setTimeout(r, 1300))
    expect(mallet(0).y).toBe(before.y)
    expect(status()).toHaveTextContent('Paused.')

    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(status()).toHaveTextContent('Play on.')
  })

  it('pauses with the space bar', async () => {
    await startHotSeat()
    await fireEvent.keyDown(table(), { key: ' ' })
    expect(status()).toHaveTextContent('Paused.')
    await fireEvent.keyDown(table(), { key: ' ' })
    expect(status()).toHaveTextContent('Play on.')
  })

  it('pauses itself when the window loses focus', async () => {
    await startHotSeat()
    await fireEvent.blur(window)
    expect(status()).toHaveTextContent('Paused.')
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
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

  it('steps back through the setup screens', async () => {
    const user = userEvent.setup()
    render(AirHockey)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('heading', { name: 'How do you want to play?' }),
    ).toBeInTheDocument()
  })
})
