import { fireEvent, render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DotsAndBoxes from './DotsAndBoxes.svelte'

/**
 * Which lines are open, whose turn it is and what the status line says are
 * all derived in the component, so they get tested here as well as in the
 * rules. jsdom has no layout, so everything about sizing stays in the e2e
 * spec.
 */

type Size = '3×3' | '4×4' | '5×5'

/** Walks the pre-game screens into a hot-seat game with X to draw first. */
async function startHotSeat(size: Size = '3×3') {
  const user = userEvent.setup()
  render(DotsAndBoxes)
  // The coin lands heads, so Player 1's call of heads wins the toss.
  vi.spyOn(Math, 'random').mockReturnValue(0)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('radio', { name: new RegExp(size) }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: /^X$/ }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Dots and Boxes board' })
}

function lines(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** A line by its two dots, e.g. "A1–B1". */
function line(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name: new RegExp(`^Line ${name},`) })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** The stat tiles, as a screen reader hears them. */
function tiles(): string[] {
  const hud = screen.getByRole('group', { name: 'Game stats' })
  return within(hud)
    .getAllByRole('group')
    .map((tile) => tile.getAttribute('aria-label')!)
}

/** "X 0 · O 1 · Last line: A2–B2", whichever player holds which mark. */
function score(): string {
  const boxes = (mark: string) =>
    tiles()
      .find((label) => label.includes(`(${mark}): `))
      ?.match(/: (\d+) box/)?.[1]
  return `X ${boxes('X')} · O ${boxes('O')} · ${tiles()[2]}`
}

/** Draws lines in order, by name. */
async function drawAll(
  user: ReturnType<typeof userEvent.setup>,
  names: string[],
) {
  for (const name of names) await user.click(line(name))
}

/** Clicking through a whole board takes a few seconds on a busy machine. */
const LONG_GAME_MS = 30_000

describe('DotsAndBoxes setup', () => {
  beforeEach(() => {
    location.hash = '#/game/dots-and-boxes'
  })

  it('asks for a board size after the mode, with 4×4 preselected', async () => {
    const user = userEvent.setup()
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))

    expect(screen.getByText('Choose a board size')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /4×4/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /3×3/ })).not.toBeChecked()
  })

  it('puts the size screen after difficulty against the computer', async () => {
    const user = userEvent.setup()
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Hard' }))
    expect(screen.getByText('Choose a board size')).toBeInTheDocument()

    // Back from the size screen returns to difficulty.
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Choose a difficulty')).toBeInTheDocument()
  })

  it('does not promise that Hard is unbeatable', async () => {
    const user = userEvent.setup()
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    const hard = screen.getByRole('button', { name: 'Hard' })
    expect(hard).toHaveAccessibleDescription(/beatable/)
    expect(hard).not.toHaveAccessibleDescription(/perfect/)
  })

  it('returns from the toss to the size screen', async () => {
    const user = userEvent.setup()
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Call the coin')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Choose a board size')).toBeInTheDocument()
  })

  it('says the chosen mark draws first, without calling it an advantage', async () => {
    const user = userEvent.setup()
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText(/draws the first line/)).toBeInTheDocument()
    expect(screen.queryByText(/advantage/)).toBeNull()
  })
})

