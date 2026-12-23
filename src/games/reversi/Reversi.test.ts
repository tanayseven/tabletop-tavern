import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Reversi from './Reversi.svelte'

/**
 * Like Chess's component test: which squares are marked, what a click does
 * and what the status line says after a pass are real logic that the rules
 * tests can't see. jsdom has no layout, so everything about sizing stays in
 * the e2e spec.
 *
 * `Math.random` is pinned to 0.1 throughout: the coin lands heads, so Player
 * 1's call of heads wins the toss, and Very Easy always plays the first of its
 * legal squares in reading order (while it has fewer than ten), which is what
 * makes the computer games below reproducible.
 */

type User = ReturnType<typeof userEvent.setup>

/** Walks the pre-game screens into a hot-seat game with Player 1 on `side`. */
async function startHotSeat(side: 'Dark' | 'Light' = 'Dark') {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Reversi)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

/** The same against a Very Easy computer, with the player on `side`. */
async function startAgainstComputer(side: 'Dark' | 'Light') {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Reversi)

  await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
  await user.click(screen.getByRole('button', { name: 'Very Easy' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Reversi board' })
}

function squares(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** The button for a square by its name, e.g. "d3". */
function sq(name: string): HTMLButtonElement {
  const found = squares().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No square ${name}`)
  return found
}

function legalSquares(): string[] {
  return squares()
    .filter((b) => b.getAttribute('aria-label')?.includes('legal move'))
    .map((b) => b.getAttribute('aria-label')!.slice(0, 2))
    .sort()
}

function status() {
  return document.querySelector('.status')?.textContent?.trim() ?? ''
}

function count() {
  const read = (label: RegExp) =>
    screen
      .getByLabelText(label)
      .getAttribute('aria-label')!
      .match(/: (\d+)/)![1]
  return `Dark ${read(/\(Dark\): /)} · Light ${read(/\(Light\): /)} · Empty ${read(/^Empty: /)}`
}

async function playAll(user: User, moves: string) {
  for (const name of moves.split(' ')) await user.click(sq(name))
}

/** Plays the player's moves, waiting for the computer's reply after each. */
async function playAgainstComputer(user: User, moves: string, mover: string) {
  for (const name of moves.split(' ')) {
    await waitFor(() => expect(status()).toBe(`${mover} to move`), {
      timeout: 3000,
    })
    await user.click(sq(name))
  }
}

describe('Reversi', () => {
  beforeEach(() => {
    location.hash = '#/game/reversi'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says on the side screen that Dark moves first', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const user = userEvent.setup()
    render(Reversi)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    expect(screen.getByText(/Player 1 wins the toss/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByText(/Dark always moves first/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Dark' }),
    ).toHaveAccessibleDescription('Moves first')
    expect(
      screen.getByRole('button', { name: 'Light' }),
    ).toHaveAccessibleDescription('Moves second')
  })

  it('renders 64 squares as a single tab stop', async () => {
    await startHotSeat()
    expect(squares()).toHaveLength(64)
    expect(squares().filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  it('starts from the four centre discs', async () => {
    await startHotSeat()
    expect(sq('d4')).toHaveAccessibleName('d4, Light disc')
    expect(sq('e5')).toHaveAccessibleName('e5, Light disc')
    expect(sq('d5')).toHaveAccessibleName('d5, Dark disc')
    expect(sq('e4')).toHaveAccessibleName('e4, Dark disc')
    expect(count()).toBe('Dark 2 · Light 2 · Empty 60')
  })

  it('has Dark move first even when Player 1 picks Light', async () => {
    await startHotSeat('Light')
    expect(status()).toBe('Player 2 (Dark) to move')
  })

  it("marks Dark's four opening squares", async () => {
    await startHotSeat()
    expect(status()).toBe('Player 1 (Dark) to move')
    expect(legalSquares()).toEqual(['c4', 'd3', 'e6', 'f5'])
    expect(sq('c4')).toHaveAccessibleName('c4, empty, legal move')
    expect(board().querySelectorAll('.dot')).toHaveLength(4)
  })

  it('places, flips and passes the turn', async () => {
    const user = await startHotSeat()
    await user.click(sq('d3'))

    expect(sq('d3')).toHaveAccessibleName('d3, Dark disc, last move')
    expect(sq('d4')).toHaveAccessibleName('d4, Dark disc')
    expect(status()).toBe('Player 2 (Light) to move')
    expect(count()).toBe('Dark 4 · Light 1 · Empty 59')
    expect(legalSquares()).toEqual(['c3', 'c5', 'e3'])
  })

  it('ignores a square that flips nothing, and an occupied one', async () => {
    const user = await startHotSeat()
    await user.click(sq('c3')) // touches d4, flips nothing
    await user.click(sq('d4')) // occupied
    expect(status()).toBe('Player 1 (Dark) to move')
    expect(count()).toBe('Dark 2 · Light 2 · Empty 60')
    expect(sq('c3')).toHaveAccessibleName('c3, empty')
  })

  it('has no pass button', async () => {
    await startHotSeat()
    expect(screen.queryByRole('button', { name: /pass/i })).toBeNull()
  })

  it('announces a pass and lets the other side move again', async () => {
    const user = await startHotSeat()
    await playAll(user, 'd3 c3 b3 b2 f5 a3 a1 c1')

    expect(status()).toBe(
      'Player 1 (Dark) has no legal move and passes. Player 2 (Light) to move again.',
    )
    expect(document.querySelector('.status')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(legalSquares().length).toBeGreaterThan(0)

    // The message stays until the next disc is placed.
    await user.click(sq(legalSquares()[0]))
    expect(status()).not.toMatch(/passes/)
  })

  it('ends when one side has no discs, names the winner and freezes the board', async () => {
    const user = await startHotSeat()
    await playAll(user, 'd3 c3 b3 d2 e1 d6 d7 e3 f4')

    expect(status()).toBe(
      'Light has no discs left. Player 1 wins (Dark), 13 to 0.',
    )
    expect(count()).toBe('Dark 13 · Light 0 · Empty 51')
    expect(legalSquares()).toEqual([])

    const before = count()
    await user.click(sq('a1'))
    await user.click(sq('h8'))
    expect(count()).toBe(before)
  })

  it('starts a fresh game on Play Again, keeping the sides', async () => {
    const user = await startHotSeat()
    await playAll(user, 'd3 c3 b3 d2 e1 d6 d7 e3 f4')
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(count()).toBe('Dark 2 · Light 2 · Empty 60')
    expect(status()).toBe('Player 1 (Dark) to move')
    expect(legalSquares()).toEqual(['c4', 'd3', 'e6', 'f5'])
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
    // So no way back to the menu mid-game: Back to Menu sits in that inert
    // row, and the setup screens' Back button is gone.
    expect(
      screen
        .getByRole('button', { name: 'Back to Menu', hidden: true })
        .closest('.endgame'),
    ).toBe(row)
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('goes back to the menu from the first setup screen', async () => {
    const user = userEvent.setup()
    render(Reversi)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  describe('keyboard', () => {
    it('moves with the arrows and plays on Enter or Space', async () => {
      const user = await startHotSeat()
      // The cursor starts on d3.
      expect(sq('d3').tabIndex).toBe(0)
      sq('d3').focus()

      await user.keyboard('{ArrowLeft}{ArrowDown}')
      expect(document.activeElement).toBe(sq('c4'))
      await user.keyboard('{Enter}')
      expect(sq('c4')).toHaveAccessibleName('c4, Dark disc, last move')
      expect(status()).toBe('Player 2 (Light) to move')

      // Light's reply, c5, by Space.
      await user.keyboard('{ArrowDown}')
      expect(document.activeElement).toBe(sq('c5'))
      await user.keyboard(' ')
      expect(sq('c5')).toHaveAccessibleName('c5, Light disc, last move')
    })

    it('stops at the edge of the board', async () => {
      const user = await startHotSeat()
      sq('d3').focus()
      await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}')
      expect(document.activeElement).toBe(sq('d1'))
    })
  })

  describe('against the computer', () => {
    it('waits for the computer to open when the player picks Light', async () => {
      await startAgainstComputer('Light')
      expect(status()).toBe('Computer (Dark) to move')
      // No legal-move dots while the computer is to move.
      expect(legalSquares()).toEqual([])

      await waitFor(() => expect(status()).toBe('Player (Light) to move'), {
        timeout: 3000,
      })
      expect(count()).toBe('Dark 4 · Light 1 · Empty 59')
    })

    it('ignores clicks while the computer is thinking', async () => {
      const user = await startAgainstComputer('Light')
      await user.click(sq('d3'))
      expect(sq('d3')).toHaveAccessibleName('d3, empty')
      await waitFor(() => expect(status()).toBe('Player (Light) to move'), {
        timeout: 3000,
      })
    })

    it('lets the player move again straight away when the computer must pass', async () => {
      const user = await startAgainstComputer('Dark')
      await playAgainstComputer(user, 'f5 e3 c4 b3 a2 b1 a4', 'Player (Dark)')
      expect(status()).toBe(
        'Computer (Light) has no legal move and passes. Player (Dark) to move again.',
      )
      expect(legalSquares().length).toBeGreaterThan(0)
    }, 15_000)

    it('moves again on its own when the player must pass', async () => {
      const user = await startAgainstComputer('Dark')
      await playAgainstComputer(user, 'd3 f5 d1 b2', 'Player (Dark)')

      await waitFor(
        () =>
          expect(status()).toBe(
            'Player (Dark) has no legal move and passes. Computer (Light) to move again.',
          ),
        { timeout: 3000 },
      )
      // No dots for the player, who has nothing to play.
      expect(legalSquares()).toEqual([])
      // ...and the computer carries on without anyone clicking.
      const before = count()
      await waitFor(() => expect(count()).not.toBe(before), { timeout: 3000 })
    }, 15_000)
  })
})

describe('Reversi history', () => {
  beforeEach(() => {
    location.hash = '#/game/reversi'
    vi.spyOn(Math, 'random').mockReturnValue(0)
    // jsdom lays nothing out, so say the window has room beside the board.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const lines = () =>
    screen.getAllByRole('listitem').map((li) => li.textContent?.trim())

  it('logs both players, one result and the next game', async () => {
    const user = await startHotSeat()
    expect(lines()).toEqual(['New game'])
    await playAll(user, 'd3 c3 b3 d2 e1 d6 d7 e3 f4')
    const text = lines()
    expect(text).toHaveLength(11)
    expect(text[2]).toBe('Player 2 (Light): c3, flips 1')
    expect(text.at(-1)).toBe('Dark wins, 13 to 0')

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Reversi)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Dark' }))
    await user.click(sq('d3'))
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Dark): d3, flips 1')
    expect(lines()[2]).toMatch(/^Computer \(Light\): /)
  })
})
