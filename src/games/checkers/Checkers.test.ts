import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Checkers from './Checkers.svelte'
import { fromDiagram, type Game } from './game'

/**
 * Which squares can be selected, where a piece may go and how a multi-jump is
 * played one landing at a time are all real logic living in the component, so
 * they get tested here as well as in the rules. jsdom has no layout, so
 * everything about sizing stays in the e2e spec.
 */

const EMPTY_ROW = '........'

/** Dark's g7 must jump f6 and then d4; b8 could only step. */
const DOUBLE_JUMP = fromDiagram([
  '.d......', // b8
  '......d.', // g7
  '.....l..', // f6
  EMPTY_ROW,
  '...l....', // d4
  EMPTY_ROW,
  '.......l', // h2
  EMPTY_ROW,
])

/** Dark's e5 takes Light's last piece. */
const LAST_PIECE = fromDiagram([
  EMPTY_ROW,
  EMPTY_ROW,
  EMPTY_ROW,
  '....d...', // e5
  '...l....', // d4
  EMPTY_ROW,
  EMPTY_ROW,
  EMPTY_ROW,
])

/**
 * Walks the pre-game screens into a hot-seat game. `Math.random` is pinned to
 * 0, so the coin lands heads and Player 1 -- who called heads -- picks Dark.
 */
async function startHotSeat(startPosition?: Game) {
  const user = userEvent.setup()
  render(Checkers, { props: { startPosition } })

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Dark' }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Checkers board' })
}

