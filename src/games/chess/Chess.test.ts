import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Chess from './Chess.svelte'

/**
 * Like Advanced Tic Tac Toe's component test: which squares can be clicked,
 * and what a click does, is real logic that the rules tests can't see. jsdom
 * has no layout, so everything about sizing stays in the e2e spec.
 */

/**
 * Walks the pre-game screens into a hot-seat game where Player 1 plays
 * `side`. The coin is pinned to heads, so Player 1's call of heads wins.
 */
async function startHotSeat(side: 'Light' | 'Dark' = 'Light') {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Chess)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Chess board' })
}

function squares(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** The button for a square by its coordinate, e.g. "e2". */
function sq(name: string): HTMLButtonElement {
  const found = squares().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No square ${name}`)
  return found
}

function legalTargets(): string[] {
  return squares()
    .filter((b) => b.getAttribute('aria-label')?.includes('legal move'))
    .map((b) => b.getAttribute('aria-label')!.slice(0, 2))
    .sort()
}

async function moves(user: ReturnType<typeof userEvent.setup>, text: string) {
  for (const move of text.split(' ')) {
    await user.click(sq(move.slice(0, 2)))
    await user.click(sq(move.slice(2, 4)))
  }
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

describe('Chess', () => {
  beforeEach(() => {
    location.hash = '#/game/chess'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says on the side screen that Light moves first', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const user = userEvent.setup()
    render(Chess)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    expect(screen.getByText(/Player 1 wins the toss/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByText(/Light always moves first/)).toBeInTheDocument()
  })

  it('renders 64 squares as a single tab stop', async () => {
    await startHotSeat()
    expect(squares()).toHaveLength(64)
    expect(squares().filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  it("draws the board from Player 1's side", async () => {
    await startHotSeat('Light')
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^a8,/)
    expect(squares()[63].getAttribute('aria-label')).toMatch(/^h1,/)
  })

  it('turns the board round when Player 1 plays Dark', async () => {
    await startHotSeat('Dark')
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^h1,/)
    expect(squares()[63].getAttribute('aria-label')).toMatch(/^a8,/)
    // Light still moves first, and Light is Player 2.
    expect(status()).toBe('Player 2 (Light) to move')
  })

  it('announces each square with its piece', async () => {
    await startHotSeat()
    expect(sq('e1').getAttribute('aria-label')).toBe('e1, light king')
    expect(sq('e4').getAttribute('aria-label')).toBe('e4, empty')
  })

  it('marks every legal destination when a piece is selected', async () => {
    const user = await startHotSeat()
    await user.click(sq('g1'))
    expect(legalTargets()).toEqual(['f3', 'h3'])
    expect(sq('g1').getAttribute('aria-label')).toContain('selected')
    expect(sq('f3').querySelector('.mark')).not.toBeNull()
  })

  it('moves the piece and passes the turn', async () => {
    const user = await startHotSeat()
    expect(status()).toBe('Player 1 (Light) to move')
    await moves(user, 'e2e4')

    expect(sq('e4').getAttribute('aria-label')).toBe('e4, light pawn')
    expect(sq('e2').getAttribute('aria-label')).toBe('e2, empty')
    expect(status()).toBe('Player 2 (Dark) to move')
    // The last move is tinted on both of its squares.
    expect(sq('e2')).toHaveClass('last')
    expect(sq('e4')).toHaveClass('last')
  })

  it('cancels the selection on a second click or a non-destination', async () => {
    const user = await startHotSeat()
    await user.click(sq('e2'))
    await user.click(sq('e2'))
    expect(legalTargets()).toEqual([])

    await user.click(sq('e2'))
    await user.click(sq('a5'))
    expect(legalTargets()).toEqual([])
  })

  it('switches the selection to another of your pieces', async () => {
    const user = await startHotSeat()
    await user.click(sq('e2'))
    await user.click(sq('b1'))
    expect(legalTargets()).toEqual(['a3', 'c3'])
  })

  it("ignores the opponent's pieces and empty squares", async () => {
    const user = await startHotSeat()
    await user.click(sq('e7'))
    await user.click(sq('e4'))
    expect(legalTargets()).toEqual([])
    expect(status()).toBe('Player 1 (Light) to move')
  })

  it("says why a piece that can't move won't select", async () => {
    const user = await startHotSeat()
    await user.click(sq('c1'))
    expect(legalTargets()).toEqual([])
    expect(status()).toBe('That bishop has no legal move.')
  })

  it('shows check on the king and in the status line', async () => {
    const user = await startHotSeat()
    await moves(user, 'e2e4 f7f6 d1h5')
    expect(status()).toBe('Player 2 (Dark) to move — check!')
    // Check is news, so the line stays in view.
    expect(document.querySelector('.status .sr-only')).toBeNull()
    expect(sq('e8')).toHaveClass('check')
    expect(sq('e8').getAttribute('aria-label')).toContain('in check')

    // Only moves that answer the check are offered.
    await user.click(sq('a7'))
    expect(legalTargets()).toEqual([])
    await user.click(sq('g7'))
    expect(legalTargets()).toEqual(['g6'])
  })

  it('ends on checkmate, names the winner and freezes the board', async () => {
    const user = await startHotSeat()
    await moves(user, 'f2f3 e7e5 g2g4 d8h4')
    expect(status()).toBe('Checkmate — Player 2 (Dark) wins!')
    expect(screen.getByLabelText('Player 2 (Dark): 1 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 1 (Light): 0 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()

    const row = screen
      .getByRole('button', { name: 'Play Again' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    await user.click(sq('a2'))
    expect(legalTargets()).toEqual([])
  })

  it('starts a fresh game on Play Again, keeping the sides', async () => {
    const user = await startHotSeat('Dark')
    await moves(user, 'f2f3 e7e5 g2g4 d8h4')
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(status()).toBe('Player 2 (Light) to move')
    expect(sq('d8').getAttribute('aria-label')).toBe('d8, dark queen')
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^h1,/)
  })

  describe('promotion', () => {
    // h-pawn marches through g5, h6 and g7 to capture the rook on h8.
    const MARCH = 'h2h4 g7g5 h4g5 h7h6 g5h6 f8g7 h6g7 g8f6'

    it('offers four pieces over the board, and cancelling changes nothing', async () => {
      const user = await startHotSeat()
      await moves(user, MARCH)
      await user.click(sq('g7'))
      await user.click(sq('h8'))

      const dialog = screen.getByRole('dialog', { name: 'Promote the pawn' })
      for (const piece of ['Queen', 'Rook', 'Bishop', 'Knight']) {
        expect(screen.getByRole('button', { name: piece })).toBeInTheDocument()
      }
      expect(dialog).toBeInTheDocument()
      expect(board().inert).toBe(true)

      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(sq('g7').getAttribute('aria-label')).toMatch(/^g7, light pawn/)
      expect(sq('h8').getAttribute('aria-label')).toMatch(/^h8, dark rook/)
      expect(status()).toBe('Player 1 (Light) to move')
    })

    it('becomes the piece chosen', async () => {
      const user = await startHotSeat()
      await moves(user, MARCH)
      await user.click(sq('g7'))
      await user.click(sq('h8'))
      await user.click(screen.getByRole('button', { name: 'Knight' }))

      expect(sq('h8').getAttribute('aria-label')).toBe('h8, light knight')
      expect(status()).toBe('Player 2 (Dark) to move')
    })
  })

  describe('keyboard', () => {
    it('moves with the arrows, acts on Enter and cancels on Escape', async () => {
      const user = await startHotSeat()
      // The cursor starts on e2.
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(sq('e2'))

      await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(sq('d2'))
      expect(sq('d2').tabIndex).toBe(0)
      expect(sq('e2').tabIndex).toBe(-1)

      await user.keyboard('{Enter}')
      expect(legalTargets()).toEqual(['d3', 'd4'])
      await user.keyboard('{Escape}')
      expect(legalTargets()).toEqual([])

      await user.keyboard('{Enter}{ArrowUp}{ArrowUp}{Enter}')
      expect(sq('d4').getAttribute('aria-label')).toBe('d4, light pawn')
    })

    it('follows the orientation of the board', async () => {
      const user = await startHotSeat('Dark')
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(sq('e7'))
      // From Dark's side, screen-left is towards the h-file.
      await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(sq('f7'))
      await user.keyboard('{ArrowUp}')
      expect(document.activeElement).toBe(sq('f6'))
    })

    it('says which squares are legal destinations', async () => {
      const user = await startHotSeat()
      await user.click(sq('e2'))
      expect(sq('e4').getAttribute('aria-label')).toBe('e4, empty, legal move')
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
    it('waits for the computer to open when the player picks Dark', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.1)
      const user = userEvent.setup()
      render(Chess)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      expect(screen.getByRole('button', { name: /Hard/ }).textContent).toMatch(
        /beatable/,
      )
      await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Dark' }))

      expect(status()).toBe('Computer (Light) to move')
      // Clicks are refused on the computer's turn.
      await user.click(sq('e7'))
      expect(legalTargets()).toEqual([])

      await waitFor(() => expect(status()).toBe('Player (Dark) to move'), {
        timeout: 3000,
      })
      expect(squares().some((b) => b.classList.contains('last'))).toBe(true)
    })
  })
})

describe('Chess history', () => {
  beforeEach(() => {
    location.hash = '#/game/chess'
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
    await moves(user, 'f2f3 e7e5 g2g4 d8h4')
    const text = lines()
    expect(text).toHaveLength(6)
    expect(text[2]).toBe('Player 2 (Dark): Pawn e7–e5')
    expect(text.at(-1)).toBe('Checkmate. Dark wins')

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Chess)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Light' }))
    await moves(user, 'e2e4')
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Light): Pawn e2–e4')
    expect(lines()[2]).toMatch(/^Computer \(Dark\): /)
  })
})
