import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Shogi from './Shogi.svelte'

/**
 * Like Chess's component test: which squares can be clicked, and what a click
 * does, is real logic that the rules tests can't see. jsdom has no layout, so
 * everything about sizing stays in the e2e spec.
 */

type User = ReturnType<typeof userEvent.setup>

/**
 * Walks the pre-game screens into a hot-seat game where Player 1 plays
 * `side`. The coin is pinned to heads, so Player 1's call of heads wins.
 */
async function startHotSeat(side: 'Sente' | 'Gote' = 'Sente') {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Shogi)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Shogi board' })
}

function squares(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** The button for a square by its coordinate, e.g. "7g". */
function sq(name: string): HTMLButtonElement {
  const found = squares().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No square ${name}`)
  return found
}

function label(name: string) {
  return sq(name).getAttribute('aria-label')
}

function legalTargets(): string[] {
  return squares()
    .filter((b) => b.getAttribute('aria-label')?.includes('legal move'))
    .map((b) => b.getAttribute('aria-label')!.slice(0, 2))
    .sort()
}

/** A slot in a hand, e.g. slot('Sente', 'bishop'). */
function slot(side: 'Sente' | 'Gote', kind: string): HTMLButtonElement {
  return screen.getByRole('button', {
    name: new RegExp(`^${side}'s ${kind}s in hand`),
  })
}

/** Plays moves by clicking, e.g. "7g7f 3c3d". None may offer promotion. */
async function moves(user: User, text: string) {
  for (const move of text.split(' ')) {
    await user.click(sq(move.slice(0, 2)))
    await user.click(sq(move.slice(2, 4)))
  }
}

function headline() {
  return document.querySelector('.status .headline')?.textContent ?? ''
}

function detail() {
  return document.querySelector('.status .detail')?.textContent ?? ''
}

// The rooks shuffle until the start comes round a fourth time.
const SHUFFLE = '2h3h 8b7b 3h2h 7b8b'