function squares(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** The button for a named square, whichever way up the board is drawn. */
function square(name: string): HTMLButtonElement {
  const found = squares().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No square ${name}`)
  return found
}

function label(name: string): string {
  return square(name).getAttribute('aria-label') ?? ''
}

function legalSquares(): string[] {
  return squares()
    .map((b) => b.getAttribute('aria-label') ?? '')
    .filter((text) => text.includes('legal move'))
    .map((text) => text.split(',')[0])
    .sort()
}

function statusText(): string {
  return document.querySelector('.status')?.textContent ?? ''
}

describe('Checkers', () => {
  beforeEach(() => {
    location.hash = '#/game/checkers'
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers Dark first on the side screen and says Dark moves first', async () => {
    const user = userEvent.setup()
    render(Checkers)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    const sides = screen
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'))
      .filter((name) => name === 'Dark' || name === 'Light')
    expect(sides).toEqual(['Dark', 'Light'])
    expect(screen.getByText(/Dark always moves first/)).toBeInTheDocument()
  })

  it('renders 64 squares with twelve pieces a side', async () => {
    await startHotSeat()
    expect(squares()).toHaveLength(64)
    const labels = squares().map((b) => b.getAttribute('aria-label') ?? '')
    expect(labels.filter((l) => l.includes('dark man'))).toHaveLength(12)
    expect(labels.filter((l) => l.includes('light man'))).toHaveLength(12)
    expect(label('b1')).toBe('b1, unused light square')
    expect(label('c3')).toBe('c3, light man')
    expect(label('d4')).toBe('d4, empty')
  })

  it("draws the board from Player 1's side", async () => {
    await startHotSeat()
    // Player 1 plays Dark, whose men start on ranks 6-8: so rank 8 is at the
    // bottom and the first square drawn, top-left, is h1.
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^h1,/)
    expect(squares()[63].getAttribute('aria-label')).toMatch(/^a8,/)
  })

  it('names who is to move, and which side they play', async () => {
    await startHotSeat()
    expect(statusText()).toBe('Player 1 (Dark) to move')
  })

  it('marks every legal square of the selected piece, then moves', async () => {
    const user = await startHotSeat()
    await user.click(square('f6'))
    expect(label('f6')).toContain('selected')
    expect(legalSquares()).toEqual(['e5', 'g5'])

    await user.click(square('e5'))
    expect(label('e5')).toBe('e5, dark man')
    expect(label('f6')).toBe('f6, empty')
    expect(square('e5')).toHaveClass('last')
    expect(square('f6')).toHaveClass('last')
    expect(statusText()).toBe('Player 2 (Light) to move')
  })

  it('cancels a selection by clicking the piece again', async () => {
    const user = await startHotSeat()
    await user.click(square('f6'))
    await user.click(square('f6'))
    expect(legalSquares()).toEqual([])
  })

  it("ignores the opponent's pieces, empty squares and light squares", async () => {
    const user = await startHotSeat()
    await user.click(square('c3')) // a Light man
    await user.click(square('d4')) // empty
    await user.click(square('b1')) // a light square
    expect(legalSquares()).toEqual([])
    expect(statusText()).toBe('Player 1 (Dark) to move')
  })

  it('says a capture is compulsory and why other pieces will not select', async () => {
    const user = await startHotSeat()
    await user.click(square('f6'))
    await user.click(square('e5'))
    await user.click(square('c3'))
    await user.click(square('d4'))
    // e5 can now take d4, so Dark must.
    expect(statusText()).toMatch(/a capture is compulsory/)

    await user.click(square('b6'))
    expect(legalSquares()).toEqual([])
    expect(statusText()).toMatch(/b6 can't capture/)

    await user.click(square('e5'))
    expect(legalSquares()).toEqual(['c3'])
  })

  it('plays a multi-jump one landing at a time', async () => {
    const user = await startHotSeat(DOUBLE_JUMP)
    expect(statusText()).toMatch(/a capture is compulsory/)

    await user.click(square('g7'))
    expect(legalSquares()).toEqual(['e5'])
    await user.click(square('e5'))

    // The piece stands on its landing, what it jumped is hollow, and the
    // next landing is marked.
    expect(statusText()).toBe('Keep jumping — the capture must be completed')
    expect(label('e5')).toBe('e5, dark man, selected')
    expect(label('g7')).toBe('g7, empty')
    expect(label('f6')).toBe('f6, light man, jumped')
    expect(square('f6').querySelector('.disc')).toHaveClass('taken')
    expect(legalSquares()).toEqual(['c3'])

    await user.click(square('c3'))
    expect(label('c3')).toBe('c3, dark man')
    expect(label('f6')).toBe('f6, empty')
    expect(label('d4')).toBe('d4, empty')
    expect(statusText()).toBe('Player 2 (Light) to move')
  })

  it('cancels a multi-jump with the starting square or Escape', async () => {
    const user = await startHotSeat(DOUBLE_JUMP)

    await user.click(square('g7'))
    await user.click(square('e5'))
    await user.click(square('g7'))
    expect(label('g7')).toBe('g7, dark man')
    expect(label('f6')).toBe('f6, light man')
    expect(legalSquares()).toEqual([])

    await user.click(square('g7'))
    await user.click(square('e5'))
    await user.keyboard('{Escape}')
    expect(label('g7')).toBe('g7, dark man')
    expect(label('e5')).toBe('e5, empty')
    expect(statusText()).toMatch(/to move/)
  })

  it('announces the win, shows the endgame buttons and freezes the board', async () => {
    const user = await startHotSeat(LAST_PIECE)
    await user.click(square('e5'))
    await user.click(square('c3'))

    expect(statusText()).toBe('Player 1 (Dark) wins — Light has no pieces left')
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 1 (Dark): 1 won')).toBeInTheDocument()
    const row = screen
      .getByRole('button', { name: 'Play Again' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    await user.click(square('c3'))
    expect(legalSquares()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(label('e5')).toBe('e5, dark man')
    expect(statusText()).toMatch(/^Player 1 \(Dark\) to move/)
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

  it('is a single tab stop, moved round by the arrow keys', async () => {
    await startHotSeat()
    const stops = () => squares().filter((b) => b.tabIndex === 0)
    expect(stops()).toHaveLength(1)

    const first = stops()[0]
    first.focus()
    await fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(stops()).toHaveLength(1)
    expect(stops()[0]).toBe(squares()[1])
    expect(document.activeElement).toBe(squares()[1])

    await fireEvent.keyDown(squares()[1], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(squares()[9])

    // The edge holds rather than wrapping.
    await fireEvent.keyDown(squares()[9], { key: 'ArrowUp' })
    await fireEvent.keyDown(squares()[1], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(squares()[1])
  })

  it('selects and moves from the keyboard', async () => {
    const user = await startHotSeat()
    square('f6').focus()
    await user.keyboard('{Enter}')
    expect(legalSquares()).toEqual(['e5', 'g5'])
    square('e5').focus()
    await user.keyboard(' ')
    expect(label('e5')).toBe('e5, dark man')
  })

  it("waits for the computer's opening move when the player picks Light", async () => {
    const user = userEvent.setup()
    render(Checkers)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Very Easy' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Light' }))

    // Light at the bottom this time: the top-left square is a8.
    expect(squares()[0].getAttribute('aria-label')).toMatch(/^a8,/)
    expect(statusText()).toBe('Computer (Dark) to move')

    // Clicks are ignored on the computer's turn.
    await user.click(square('c3'))
    expect(legalSquares()).toEqual([])

    expect(
      await screen.findByText('Player (Light) to move', {}, { timeout: 2000 }),
    ).toBeInTheDocument()
  })
})

describe('Checkers history', () => {
  beforeEach(() => {
    location.hash = '#/game/checkers'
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
    const user = await startHotSeat(LAST_PIECE)
    expect(lines()).toEqual(['New game'])
    await user.click(square('e5'))
    await user.click(square('c3'))
    expect(lines()).toEqual([
      'New game',
      'Player 1 (Dark): e5–c3, takes 1',
      'Dark wins. Light has no pieces left',
    ])

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Checkers)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Light' }))
    // The computer plays Dark, so it opens.
    await waitFor(() => expect(lines()).toHaveLength(2), { timeout: 4000 })
    expect(lines()[1]).toMatch(/^Computer \(Dark\): [a-h]\d–[a-h]\d$/)
  })
})
