import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FourInARow from './FourInARow.svelte'

/**
 * Which columns take a disc, what the status line says and how the keyboard
 * moves between columns are all decided in the component, so they are tested
 * here. jsdom has no layout, so everything about sizing stays in the e2e spec.
 *
 * `Math.random` is pinned to 0 so the coin always lands heads: calling heads
 * hands Player 1 the toss, calling tails hands it to Player 2 or the computer.
 */

/** 41 discs, no line, one space left at the top of column 6. */
const DRAW_41 = [
  0, 2, 4, 4, 2, 0, 1, 2, 1, 0, 4, 3, 4, 0, 4, 2, 0, 0, 3, 2, 1, 3, 3, 4, 6, 3,
  2, 1, 3, 6, 5, 5, 6, 6, 1, 1, 6, 6, 5, 5, 5,
]

type User = ReturnType<typeof userEvent.setup>

/** Walks the pre-game screens into a hot-seat game. */
async function startHotSeat(
  opts: { call?: 'Heads' | 'Tails'; side?: 'Solid' | 'Ring' } = {},
  user: User = userEvent.setup(),
) {
  render(FourInARow)
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: opts.call ?? 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: opts.side ?? 'Solid' }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Four in a Row board' })
}

function columns(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** Column `n`, numbered 1 to 7 as the player sees them. */
function column(n: number): HTMLButtonElement {
  return columns()[n - 1]
}

function statusLine() {
  return document.querySelector('.status')!
}

/** Plays 0-based columns in order, as the rules tests write positions. */
async function playColumns(user: User, moves: readonly number[]) {
  for (const c of moves) await user.click(column(c + 1))
}

/** The spaces of column `n`, bottom first. */
function spaces(n: number): Element[] {
  return Array.from(column(n).querySelectorAll('.slot')).reverse()
}

describe('FourInARow', () => {
  beforeEach(() => {
    location.hash = '#/game/four-in-a-row'
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('offers the two disc styles on the side screen', async () => {
    const user = userEvent.setup()
    render(FourInARow)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByText('Player 1, pick your side')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solid' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ring' })).toBeInTheDocument()
  })

  it('renders seven columns of six spaces', async () => {
    await startHotSeat()
    expect(columns()).toHaveLength(7)
    for (const col of columns()) {
      expect(col.querySelectorAll('.slot')).toHaveLength(6)
    }
  })

  it('names whose turn it is and their side', async () => {
    const user = await startHotSeat()
    expect(statusLine()).toHaveTextContent("Player 1's turn (Solid)")

    await user.click(column(4))
    expect(statusLine()).toHaveTextContent("Player 2's turn (Ring)")
  })

  it("lets the toss winner's side move first", async () => {
    // Heads comes up, so calling tails hands the toss to Player 2.
    const user = await startHotSeat({ call: 'Tails', side: 'Ring' })
    expect(statusLine()).toHaveTextContent("Player 2's turn (Ring)")

    await user.click(column(1))
    expect(spaces(1)[0].querySelector('.disc')).toHaveClass('ring')
  })

  it('drops a disc into the lowest empty space, wherever the click lands', async () => {
    const user = await startHotSeat()
    await playColumns(user, [3, 3])

    // Click the top space of column 4 rather than the button itself.
    await user.click(column(4).querySelector('.slot')!)
    const discs = spaces(4).map((s) => s.querySelector('.disc')?.className)
    expect(discs[0]).toContain('solid')
    expect(discs[1]).toContain('ring')
    expect(discs[2]).toContain('solid')
    expect(discs[3]).toBeUndefined()
  })

  it('names each column by number, free spaces and discs', async () => {
    const user = await startHotSeat()
    expect(column(1)).toHaveAccessibleName('Column 1, 6 spaces free; empty')

    await playColumns(user, [3, 3])
    expect(column(4)).toHaveAccessibleName(
      'Column 4, 4 spaces free; 1 Solid, 1 Ring, top disc Ring',
    )
  })

  it('refuses a full column without passing the turn', async () => {
    const user = await startHotSeat()
    await playColumns(user, [0, 0, 0, 0, 0, 0])
    expect(column(1)).toHaveAccessibleName(/^Column 1, full/)
    expect(column(1)).toHaveAttribute('aria-disabled', 'true')

    await user.click(column(1))
    expect(statusLine()).toHaveTextContent("Player 1's turn (Solid)")
    expect(board().querySelectorAll('.disc')).toHaveLength(6)
  })

  it('announces a win, stars the line and ignores later clicks', async () => {
    const user = await startHotSeat()
    await playColumns(user, [0, 0, 1, 1, 2, 2, 3])

    expect(statusLine()).toHaveTextContent(
      'Player 1 wins (Solid) — four in a row!',
    )
    expect(statusLine().textContent).not.toMatch(/turn/)
    expect(board().querySelectorAll('.slot.winning')).toHaveLength(4)
    expect(board().querySelectorAll('.star')).toHaveLength(4)
    expect(column(1)).toHaveAccessibleName(/part of the winning line/)

    await user.click(column(6))
    expect(board().querySelectorAll('.disc')).toHaveLength(7)
  })

  it('reads a draw differently from a win', async () => {
    const user = await startHotSeat()
    await playColumns(user, DRAW_41)
    expect(statusLine()).toHaveTextContent("Player 2's turn (Ring)")

    await user.click(column(6))
    expect(statusLine()).toHaveTextContent(
      "It's a draw — the board is full with no four in a row.",
    )
    expect(statusLine().textContent).not.toMatch(/wins/)
    expect(board().querySelectorAll('.slot.winning')).toHaveLength(0)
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

  it('Play Again empties the board and keeps the starting side', async () => {
    const user = await startHotSeat({ call: 'Tails', side: 'Ring' })
    await playColumns(user, [0, 0, 1, 1, 2, 2, 3])
    expect(statusLine()).toHaveTextContent('Player 2 wins (Ring)')
    expect(screen.getByLabelText('Player 2 (Ring): 1 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 1 (Solid): 0 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()

    const row = document.querySelector('.endgame') as HTMLElement
    expect(row.inert).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(board().querySelectorAll('.disc')).toHaveLength(0)
    expect(board().querySelectorAll('.slot.winning')).toHaveLength(0)
    expect(statusLine()).toHaveTextContent("Player 2's turn (Ring)")
    // The win is kept, and the tile takes over saying whose turn it is.
    expect(
      screen.getByLabelText('Player 2 (Ring): 1 won, to play'),
    ).toBeInTheDocument()
    expect(statusLine()!.querySelector('.sr-only')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Heads' })).toBeNull()
  })

  it('Back to Menu leaves the game', async () => {
    const user = await startHotSeat()
    await playColumns(user, [0, 0, 1, 1, 2, 2, 3])
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })

  it('moves between columns with the arrow keys, wrapping at the ends', async () => {
    const user = await startHotSeat()
    // One column is in the tab order at a time; it starts in the centre.
    expect(columns().filter((c) => c.tabIndex === 0)).toEqual([column(4)])

    column(1).focus()
    await user.keyboard('{ArrowLeft}')
    expect(column(7)).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(column(1)).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(column(4)).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(spaces(4)[0].querySelector('.disc')).toHaveClass('solid')
    expect(statusLine()).toHaveTextContent("Player 2's turn (Ring)")
  })

  it('tells the sides apart by name, not only colour', async () => {
    const user = await startHotSeat()
    await playColumns(user, [0, 1])
    expect(column(1)).toHaveAccessibleName(/top disc Solid/)
    expect(column(2)).toHaveAccessibleName(/top disc Ring/)
  })

  describe('against the computer', () => {
    async function startAgainstComputer(
      difficulty: string,
      call: 'Heads' | 'Tails',
    ) {
      vi.useFakeTimers()
      const user = userEvent.setup({
        advanceTimers: (ms) => vi.advanceTimersByTime(ms),
      })
      render(FourInARow)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: difficulty }))
      await user.click(screen.getByRole('button', { name: call }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      return user
    }

    it('lists the four difficulties', async () => {
      const user = userEvent.setup()
      render(FourInARow)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      for (const name of ['Very Easy', 'Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name })).toBeInTheDocument()
      }
    })

    it('ignores clicks until the computer has replied', async () => {
      // Calling tails loses the toss, so the computer picks a side (Solid,
      // with random pinned to 0) and moves first.
      const user = await startAgainstComputer('Medium', 'Tails')
      expect(statusLine()).toHaveTextContent("The computer's turn (Solid)")

      await user.click(column(1))
      expect(board().querySelectorAll('.disc')).toHaveLength(0)

      await vi.advanceTimersByTimeAsync(1000)
      // Medium always opens in the centre.
      expect(spaces(4)[0].querySelector('.disc')).toHaveClass('solid')
      expect(statusLine()).toHaveTextContent('Your turn (Ring)')

      await user.click(column(1))
      expect(spaces(1)[0].querySelector('.disc')).toHaveClass('ring')
    })

    it('replies to your move after a short pause', async () => {
      const user = await startAgainstComputer('Easy', 'Heads')
      await user.click(screen.getByRole('button', { name: 'Solid' }))
      expect(statusLine()).toHaveTextContent('Your turn (Solid)')

      await user.click(column(4))
      expect(statusLine()).toHaveTextContent("The computer's turn (Ring)")
      expect(board().querySelectorAll('.disc')).toHaveLength(1)

      await vi.advanceTimersByTimeAsync(1000)
      expect(board().querySelectorAll('.disc')).toHaveLength(2)
      expect(statusLine()).toHaveTextContent('Your turn (Solid)')
    })
  })
})

describe('Four in a Row history', () => {
  beforeEach(() => {
    location.hash = '#/game/four-in-a-row'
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
    await playColumns(user, [0, 0, 1, 1, 2, 2, 3])
    const text = lines()
    expect(text).toHaveLength(9)
    expect(text[2]).toBe('Player 2 (Ring): Column 1')
    expect(text.at(-1)).toBe('Solid wins, four in a row')

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(FourInARow)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Solid' }))
    await user.click(column(1))
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Solid): Column 1')
    expect(lines()[2]).toMatch(/^Computer \(Ring\): /)
  })
})