describe('Shogi', () => {
  beforeEach(() => {
    location.hash = '#/game/shogi'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says on the side screen that Sente moves first', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const user = userEvent.setup()
    render(Shogi)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    expect(screen.getByText(/Player 1 wins the toss/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByText(/Sente moves first/)).toBeInTheDocument()
  })

  it('steps back through the setup screens to the menu', async () => {
    const user = userEvent.setup()
    render(Shogi)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    expect(screen.getByRole('button', { name: /Hard/ }).textContent).toMatch(
      /beatable/,
    )
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('button', { name: 'Player vs Player' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it('renders 81 squares as a single tab stop', async () => {
    await startHotSeat()
    expect(squares()).toHaveLength(81)
    expect(squares().filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  it("draws the board from Player 1's side", async () => {
    await startHotSeat('Sente')
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^9a,/)
    expect(squares()[80].getAttribute('aria-label')).toMatch(/^1i,/)
    // Gote's hand above the board, Sente's below.
    const hands = screen.getAllByRole('group', { name: /hand$/ })
    expect(hands.map((h) => h.getAttribute('aria-label'))).toEqual([
      "Gote's hand",
      "Sente's hand",
    ])
  })

  it('turns the board round when Player 1 plays Gote', async () => {
    await startHotSeat('Gote')
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^1i,/)
    expect(squares()[80].getAttribute('aria-label')).toMatch(/^9a,/)
    const hands = screen.getAllByRole('group', { name: /hand$/ })
    expect(hands[0].getAttribute('aria-label')).toBe("Sente's hand")
    // Sente still moves first, and Sente is Player 2.
    expect(headline()).toBe('Player 2 (Sente) to move')
  })

  it('announces each square with its piece and owner', async () => {
    await startHotSeat()
    expect(label('7g')).toBe('7g, Sente pawn')
    expect(label('5a')).toBe('5a, Gote king')
    expect(label('5e')).toBe('5e, empty')
  })

  it('shows every kind in both hands from the start, empty and disabled', async () => {
    await startHotSeat()
    for (const side of ['Sente', 'Gote'] as const) {
      for (const kind of [
        'rook',
        'bishop',
        'gold',
        'silver',
        'knight',
        'lance',
        'pawn',
      ]) {
        const button = slot(side, kind)
        expect(button.getAttribute('aria-label')).toMatch(/: 0$/)
        expect(button).toBeDisabled()
      }
    }
  })

  it("refuses a knight that can't move and says why", async () => {
    const user = await startHotSeat()
    await user.click(sq('8i'))
    expect(legalTargets()).toEqual([])
    expect(detail()).toBe('That knight has no legal move.')
    expect(headline()).toBe('Player 1 (Sente) to move')
  })

  it('marks the legal destinations and moves the piece', async () => {
    const user = await startHotSeat()
    await user.click(sq('7g'))
    expect(legalTargets()).toEqual(['7f'])
    expect(label('7g')).toContain('selected')
    expect(sq('7f').querySelector('.mark')).not.toBeNull()

    await user.click(sq('7f'))
    expect(label('7f')).toBe('7f, Sente pawn')
    expect(label('7g')).toBe('7g, empty')
    expect(headline()).toBe('Player 2 (Gote) to move')
    expect(
      screen.getByLabelText('Player 2 (Gote): 0 won, to play'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Player 1 (Sente): 0 won')).toBeInTheDocument()
    expect(detail()).toBe('Last move: Sente pawn 7g–7f.')
    // The last move is tinted on both of its squares.
    expect(sq('7g')).toHaveClass('last')
    expect(sq('7f')).toHaveClass('last')
  })

  it('cancels on a second click or an unmarked square, and switches pieces', async () => {
    const user = await startHotSeat()
    await user.click(sq('7g'))
    await user.click(sq('7g'))
    expect(legalTargets()).toEqual([])

    await user.click(sq('7g'))
    await user.click(sq('2g'))
    expect(legalTargets()).toEqual(['2f'])

    await user.click(sq('5e'))
    expect(legalTargets()).toEqual([])
    expect(headline()).toBe('Player 1 (Sente) to move')
  })

  it("ignores the opponent's pieces", async () => {
    const user = await startHotSeat()
    await user.click(sq('3c'))
    expect(legalTargets()).toEqual([])
    expect(headline()).toBe('Player 1 (Sente) to move')
  })

  describe('promotion', () => {
    it('asks over the board, and Cancel takes the move back', async () => {
      const user = await startHotSeat()
      await moves(user, '7g7f 3c3d')
      await user.click(sq('8h'))
      await user.click(sq('2b'))

      expect(
        screen.getByRole('dialog', { name: 'Promote this piece?' }),
      ).toBeInTheDocument()
      expect(board().inert).toBe(true)

      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(label('8h')).toBe('8h, Sente bishop')
      expect(label('2b')).toBe('2b, Gote bishop')
      expect(legalTargets()).toEqual([])
      expect(headline()).toBe('Player 1 (Sente) to move')
    })

    it('promotes, and the capture goes to hand to be dropped', async () => {
      const user = await startHotSeat()
      await moves(user, '7g7f 3c3d')
      await user.click(sq('8h'))
      await user.click(sq('2b'))
      await user.click(screen.getByRole('button', { name: 'Promote' }))

      expect(label('2b')).toBe('2b, Sente horse')
      expect(sq('2b').textContent).toContain('馬')
      expect(detail()).toBe(
        'Last move: Sente bishop 8h–2b, taking a bishop, promoting.',
      )
      expect(slot('Sente', 'bishop').getAttribute('aria-label')).toMatch(/: 1$/)

      // Gote takes the horse back: it goes to hand as a plain bishop.
      await moves(user, '3a2b')
      expect(slot('Gote', 'bishop').getAttribute('aria-label')).toMatch(/: 1$/)

      // Sente drops the bishop: every empty square is offered.
      await user.click(slot('Sente', 'bishop'))
      expect(slot('Sente', 'bishop').getAttribute('aria-pressed')).toBe('true')
      expect(legalTargets()).toHaveLength(43)
      await user.click(sq('5e'))
      expect(label('5e')).toBe('5e, Sente bishop')
      expect(slot('Sente', 'bishop').getAttribute('aria-label')).toMatch(/: 0$/)
      expect(detail()).toBe('Last move: Sente dropped a bishop on 5e.')
    })

    it('can be declined', async () => {
      const user = await startHotSeat()
      await moves(user, '7g7f 3c3d')
      await user.click(sq('8h'))
      await user.click(sq('2b'))
      await user.click(screen.getByRole('button', { name: 'Do not promote' }))
      expect(label('2b')).toBe('2b, Sente bishop')
    })

    it('only lets the side to move pick up from a hand', async () => {
      const user = await startHotSeat()
      await moves(user, '7g7f 3c3d')
      await user.click(sq('8h'))
      await user.click(sq('2b'))
      await user.click(screen.getByRole('button', { name: 'Promote' }))
      // Gote to move: Sente's bishop in hand does nothing.
      await user.click(slot('Sente', 'bishop'))
      expect(slot('Sente', 'bishop').getAttribute('aria-pressed')).toBe('false')
      expect(legalTargets()).toEqual([])
    })
  })

  it('shows check on the king and in the status line', async () => {
    const user = await startHotSeat()
    await moves(user, '7g7f 3c3d')
    await user.click(sq('8h'))
    await user.click(sq('3c'))
    await user.click(screen.getByRole('button', { name: 'Do not promote' }))

    expect(headline()).toBe('Player 2 (Gote) to move — in check!')
    expect(sq('5a')).toHaveClass('check')
    expect(label('5a')).toContain('in check')

    // Only moves that answer the check are offered.
    await user.click(sq('9c'))
    expect(legalTargets()).toEqual([])
    expect(detail()).toBe("That pawn can't move — your king is in check.")
  })

  describe('the end of the game', () => {
    it('ends on repetition, shows the buttons and freezes the board', async () => {
      const user = await startHotSeat()
      // The start has now occurred three times: not yet a draw.
      await moves(user, `${SHUFFLE} ${SHUFFLE}`)
      expect(headline()).toBe('Player 1 (Sente) to move')
      await moves(user, SHUFFLE)
      expect(headline()).toBe('Draw by fourfold repetition.')

      const row = screen
        .getByRole('button', { name: 'Play Again' })
        .closest('.endgame') as HTMLElement
      expect(row).not.toHaveClass('hidden')
      expect(row.inert).toBe(false)

      await user.click(sq('7g'))
      expect(legalTargets()).toEqual([])
      expect(headline()).toBe('Draw by fourfold repetition.')
    })

    it('starts a fresh game on Play Again, keeping the sides', async () => {
      const user = await startHotSeat('Gote')
      await moves(user, `${SHUFFLE} ${SHUFFLE} ${SHUFFLE}`)
      await user.click(screen.getByRole('button', { name: 'Play Again' }))

      expect(headline()).toBe('Player 2 (Sente) to move')
      expect(label('2h')).toBe('2h, Sente rook')
      expect(squares()[0].getAttribute('aria-label')).toMatch(/^1i,/)
      const row = document.querySelector('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
    })
  })

  describe('keyboard', () => {
    it('moves with the arrows, acts on Enter and cancels on Escape', async () => {
      const user = await startHotSeat()
      // The cursor starts on 7g.
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(sq('7g'))

      await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(sq('8g'))
      expect(sq('8g').tabIndex).toBe(0)
      expect(sq('7g').tabIndex).toBe(-1)

      await user.keyboard('{Enter}')
      expect(legalTargets()).toEqual(['8f'])
      await user.keyboard('{Escape}')
      expect(legalTargets()).toEqual([])

      await user.keyboard('{Enter}{ArrowUp}{Enter}')
      expect(label('8f')).toBe('8f, Sente pawn')
    })

    it('follows the orientation of the board', async () => {
      const user = await startHotSeat('Gote')
      // The History button comes before the board.
      await user.tab()
      await user.tab()
      expect(document.activeElement).toBe(sq('3c'))
      // From Gote's side, screen-left is towards file 1.
      await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(sq('2c'))
      await user.keyboard('{ArrowUp}')
      expect(document.activeElement).toBe(sq('2d'))
    })

    it('says which squares are legal destinations', async () => {
      const user = await startHotSeat()
      await user.click(sq('7g'))
      expect(label('7f')).toBe('7f, empty, legal move')
    })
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

  describe('against the computer', () => {
    it('waits for the computer to open when the player picks Gote', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.1)
      const user = userEvent.setup()
      render(Shogi)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Gote' }))

      expect(headline()).toBe('Computer (Sente) to move')
      // The board faces the player: Gote at the bottom.
      expect(squares()[0].getAttribute('aria-label')).toMatch(/^1i,/)
      // Clicks are refused on the computer's turn.
      await user.click(sq('3c'))
      expect(legalTargets()).toEqual([])

      await waitFor(() => expect(headline()).toBe('Player (Gote) to move'), {
        timeout: 3000,
      })
      expect(squares().some((b) => b.classList.contains('last'))).toBe(true)
      expect(detail()).toMatch(/^Last move: Sente /)
    })
  })
})

describe('Shogi history', () => {
  beforeEach(() => {
    location.hash = '#/game/shogi'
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
    await moves(user, `${SHUFFLE} ${SHUFFLE} ${SHUFFLE}`)
    const text = lines()
    expect(text[1]).toMatch(/^Player 1 \(Sente\): /)
    expect(text[2]).toMatch(/^Player 2 \(Gote\): /)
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
    render(Shogi)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Sente' }))
    await moves(user, '7g7f')
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Sente): Pawn 7g–7f')
    expect(lines()[2]).toMatch(/^Computer \(Gote\): /)
  })
})
