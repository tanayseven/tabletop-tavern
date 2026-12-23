import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Gomoku from './Gomoku.svelte'
import { parsePoint } from './game'

/**
 * Who may place a stone, what the status line says, and how the keyboard
 * moves around 225 points are all logic a rules test can't see. jsdom has no
 * layout, so everything about sizing stays in the e2e spec.
 */

/** Makes the coin land on heads, so a call of Heads wins Player 1 the toss. */
function rigCoin() {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
}

/** Walks the pre-game screens into hot-seat play with Player 1 as `colour`. */
async function startHotSeat(colour: 'Black' | 'White' = 'Black') {
  rigCoin()
  const user = userEvent.setup()
  render(Gomoku)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: colour }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Gomoku board' })
}

function points(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

function point(name: string): HTMLButtonElement {
  return points()[parsePoint(name)]
}

function status() {
  return document.querySelector('.status')!.textContent ?? ''
}

async function playAll(
  user: ReturnType<typeof userEvent.setup>,
  moves: string,
) {
  for (const name of moves.split(' ')) await user.click(point(name))
}

const ACROSS = 'F8 F10 G8 H10 H8 K10 I8 M10'

describe('Gomoku', () => {
  beforeEach(() => {
    location.hash = '#/game/gomoku'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders all 225 points', async () => {
    await startHotSeat()
    expect(points()).toHaveLength(225)
  })

  it('tells the toss winner that Black has the advantage', async () => {
    rigCoin()
    const user = userEvent.setup()
    render(Gomoku)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      screen.getByText('Black moves first and has the advantage.'),
    ).toBeInTheDocument()
  })

  it('starts with Black to move', async () => {
    await startHotSeat()
    expect(status()).toBe('Player 1 (Black) to move.')
  })

  it('starts on Player 2 as Black when Player 1 chooses White', async () => {
    const user = await startHotSeat('White')
    expect(status()).toBe('Player 2 (Black) to move.')
    await user.click(point('H8'))
    expect(point('H8').getAttribute('aria-label')).toContain('Black stone')
  })

  it('alternates turns and names the last move', async () => {
    const user = await startHotSeat()
    await user.click(point('H8'))
    expect(status()).toBe('Black played H8 — Player 2 (White) to move.')
    await user.click(point('I8'))
    expect(status()).toBe('White played I8 — Player 1 (Black) to move.')
    expect(point('I8').getAttribute('aria-label')).toBe(
      'I8, White stone, last move',
    )
  })

  it('ignores a click on an occupied point', async () => {
    const user = await startHotSeat()
    await user.click(point('H8'))
    await user.click(point('H8'))
    expect(status()).toBe('Black played H8 — Player 2 (White) to move.')
    expect(point('H8').getAttribute('aria-label')).toContain('Black stone')
  })

  it('names the winner, frames the line, and accepts no more stones', async () => {
    const user = await startHotSeat()
    await playAll(user, `${ACROSS} J8`)
    expect(status()).toBe('Player 1 (Black) wins with five in a row.')
    for (const name of ['F8', 'G8', 'H8', 'I8', 'J8']) {
      expect(point(name).getAttribute('aria-label')).toContain(
        'part of the winning line',
      )
    }
    await user.click(point('A1'))
    expect(point('A1').getAttribute('aria-label')).toBe('A1, empty')
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await startHotSeat()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('Play Again empties the board and keeps the colours', async () => {
    const user = await startHotSeat('White')
    await playAll(user, `${ACROSS} J8`)
    expect(status()).toBe('Player 2 (Black) wins with five in a row.')
    expect(screen.getByLabelText('Player 2 (Black): 1 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()

    const row = document.querySelector('.endgame') as HTMLElement
    expect(row.inert).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(status()).toBe('Player 2 (Black) to move.')
    expect(
      screen.getByLabelText('Player 2 (Black): 1 won, to play'),
    ).toBeInTheDocument()
    expect(
      points().every((p) => p.getAttribute('aria-label')?.endsWith('empty')),
    ).toBe(true)
  })

  it('Back to Menu leaves the game', async () => {
    const user = await startHotSeat()
    await playAll(user, `${ACROSS} J8`)
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })

  describe('keyboard', () => {
    it('is a single tab stop, starting on the centre', async () => {
      await startHotSeat()
      const stops = points().filter((p) => p.tabIndex === 0)
      expect(stops).toEqual([point('H8')])
    })

    it('moves with the arrows, stops at the edges, places with Enter and Space', async () => {
      const user = await startHotSeat()
      point('H8').focus()
      await user.keyboard('{Enter}')
      expect(point('H8').getAttribute('aria-label')).toContain('Black stone')

      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toBe(point('I8'))
      await user.keyboard(' ')
      expect(point('I8').getAttribute('aria-label')).toContain('White stone')

      // Fifteen presses up from row 8 pins the cursor to the top edge.
      for (let i = 0; i < 15; i++) await user.keyboard('{ArrowUp}')
      expect(document.activeElement).toBe(point('I15'))
      for (let i = 0; i < 15; i++) await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(point('A15'))
      expect(points().filter((p) => p.tabIndex === 0)).toEqual([point('A15')])
    })
  })

  describe('against the computer', () => {
    it('opens on the centre as Black and ignores clicks while thinking', async () => {
      rigCoin()
      const user = userEvent.setup()
      render(Gomoku)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: 'Medium' }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'White' }))

      expect(status()).toBe('Computer (Black) is thinking…')
      await user.click(point('A1'))
      expect(point('A1').getAttribute('aria-label')).toBe('A1, empty')

      await waitFor(() =>
        expect(status()).toBe('Black played H8 — Your move (White).'),
      )
      expect(point('H8').getAttribute('aria-label')).toContain('Black stone')
      expect(point('A1').getAttribute('aria-label')).toBe('A1, empty')
    })

    it('takes Black itself when it wins the toss', async () => {
      rigCoin()
      const user = userEvent.setup()
      render(Gomoku)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: 'Easy' }))
      // The coin lands heads; calling tails loses the toss.
      await user.click(screen.getByRole('button', { name: 'Tails' }))
      expect(
        screen.getByText(/Computer wins the toss and plays Black/),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Continue' }))

      // No colour screen: straight into play, with the computer to open.
      expect(board()).toBeInTheDocument()
      await waitFor(() =>
        expect(status()).toBe('Black played H8 — Your move (White).'),
      )
    })
  })
})

describe('Gomoku history', () => {
  beforeEach(() => {
    location.hash = '#/game/gomoku'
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
    await playAll(user, `${ACROSS} J8`)
    const text = lines()
    expect(text).toHaveLength(11)
    expect(text[2]).toBe('Player 2 (White): F10')
    expect(text.at(-1)).toBe('Black wins, five in a row')

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Gomoku)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Black' }))
    await user.click(point('H8'))
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Black): H8')
    expect(lines()[2]).toMatch(/^Computer \(White\): /)
  })
})
