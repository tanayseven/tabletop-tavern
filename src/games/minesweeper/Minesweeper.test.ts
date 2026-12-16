import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Minesweeper from './Minesweeper.svelte'
import { levelOf, placeMines, type Level } from './game'

/**
 * The rules have their own tests; this covers what only the screen can get
 * wrong -- the three ways to flag, the keyboard, the counter, the timer and
 * the status line. jsdom has no layout, so sizing stays in the e2e spec.
 */

/** A seeded generator, so the component and the test agree on the mines. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const SEED = 12345
/** The first reveal every test makes: the middle of the Beginner board. */
const FIRST = 40

/** Where the component will put the mines once `FIRST` is revealed. */
function minesAfterFirst(level: Level = 'beginner'): boolean[] {
  return placeMines(levelOf(level), FIRST, seeded(SEED))
}

async function startGame(
  level: 'Beginner' | 'Intermediate' = 'Beginner',
  options: Parameters<typeof userEvent.setup>[0] = {},
) {
  const user = userEvent.setup(options)
  render(Minesweeper, { props: { rng: seeded(SEED) } })
  await user.click(screen.getByRole('button', { name: level }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Minesweeper board' })
}

function cells(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

function label(index: number): string {
  return cells()[index].getAttribute('aria-label') ?? ''
}

function isHidden(index: number): boolean {
  return label(index).endsWith(': hidden')
}

function status(): string {
  return document.querySelector('.status')?.textContent ?? ''
}

function endgame(): HTMLElement {
  return screen
    .getByRole('button', { name: 'Play Again', hidden: true })
    .closest('.endgame') as HTMLElement
}

describe('Minesweeper', () => {
  beforeEach(() => {
    location.hash = '#/game/minesweeper'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('the difficulty screen', () => {
    it('offers the two board sizes, not computer opponents', () => {
      render(Minesweeper)
      expect(screen.getByRole('button', { name: 'Beginner' })).toBeVisible()
      expect(screen.getByRole('button', { name: 'Intermediate' })).toBeVisible()
      expect(screen.queryByRole('button', { name: /Hard/ })).toBeNull()
    })

    it('describes each size separately from its name', () => {
      render(Minesweeper)
      expect(
        screen.getByRole('button', { name: 'Intermediate' }),
      ).toHaveAccessibleDescription('16 × 16, 40 mines')
    })

    it('goes back to the menu', async () => {
      const user = userEvent.setup()
      render(Minesweeper)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })
  })

  it('deals a 9 by 9 board for Beginner', async () => {
    await startGame('Beginner')
    expect(cells()).toHaveLength(81)
    expect(screen.getByText('Mines: 10')).toBeInTheDocument()
  })

  it('deals a 16 by 16 board for Intermediate', async () => {
    await startGame('Intermediate')
    expect(cells()).toHaveLength(256)
    expect(screen.getByText('Mines: 40')).toBeInTheDocument()
  })

  it('gives every cell its row, column and what is known of it', async () => {
    await startGame()
    expect(label(0)).toBe('Row 1, column 1: hidden')
    expect(label(80)).toBe('Row 9, column 9: hidden')
  })

  describe('the first reveal', () => {
    it('promises it is safe beforehand', async () => {
      await startGame()
      expect(status()).toMatch(/first one is always safe/)
    })

    it('opens an area, and the status turns to the tap mode', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])

      expect(label(FIRST)).toMatch(/: empty$/)
      const opened = cells().filter((_, i) => !isHidden(i)).length
      expect(opened).toBeGreaterThan(9)
      expect(status()).toMatch(/^Reveal mode/)
    })

    it('matches the layout the rules would place', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      cells().forEach((_, i) => {
        if (!isHidden(i)) expect(mine[i]).toBe(false)
      })
    })
  })

  describe('the mode button', () => {
    it('names the tap mode in the status line and changes with it', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const toggle = screen.getByRole('button', { name: '⚑ Flag mode' })

      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(status()).toMatch(/^Reveal mode/)

      await user.click(toggle)
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      expect(status()).toMatch(/^Flag mode/)
    })

    it('flags on a tap in Flag mode and unflags on the next', async () => {
      const user = await startGame()
      await user.click(screen.getByRole('button', { name: '⚑ Flag mode' }))

      await user.click(cells()[0])
      expect(label(0)).toMatch(/: flagged$/)
      expect(screen.getByText('Mines: 9')).toBeInTheDocument()

      await user.click(cells()[0])
      expect(label(0)).toMatch(/: hidden$/)
      expect(screen.getByText('Mines: 10')).toBeInTheDocument()
    })
  })

  describe('flagging', () => {
    it('flags on a right-click without changing mode', async () => {
      await startGame()
      const event = await fireEvent.contextMenu(cells()[3])

      // `fireEvent` returns false when the default was prevented: the
      // browser's own menu must never appear.
      expect(event).toBe(false)
      expect(label(3)).toMatch(/: flagged$/)
      expect(
        screen.getByRole('button', { name: '⚑ Flag mode' }),
      ).toHaveAttribute('aria-pressed', 'false')
    })

    it('flags on a long-press and does not also reveal', async () => {
      vi.useFakeTimers()
      await startGame('Beginner', { advanceTimers: vi.advanceTimersByTime })
      const cell = cells()[FIRST]

      await fireEvent.pointerDown(cell, { pointerType: 'touch' })
      vi.advanceTimersByTime(600)
      await fireEvent.pointerUp(cell, { pointerType: 'touch' })
      await fireEvent.click(cell)

      expect(label(FIRST)).toMatch(/: flagged$/)
      expect(screen.getByText('Mines: 9')).toBeInTheDocument()
    })

    it('ignores the context menu a touch long-press raises', async () => {
      vi.useFakeTimers()
      await startGame('Beginner', { advanceTimers: vi.advanceTimersByTime })
      const cell = cells()[5]

      await fireEvent.pointerDown(cell, { pointerType: 'touch' })
      vi.advanceTimersByTime(600)
      // Android fires this as well; it must not toggle the flag back off.
      expect(await fireEvent.contextMenu(cell)).toBe(false)
      await fireEvent.pointerUp(cell, { pointerType: 'touch' })

      expect(label(5)).toMatch(/: flagged$/)
    })

    it('treats a short touch as an ordinary tap', async () => {
      vi.useFakeTimers()
      await startGame('Beginner', { advanceTimers: vi.advanceTimersByTime })
      const cell = cells()[FIRST]

      await fireEvent.pointerDown(cell, { pointerType: 'touch' })
      vi.advanceTimersByTime(100)
      await fireEvent.pointerUp(cell, { pointerType: 'touch' })
      await fireEvent.click(cell)
      vi.advanceTimersByTime(1000)

      expect(label(FIRST)).toMatch(/: empty$/)
    })

    it('lets the counter go below zero', async () => {
      await startGame()
      for (let i = 0; i < 12; i++) await fireEvent.contextMenu(cells()[i])
      expect(screen.getByText('Mines: -2')).toBeInTheDocument()
    })

    it("can't flag a revealed cell", async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      await fireEvent.contextMenu(cells()[FIRST])
      expect(label(FIRST)).toMatch(/: empty$/)
    })
  })

  describe('the timer', () => {
    it("doesn't start for flags, only for the first reveal", async () => {
      vi.useFakeTimers()
      const user = await startGame('Beginner', {
        advanceTimers: vi.advanceTimersByTime,
      })

      await fireEvent.contextMenu(cells()[0])
      vi.advanceTimersByTime(5000)
      expect(screen.getByText('Time: 0')).toBeInTheDocument()

      await user.click(cells()[FIRST])
      await vi.advanceTimersByTimeAsync(3100)
      expect(screen.getByText('Time: 3')).toBeInTheDocument()
    })

    it('stops when the game ends', async () => {
      vi.useFakeTimers()
      const user = await startGame('Beginner', {
        advanceTimers: vi.advanceTimersByTime,
      })
      await user.click(cells()[FIRST])
      await vi.advanceTimersByTimeAsync(2100)

      const mine = minesAfterFirst().findIndex(Boolean)
      await user.click(cells()[mine])
      await vi.advanceTimersByTimeAsync(5000)
      expect(screen.getByText('Time: 2')).toBeInTheDocument()
    })
  })

  describe('losing', () => {
    it('shows every mine, marks the hit one, and ends the game', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      const hit = mine.findIndex(Boolean)
      const other = mine.findIndex((m, i) => m && i !== hit)

      await user.click(cells()[hit])

      expect(status()).toBe('A mine went off. Game over.')
      expect(label(hit)).toMatch(/the one that went off$/)
      expect(label(other)).toMatch(/: mine$/)
      expect(endgame()).not.toHaveClass('hidden')
      expect(endgame().inert).toBe(false)
    })

    it('shows a wrong flag as a mistake', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      const safeHidden = cells().findIndex((_, i) => isHidden(i) && !mine[i])
      await fireEvent.contextMenu(cells()[safeHidden])

      await user.click(cells()[mine.findIndex(Boolean)])
      expect(label(safeHidden)).toMatch(/flagged, but no mine$/)
    })

    it('accepts no clicks on the board afterwards', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      await user.click(cells()[mine.findIndex(Boolean)])

      const before = cells().map((_, i) => label(i))
      const safeHidden = before.findIndex((l) => l.endsWith(': hidden'))
      if (safeHidden >= 0) {
        await user.click(cells()[safeHidden])
        await fireEvent.contextMenu(cells()[safeHidden])
      }
      expect(cells().map((_, i) => label(i))).toEqual(before)
    })
  })

  describe('winning', () => {
    it('flags the remaining mines and zeroes the counter', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      for (let i = 0; i < mine.length; i++) {
        if (!mine[i] && isHidden(i)) await user.click(cells()[i])
      }

      expect(status()).toMatch(/you win!$/)
      expect(screen.getByText('Mines: 0')).toBeInTheDocument()
      mine.forEach((m, i) => {
        if (m) expect(label(i)).toMatch(/: flagged$/)
      })
      expect(endgame()).not.toHaveClass('hidden')
    })
  })

  describe('chording', () => {
    it('clears round a number whose flags match it', async () => {
      const user = await startGame()
      await user.click(cells()[FIRST])
      const mine = minesAfterFirst()
      const { width } = levelOf('beginner')

      // A revealed "1" with a hidden safe neighbour, so the chord has work.
      const around = (i: number) =>
        [-1, 0, 1]
          .flatMap((dr) => [-1, 0, 1].map((dc) => [dr, dc]))
          .filter(([dr, dc]) => dr !== 0 || dc !== 0)
          .map(([dr, dc]) => [Math.floor(i / width) + dr, (i % width) + dc])
          .filter(([r, c]) => r >= 0 && r < width && c >= 0 && c < width)
          .map(([r, c]) => r * width + c)
      const number = cells().findIndex(
        (_, i) =>
          /: 1 mine nearby$/.test(label(i)) &&
          around(i).some((n) => isHidden(n) && !mine[n]),
      )
      // The seed is fixed, so this pins that the layout really offers one.
      expect(number).toBeGreaterThanOrEqual(0)

      const target = around(number).find((n) => mine[n])!
      await fireEvent.contextMenu(cells()[target])
      await user.click(cells()[number])

      for (const n of around(number)) {
        if (!mine[n]) expect(isHidden(n)).toBe(false)
      }
    })
  })

  describe('restarting', () => {
    it('deals a fresh board mid-game, counter and timer reset', async () => {
      const user = await startGame('Intermediate')
      await user.click(cells()[FIRST])
      await fireEvent.contextMenu(
        cells()[cells().findIndex((_, i) => isHidden(i))],
      )

      await user.click(screen.getByRole('button', { name: 'Restart' }))
      expect(cells()).toHaveLength(256)
      expect(cells().every((_, i) => isHidden(i))).toBe(true)
      expect(screen.getByText('Mines: 40')).toBeInTheDocument()
      expect(screen.getByText('Time: 0')).toBeInTheDocument()
      expect(status()).toMatch(/first one is always safe/)
    })

    it('keeps the difficulty on Play Again', async () => {
      const user = await startGame('Intermediate')
      await user.click(cells()[FIRST])
      await user.click(
        cells()[minesAfterFirst('intermediate').findIndex(Boolean)],
      )

      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(cells()).toHaveLength(256)
      expect(endgame()).toHaveClass('hidden')
    })

    it('keeps the endgame buttons mounted but inert while playing', async () => {
      await startGame()
      expect(endgame()).toHaveClass('hidden')
      expect(endgame().inert).toBe(true)
    })
  })

  describe('the keyboard', () => {
    it('makes the board a single Tab stop', async () => {
      await startGame()
      const stops = cells().filter((cell) => cell.tabIndex === 0)
      expect(stops).toHaveLength(1)
    })

    it('moves with the arrows, reveals with Enter and flags with F', async () => {
      const user = await startGame()
      cells()[0].focus()

      await user.keyboard('{ArrowRight}{ArrowDown}')
      expect(document.activeElement).toBe(cells()[10])
      expect(cells()[10].tabIndex).toBe(0)
      expect(cells()[0].tabIndex).toBe(-1)

      await user.keyboard('f')
      expect(label(10)).toMatch(/: flagged$/)
      await user.keyboard('F')
      expect(label(10)).toMatch(/: hidden$/)

      await user.keyboard('{Enter}')
      expect(isHidden(10)).toBe(false)
    })

    it('leaves Ctrl+F and Cmd+F to the browser', async () => {
      const user = await startGame()
      cells()[0].focus()
      await user.keyboard('{Control>}f{/Control}{Meta>}f{/Meta}')
      expect(label(0)).toMatch(/: hidden$/)
    })

    it("doesn't move past the board's edge", async () => {
      const user = await startGame()
      cells()[0].focus()
      await user.keyboard('{ArrowUp}{ArrowLeft}')
      expect(document.activeElement).toBe(cells()[0])
    })
  })
})
