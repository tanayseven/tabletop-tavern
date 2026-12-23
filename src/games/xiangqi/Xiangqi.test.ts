import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Xiangqi from './Xiangqi.svelte'

/**
 * Like Advanced Tic Tac Toe's and Chess's component tests: which points can
 * be clicked, and what a click does, is real logic that the rules tests can't
 * see. jsdom has no layout, so everything about sizing stays in the e2e spec.
 */

type User = ReturnType<typeof userEvent.setup>

/**
 * Walks the pre-game screens into a hot-seat game where Player 1 plays
 * `side`. The coin is pinned to heads, so Player 1's call of heads wins.
 */
async function startHotSeat(side: 'Red' | 'Black' = 'Red') {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Xiangqi)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Xiangqi board' })
}

function points(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** The button for a point by its coordinate, e.g. "e1". */
function pt(name: string): HTMLButtonElement {
  const found = points().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No point ${name}`)
  return found
}

function legalTargets(): string[] {
  return points()
    .filter((b) => b.getAttribute('aria-label')?.includes('legal move'))
    .map((b) => b.getAttribute('aria-label')!.split(',')[0])
    .sort()
}

/** Plays moves written "h1-g3" by clicking the two points of each. */
async function moves(user: User, text: string) {
  for (const move of text.split(' ')) {
    const [from, to] = move.split('-')
    await user.click(pt(from))
    await user.click(pt(to))
  }
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** Horses out and back, twice: the start position arises a third time. */
const REPEAT = 'h1-g3 h10-g8 g3-h1 g8-h10 h1-g3 h10-g8 g3-h1 g8-h10'

describe('Xiangqi', () => {
  beforeEach(() => {
    location.hash = '#/game/xiangqi'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says on the side screen that Red moves first', async () => {
    const user = userEvent.setup()
    render(Xiangqi)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText(/Red always moves first/)).toBeInTheDocument()
  })

  it('renders 90 points as a single tab stop', async () => {
    await startHotSeat()
    expect(points()).toHaveLength(90)
    expect(points().filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  it("draws the board from Player 1's side", async () => {
    await startHotSeat()
    // Reading order starts top-left: Black's a10 when Red is at the bottom.
    expect(points()[0].getAttribute('aria-label')).toBe('a10, Black chariot')
    expect(points()[89].getAttribute('aria-label')).toBe('i1, Red chariot')
  })

  it('turns the board round when Player 1 plays Black', async () => {
    await startHotSeat('Black')
    expect(points()[0].getAttribute('aria-label')).toBe('i1, Red chariot')
  })

  it('has Red move first even when Player 1 plays Black', async () => {
    const user = await startHotSeat('Black')
    expect(status()).toBe('Player 2 (Red) to move')

    await user.click(pt('e7'))
    expect(legalTargets()).toEqual([])
    expect(status()).toMatch(/Red's move/)
  })

  it('announces every point with its coordinate and contents', async () => {
    await startHotSeat()
    expect(pt('e1').getAttribute('aria-label')).toBe('e1, Red general')
    expect(pt('e5').getAttribute('aria-label')).toBe('e5, empty')
  })

  it('selects, switches and cancels', async () => {
    const user = await startHotSeat()
    await user.click(pt('h1'))
    expect(legalTargets()).toEqual(['g3', 'i3'])

    // Another of your own pieces takes over the selection.
    await user.click(pt('h3'))
    expect(legalTargets()).toContain('h10')
    expect(pt('h10').getAttribute('aria-label')).toBe(
      'h10, Black horse, legal move, capture',
    )

    // An empty point that is not a destination clears it.
    await user.click(pt('a5'))
    expect(legalTargets()).toEqual([])
  })

  it('cancels on a second click of the selected piece', async () => {
    const user = await startHotSeat()
    await user.click(pt('b1'))
    expect(legalTargets()).toEqual(['a3', 'c3'])
    await user.click(pt('b1'))
    expect(legalTargets()).toEqual([])
  })

  it('moves the piece, passes the turn and outlines the move', async () => {
    const user = await startHotSeat()
    await moves(user, 'h3-e3')

    expect(status()).toBe('Player 2 (Black) to move')
    expect(pt('e3').getAttribute('aria-label')).toBe(
      'e3, Red cannon, last move',
    )
    expect(pt('h3').getAttribute('aria-label')).toBe('h3, empty, last move')
  })

  it('shows check on the general and in the status line', async () => {
    const user = await startHotSeat()
    // The cannon jumps Black's cannon on b8 to take the horse on b10, then
    // checks along row 10 with the advisor on d10 as its screen.
    await moves(user, 'a1-a2 c10-e8 b3-b10')

    expect(status()).toBe('Player 2 (Black) to move — in check!')
    expect(pt('e10').getAttribute('aria-label')).toContain('in check')
  })

  it("says why a piece that can't answer check won't select", async () => {
    const user = await startHotSeat()
    await moves(user, 'a1-a2 c10-e8 b3-b10')
    await user.click(pt('a7'))
    expect(legalTargets()).toEqual([])
    expect(status()).toBe("That soldier can't answer the check.")
  })

  it('ends on a threefold repetition and freezes the board', async () => {
    const user = await startHotSeat()
    await moves(user, REPEAT)
    expect(status()).toBe('Draw — the same position arose three times.')
    // A draw counts as a game but as nobody's win.
    expect(screen.getByLabelText('Player 1 (Red): 0 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2 (Black): 0 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()

    const row = screen
      .getByRole('button', { name: 'Play Again' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    // Clicks after the end do nothing.
    await user.click(pt('h1'))
    expect(legalTargets()).toEqual([])
  })

  it('starts a fresh game on Play Again, keeping the sides', async () => {
    const user = await startHotSeat('Black')
    await moves(user, REPEAT)
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(status()).toBe('Player 2 (Red) to move')
    expect(points()[0].getAttribute('aria-label')).toBe('i1, Red chariot')
    expect(points().some((b) => b.querySelector('.last'))).toBe(false)
  })

  it('switches the pieces to letters, and remembers the choice', async () => {
    const user = await startHotSeat()
    const toggle = screen.getByRole('switch', { name: 'Letters' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(pt('a1').textContent?.trim()).toBe('俥')
    expect(pt('a10').textContent?.trim()).toBe('車')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(pt('a1').textContent?.trim()).toBe('R')
    expect(pt('a10').textContent?.trim()).toBe('r')
    expect(pt('e1').textContent?.trim()).toBe('G')

    // Coming back to the game keeps it for the rest of the session.
    document.body.innerHTML = ''
    await startHotSeat()
    expect(pt('a1').textContent?.trim()).toBe('R')
    // Put it back for the other tests.
    await user.click(screen.getByRole('switch', { name: 'Letters' }))
    expect(pt('a1').textContent?.trim()).toBe('俥')
  })

  describe('keyboard', () => {
    it('moves with the arrows, acts on Enter and cancels on Escape', async () => {
      const user = await startHotSeat()
      // The cursor starts on Player 1's general.
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(pt('e1'))

      await user.keyboard('{ArrowUp}{ArrowUp}{ArrowRight}{ArrowRight}')
      expect(document.activeElement).toBe(pt('g3'))
      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toBe(pt('h3'))
      expect(pt('h3').tabIndex).toBe(0)
      expect(pt('e1').tabIndex).toBe(-1)

      await user.keyboard('{Enter}')
      expect(legalTargets()).toContain('h7')
      await user.keyboard('{Escape}')
      expect(legalTargets()).toEqual([])

      await user.keyboard('{Enter}{ArrowLeft}{ArrowLeft}{ArrowLeft}{Enter}')
      expect(pt('e3').getAttribute('aria-label')).toBe(
        'e3, Red cannon, last move',
      )
    })

    it('follows the orientation of the board', async () => {
      const user = await startHotSeat('Black')
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(pt('e10'))
      // From Black's side, screen-left is towards the i-file.
      await user.keyboard('{ArrowLeft}{ArrowUp}')
      expect(document.activeElement).toBe(pt('f9'))
    })

    it('says which points are legal destinations', async () => {
      const user = await startHotSeat()
      await user.click(pt('e4'))
      expect(pt('e5').getAttribute('aria-label')).toBe('e5, empty, legal move')
    })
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

  describe('against the computer', () => {
    it('waits for the computer to open when the player picks Black', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.1)
      const user = userEvent.setup()
      render(Xiangqi)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      expect(screen.getByRole('button', { name: /Hard/ }).textContent).toMatch(
        /not unbeatable/,
      )
      await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Black' }))

      expect(status()).toBe('Computer (Red) to move')
      // Clicks are refused on the computer's turn.
      await user.click(pt('e7'))
      expect(legalTargets()).toEqual([])

      await waitFor(() => expect(status()).toBe('Player (Black) to move'), {
        timeout: 3000,
      })
      expect(points().some((b) => b.querySelector('.last'))).toBe(true)
    })
  })
})

describe('Xiangqi history', () => {
  beforeEach(() => {
    location.hash = '#/game/xiangqi'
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
    await moves(user, REPEAT)
    const text = lines()
    expect(text[1]).toMatch(/^Player 1 \(Red\): /)
    expect(text[2]).toMatch(/^Player 2 \(Black\): /)
    expect(text.filter((line) => line?.startsWith('Draw'))).toEqual([
      text.at(-1),
    ])

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Xiangqi)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Red' }))
    await moves(user, 'h3-e3')
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Red): Cannon h3–e3')
    expect(lines()[2]).toMatch(/^Computer \(Black\): /)
  })
})