describe('DotsAndBoxes play', () => {
  beforeEach(() => {
    location.hash = '#/game/dots-and-boxes'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('builds the chosen board with every line open', async () => {
    await startHotSeat('5×5')
    expect(lines()).toHaveLength(60)
    expect(
      lines().every((l) => /, open$/.test(l.getAttribute('aria-label')!)),
    ).toBe(true)
    expect(score()).toBe('X 0 · O 0 · Last line: –')
    expect(status()).toBe("Player 1's turn (X)")
    expect(tiles()[0]).toBe('Player 1 (X): 0 boxes, to play')
  })

  it('passes the turn after a line that completes nothing', async () => {
    const user = await startHotSeat()
    await user.click(line('A1–B1'))
    expect(status()).toBe("Player 2's turn (O)")
    expect(line('A1–B1')).toHaveAccessibleName('Line A1–B1, drawn, last line')
    expect(score()).toContain('Last line: A1–B1')
  })

  it('does nothing for a line already drawn, a dot or a box', async () => {
    const user = await startHotSeat()
    await user.click(line('A1–B1'))
    await user.click(line('A1–B1'))
    expect(status()).toBe("Player 2's turn (O)")

    await user.click(board().querySelector('.dot')!)
    await user.click(screen.getByRole('img', { name: 'Box A1, unclaimed' }))
    expect(status()).toBe("Player 2's turn (O)")
  })

  it('claims a box on its fourth side, and the same player draws again', async () => {
    const user = await startHotSeat()
    // X, O, X, then O completes A1.
    await drawAll(user, ['A1–B1', 'A1–A2', 'B1–B2', 'A2–B2'])

    expect(
      screen.getByRole('img', { name: 'Box A1, claimed by O' }),
    ).toHaveTextContent('O')
    expect(status()).toBe('Box! Player 2 draws again (O)')
    expect(score()).toBe('X 0 · O 1 · Last line: A2–B2')

    // The extra line completes nothing, so the turn passes.
    await user.click(line('C3–D3'))
    expect(status()).toBe("Player 1's turn (X)")
  })

  it('says when one line completed two boxes', async () => {
    const user = await startHotSeat()
    // Three sides each on A1 and B1, leaving B1–B2 between them. Six lines,
    // so X draws the shared side.
    await drawAll(user, [
      'A1–B1',
      'A2–B2',
      'A1–A2',
      'B1–C1',
      'B2–C2',
      'C1–C2',
      'B1–B2',
    ])
    expect(status()).toBe('2 boxes! Player 1 draws again (X)')
    expect(score()).toContain('X 2 · O 0')
  })

  it('moves focus between lines with the arrow keys and draws with Enter', async () => {
    const user = await startHotSeat()
    // The board is a single Tab stop: only one line is tabbable.
    expect(lines().filter((l) => l.tabIndex === 0)).toHaveLength(1)

    // Past the History button above the board.
    await user.tab()
    await user.tab()
    expect(document.activeElement).toBe(line('A1–B1'))
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(line('B1–C1'))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(line('B2–C2'))
    await user.keyboard('{Enter}')
    expect(line('B2–C2')).toHaveAccessibleName('Line B2–C2, drawn, last line')
    expect(status()).toBe("Player 2's turn (O)")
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

  it('offers no way back to the menu mid-game', async () => {
    await startHotSeat()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it(
    'ends with a result, ignores further clicks, and Play Again clears the board',
    async () => {
      const user = await startHotSeat()
      for (const l of lines()) {
        if (!/, open$/.test(l.getAttribute('aria-label')!)) continue
        await user.click(l)
      }
      expect(status()).toMatch(/^Player [12] wins \([XO]\), \d boxes to \d\.$/)
      expect(status()).not.toMatch(/turn/)
      const before = score()
      await user.click(lines()[0])
      expect(score()).toBe(before)

      const row = screen
        .getByRole('button', { name: 'Play Again' })
        .closest('.endgame') as HTMLElement
      expect(row.inert).toBe(false)

      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(lines()).toHaveLength(24)
      expect(score()).toBe('X 0 · O 0 · Last line: –')
      // Same first mark as before.
      expect(status()).toBe("Player 1's turn (X)")
    },
    LONG_GAME_MS,
  )

  it(
    'reads a 4×4 draw differently from a win',
    async () => {
      const user = await startHotSeat('4×4')
      // Rows 1–2 and rows 3–4 are taken alternately, eight boxes each, by
      // drawing every horizontal line first and then closing rows in turn.
      const L = 'ABCDE'
      for (let r = 1; r <= 5; r++) {
        for (let c = 0; c < 4; c++)
          await user.click(line(`${L[c]}${r}–${L[c + 1]}${r}`))
      }
      // Twenty lines drawn, so X is to move. Each player opens a row at its
      // left edge; the other takes the whole row and must then open the next.
      const open = (row: number) => line(`A${row}–A${row + 1}`)
      const take = async (row: number) => {
        for (let c = 1; c <= 4; c++)
          await user.click(line(`${L[c]}${row}–${L[c]}${row + 1}`))
      }
      await user.click(open(1)) // X opens row 1
      await take(1) // O takes 4, then must draw again
      await user.click(open(2)) // ...then opens row 2 with its extra line
      await take(2) // X takes 4
      await user.click(open(3)) // X opens row 3
      await take(3) // O takes 4
      await user.click(open(4)) // O opens row 4
      await take(4) // X takes 4 — the last line

      expect(score()).toContain('X 8 · O 8')
      expect(status()).toBe("It's a draw, 8 boxes each.")
    },
    LONG_GAME_MS,
  )
})

describe('DotsAndBoxes against the computer', () => {
  beforeEach(() => {
    location.hash = '#/game/dots-and-boxes'
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('ignores clicks while the computer is drawing', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(DotsAndBoxes)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Very Easy' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // The coin lands heads and the computer, winning on a call of tails,
    // picks X for itself.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    await user.click(screen.getByRole('button', { name: 'Tails' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(status()).toBe("The computer's turn (X)")

    // A click during the computer's turn changes nothing.
    await fireEvent.click(line('C3–D3'))
    expect(line('C3–D3')).toHaveAccessibleName(/, open$/)
    expect(line('C3–D3')).toHaveAttribute('aria-disabled', 'true')

    await vi.advanceTimersByTimeAsync(400)
    expect(status()).toBe('Your turn (O)')
    // rng 0 picks the first open line.
    expect(line('A1–B1')).toHaveAccessibleName(/drawn, last line$/)
  })
})
