import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import MergeTiles from './MergeTiles.svelte'
import { gameOf, type Cell, type Game } from './game'

/**
 * The rules have their own tests; this covers what only the screen can get
 * wrong -- the three ways to move, the status line, the end row and the
 * labels. jsdom has no layout, so sizing stays in the e2e spec.
 */

/** Always the last empty cell, always a 2: easy to predict in a fixture. */
const lastCellTwo = () => 0.99

function cellsOf(...rows: string[]): Cell[] {
  return rows.flatMap((row) =>
    row
      .trim()
      .split(/\s+/)
      .map((t) => (t === '.' ? null : Number(t))),
  )
}

function start(initial?: Game) {
  const user = userEvent.setup()
  render(MergeTiles, { props: { rng: lastCellTwo, initial } })
  return user
}

function cells(): HTMLElement[] {
  return screen.getAllByRole('img')
}

function label(index: number): string {
  return cells()[index].getAttribute('aria-label') ?? ''
}

function row(r: number): string {
  return cells()
    .slice(r * 4, r * 4 + 4)
    .map((cell) => cell.textContent?.trim() || '.')
    .join(' ')
}

function status(): string {
  return document.querySelector('.status')?.textContent ?? ''
}

function endgame(): HTMLElement {
  return document.querySelector('.endgame') as HTMLElement
}

const SIMPLE = gameOf(cellsOf('. 2 . 2', '. . . .', '. . . .', '. . . .'), {
  score: 4,
  moves: 2,
})

describe('MergeTiles', () => {
  beforeEach(() => {
    location.hash = '#/game/merge-tiles'
  })

  it('opens straight onto a fresh board with two tiles', () => {
    start()
    expect(cells()).toHaveLength(16)
    expect(cells().filter((c) => c.textContent?.trim())).toHaveLength(2)
    expect(screen.getByLabelText('Score: 0')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 0')).toBeTruthy()
    expect(status()).toMatch(/^New game\./)
  })

  it('slides with the on-screen buttons and reports the move', async () => {
    const user = start(SIMPLE)
    await user.click(screen.getByRole('button', { name: 'Left' }))
    expect(row(0)).toBe('4 . . .')
    expect(row(3)).toBe('. . . 2')
    expect(status()).toBe('Slid left. 1 merge, +4. New 2 at row 4, column 4.')
    expect(screen.getByLabelText('Score: 8')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 3')).toBeTruthy()
  })

  it('slides with the arrow keys, and stops them scrolling the page', async () => {
    start(SIMPLE)
    const notPrevented = await fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(notPrevented).toBe(false)
    expect(row(0)).toBe('. . . 4')
  })

  it('slides with W, A, S and D', async () => {
    start(SIMPLE)
    await fireEvent.keyDown(window, { key: 's' })
    expect(row(3)).toBe('. 2 2 2')
    await fireEvent.keyDown(window, { key: 'W' })
    expect(row(0)).toBe('. 2 2 2')
  })

  it('slides on a swipe and ignores a tap', async () => {
    start(SIMPLE)
    const board = screen.getByRole('group', { name: 'Merge Tiles board' })
    await fireEvent.pointerDown(board, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    })
    await fireEvent.pointerUp(board, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    })
    expect(row(0)).toBe('. 2 . 2')

    await fireEvent.pointerDown(board, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    })
    await fireEvent.pointerUp(board, {
      pointerId: 1,
      clientX: 20,
      clientY: 110,
    })
    expect(row(0)).toBe('4 . . .')
  })

  it('says so when a move changes nothing, and adds no tile', async () => {
    const user = start(SIMPLE)
    await user.click(screen.getByRole('button', { name: 'Up' }))
    expect(status()).toBe('Nothing can slide up. No new tile.')
    expect(row(0)).toBe('. 2 . 2')
    expect(screen.getByLabelText('Score: 4')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 2')).toBeTruthy()
  })

  it('labels every cell with its row, column and value', async () => {
    const user = start(SIMPLE)
    expect(label(0)).toBe('Row 1, column 1: empty')
    expect(label(1)).toBe('Row 1, column 2: 2')
    await user.click(screen.getByRole('button', { name: 'Left' }))
    expect(label(0)).toBe('Row 1, column 1: 4, just merged')
    expect(label(15)).toBe('Row 4, column 4: 2, new')
    expect(cells()[0].classList.contains('merged')).toBe(true)
    expect(cells()[15].classList.contains('new')).toBe(true)
  })

  it('resets the score and moves on Restart', async () => {
    const user = start(SIMPLE)
    await user.click(screen.getByRole('button', { name: 'Restart' }))
    expect(screen.getByLabelText('Score: 0')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 0')).toBeTruthy()
    expect(cells().filter((c) => c.textContent?.trim())).toHaveLength(2)
  })

  it('keeps the end row in place but hidden during play', () => {
    start(SIMPLE)
    expect(endgame().classList.contains('hidden')).toBe(true)
    expect(endgame().inert).toBe(true)
  })

  it('wins on 2048, pauses moves, and Keep Going resumes', async () => {
    const user = start(
      gameOf(cellsOf('1024 1024 . .', '. . . .', '. . . .', '. . . .'), {
        score: 10,
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Left' }))
    expect(status()).toMatch(/You made 2048!/)
    expect(endgame().classList.contains('hidden')).toBe(false)
    expect(screen.getByRole('button', { name: 'Keep Going' })).toBeTruthy()

    // Moves wait for a choice.
    await fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(row(0)).toBe('2048 . . .')

    await user.click(screen.getByRole('button', { name: 'Keep Going' }))
    expect(endgame().classList.contains('hidden')).toBe(true)
    expect(screen.getByLabelText('Score: 2058')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 1')).toBeTruthy()
    expect(status()).toBe('Keep going. Score 2058.')
    // The pressed button went inert; focus moves on rather than dropping.
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Up' }),
    )
    await fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(row(3)).toBe('2048 . 2 2')
  })

  it('offers no Keep Going when 2048 also leaves no moves', async () => {
    const user = start(
      gameOf(
        cellsOf('1024 1024 2 4', '4 8 16 32', '64 128 256 512', '2 4 8 16'),
      ),
    )
    await user.click(screen.getByRole('button', { name: 'Left' }))
    expect(status()).toMatch(/You made 2048 — and no moves are left/)
    expect(screen.queryByRole('button', { name: 'Keep Going' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Play Again' })).toBeTruthy()
  })

  it('ends with no moves left, ignores moves, and Play Again deals afresh', async () => {
    const user = start(
      gameOf(cellsOf('. 2 4 8', '4 8 16 32', '8 16 32 64', '16 32 64 128'), {
        score: 300,
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Left' }))
    expect(status()).toBe('No moves left. Final score 300.')
    // The pressed direction button went disabled; focus moves to the end row.
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Play Again' }),
    )
    expect(
      (screen.getByRole('button', { name: 'Right' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    await fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(row(0)).toBe('2 4 8 2')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(screen.getByLabelText('Score: 0')).toBeTruthy()
    expect(screen.getByLabelText('Moves: 0')).toBeTruthy()
    expect(cells().filter((c) => c.textContent?.trim())).toHaveLength(2)
    expect(endgame().classList.contains('hidden')).toBe(true)
  })

  it('goes back to the menu from the end row', async () => {
    const user = start(
      gameOf(cellsOf('2 4 2 4', '4 2 4 2', '2 4 2 4', '4 2 4 2')),
    )
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })
})
