import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Nonograms from './Nonograms.svelte'
import { generate } from './puzzle'
import { seededLcg } from '../shared/testing'

/**
 * The rules are covered in game.test.ts and puzzle.test.ts. This covers what
 * only the screen can get wrong: the tool switch, keyboard input, the labels
 * and marks on cells and clues, and the switch giving way to the
 * end-of-puzzle buttons. jsdom has no layout, so sizing stays in the e2e spec.
 */

const SEED = 4242

/** The Easy puzzle the component will generate from `seededLcg(SEED)`. */
function expectedPuzzle() {
  return generate('easy', seededLcg(SEED))
}

async function startEasy() {
  const user = userEvent.setup()
  render(Nonograms, { rng: seededLcg(SEED) })
  await user.click(screen.getByRole('button', { name: 'Easy' }))
  return user
}

function grid() {
  return screen.getByRole('group', { name: 'Nonograms grid' })
}

function cells(): HTMLButtonElement[] {
  return Array.from(grid().querySelectorAll('button'))
}

/** The cell at `row`, `column`, counting from 1 -- found by its label. */
function cell(row: number, column: number): HTMLButtonElement {
  return screen.getByRole('button', {
    name: new RegExp(`^Row ${row}, column ${column},`),
    hidden: true,
  })
}

function clue(kind: 'Row' | 'Column', index: number): HTMLElement {
  return screen.getByRole('img', {
    name: new RegExp(`^${kind} ${index} clue:`),
  })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** Shades every cell of the answer, which solves the puzzle. */
async function solve(user: ReturnType<typeof userEvent.setup>) {
  const { solution, size } = expectedPuzzle()
  for (let i = 0; i < solution.length; i++) {
    if (!solution[i]) continue
    await user.click(cell(Math.floor(i / size) + 1, (i % size) + 1))
  }
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('Nonograms', () => {
  beforeEach(() => {
    location.hash = '#/game/nonograms'
  })

  it('starts at the difficulty choice, with three sizes and no Very Easy', () => {
    render(Nonograms)
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Medium' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.getByText(/5 by 5/)).toBeInTheDocument()
    expect(screen.getByText(/8 by 8/)).toBeInTheDocument()
    expect(screen.getByText(/10 by 10/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    // Straight to the difficulty: no mode, toss or mark screens.
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(Nonograms)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it.each([
    ['Easy', 5],
    ['Medium', 8],
    ['Hard', 10],
  ])(
    'goes straight from %s to a blank %i-cell-wide puzzle',
    async (name, n) => {
      const user = userEvent.setup()
      render(Nonograms)
      await user.click(screen.getByRole('button', { name }))
      expect(cells()).toHaveLength(n * n)
      expect(cells().every((c) => /, blank$/.test(c.ariaLabel ?? ''))).toBe(
        true,
      )
      const rowClues = screen.getByRole('group', { name: 'Row clues' })
      const columnClues = screen.getByRole('group', { name: 'Column clues' })
      expect(rowClues.children).toHaveLength(n)
      expect(columnClues.children).toHaveLength(n)
    },
  )

  it('shows each clue in reading order, one number per run', async () => {
    await startEasy()
    const { rows, columns } = expectedPuzzle()
    rows.forEach((c, r) => {
      const el = clue('Row', r + 1)
      const numbers = [...el.querySelectorAll('span:not(.warn)')].map(
        (s) => s.textContent,
      )
      expect(numbers).toEqual(c.map(String))
    })
    columns.forEach((c, i) => {
      expect(clue('Column', i + 1).getAttribute('aria-label')).toMatch(
        new RegExp(`^Column ${i + 1} clue: ${c.join(' ')}`),
      )
    })
  })

  it('starts with the Shade tool and a status that counts lines', async () => {
    await startEasy()
    expect(screen.getByRole('button', { name: 'Shade' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Cross' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(status()).toMatch(
      /^\d of 5 rows and \d of 5 columns match their clues\.$/,
    )
    expect(screen.getByLabelText(/^Rows done: \d of 5$/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Columns done: \d of 5$/)).toBeInTheDocument()
  })

  it('shades with a tap, and a second tap makes the cell blank', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    expect(cell(1, 1)).toHaveClass('shaded')
    expect(cell(1, 1).getAttribute('aria-label')).toBe(
      'Row 1, column 1, shaded',
    )
    await user.click(cell(1, 1))
    expect(cell(1, 1)).not.toHaveClass('shaded')
    expect(cell(1, 1).getAttribute('aria-label')).toBe('Row 1, column 1, blank')
  })

  it('crosses with the Cross tool, and replaces a shade with a cross', async () => {
    const user = await startEasy()
    await user.click(cell(2, 2))
    await user.click(screen.getByRole('button', { name: 'Cross' }))
    expect(screen.getByRole('button', { name: 'Cross' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(cell(2, 2))
    expect(cell(2, 2).textContent?.trim()).toBe('×')
    expect(cell(2, 2).getAttribute('aria-label')).toMatch(/, crossed$/)

    await user.click(cell(2, 2))
    expect(cell(2, 2).getAttribute('aria-label')).toMatch(/, blank$/)
  })

  it('marks with S, X and Backspace, and applies the tool with Space and Enter', async () => {
    const user = await startEasy()
    cell(1, 1).focus()

    await user.keyboard('s')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, shaded$/)
    await user.keyboard('x')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, crossed$/)
    await user.keyboard('X')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, blank$/)

    await user.keyboard('{Enter}')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, shaded$/)
    await user.keyboard('{Backspace}')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, blank$/)
    await user.keyboard(' ')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, shaded$/)
    await user.keyboard('{Delete}')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(/, blank$/)
  })

  it('ignores every other key', async () => {
    const user = await startEasy()
    cell(1, 1).focus()
    const before = status()
    await user.keyboard('a1z{Home}c')
    expect(cells().every((c) => /, blank$/.test(c.ariaLabel ?? ''))).toBe(true)
    expect(status()).toBe(before)
  })

  it('moves with the arrows, one stop at a time, and stops at the edges', async () => {
    const user = await startEasy()
    const stops = () => cells().filter((c) => c.tabIndex === 0)
    expect(stops()).toEqual([cell(1, 1)])

    cell(1, 1).focus()
    await user.keyboard('{ArrowUp}{ArrowLeft}')
    expect(cell(1, 1)).toHaveFocus()

    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(cell(2, 2)).toHaveFocus()
    expect(cell(2, 2)).toHaveClass('selected')
    expect(stops()).toEqual([cell(2, 2)])

    await user.keyboard('s')
    expect(cell(2, 2).getAttribute('aria-label')).toMatch(/, shaded$/)
  })

  it('tints the selected row and column, and their clues', async () => {
    const user = await startEasy()
    await user.click(screen.getByRole('button', { name: 'Cross' }))
    await user.click(cell(3, 4))
    // Row 3 and column 4 share one cell: 5 + 5 - 1.
    expect(grid().querySelectorAll('.tinted')).toHaveLength(9)
    expect(clue('Row', 3)).toHaveClass('tinted')
    expect(clue('Column', 4)).toHaveClass('tinted')
    expect(clue('Row', 2)).not.toHaveClass('tinted')
  })

  it('strikes a matched clue, flags an over-full one, and counts both', async () => {
    const user = await startEasy()
    const { rows, solution } = expectedPuzzle()
    const r = rows.findIndex((c) => c[0] !== 0)
    const row = r + 1
    const total = rows[r].reduce((a, b) => a + b, 0)

    // Shade that row's answer: its clue matches.
    for (let c = 0; c < 5; c++) {
      if (solution[r * 5 + c]) await user.click(cell(row, c + 1))
    }
    expect(clue('Row', row)).toHaveClass('matched')
    expect(clue('Row', row).getAttribute('aria-label')).toMatch(/, matched$/)

    // Fill the rest of the row: more shaded cells than the clue allows,
    // unless the clue already fills it.
    if (total < 5) {
      for (let c = 0; c < 5; c++) {
        if (!solution[r * 5 + c]) await user.click(cell(row, c + 1))
      }
      expect(clue('Row', row)).toHaveClass('over')
      expect(clue('Row', row).textContent).toMatch(/^!/)
      expect(clue('Row', row).getAttribute('aria-label')).toMatch(
        /too many shaded cells$/,
      )
      expect(status()).toMatch(/A line has too many shaded cells\.$/)

      // Clearing the extra cells removes the warning, and the clue is
      // struck through again.
      for (let c = 0; c < 5; c++) {
        if (!solution[r * 5 + c]) await user.click(cell(row, c + 1))
      }
      expect(clue('Row', row)).not.toHaveClass('over')
      expect(clue('Row', row)).toHaveClass('matched')
      expect(status()).not.toMatch(/too many/)
    }
  })

  it('keeps the end-of-puzzle buttons mounted but inert while solving', async () => {
    await startEasy()
    const again = screen.getByRole('button', {
      name: 'New Puzzle',
      hidden: true,
    })
    const endgame = again.closest('.endgame') as HTMLElement
    expect(endgame).toHaveClass('hidden')
    // Svelte sets `inert` as a property, not an attribute.
    expect(endgame.inert).toBe(true)
    expect(screen.getByRole('group', { name: 'Tool' }).inert).toBe(false)
  })

  it('solves without crosses, locks the grid, and starts a fresh puzzle', async () => {
    const user = await startEasy()
    const first = expectedPuzzle()
    await solve(user)

    expect(status()).toBe('Solved!')
    const tools = screen.getByRole('group', { name: 'Tool', hidden: true })
    expect(tools.inert).toBe(true)
    expect(tools).toHaveClass('hidden')
    const again = screen.getByRole('button', { name: 'New Puzzle' })
    expect((again.closest('.endgame') as HTMLElement).inert).toBe(false)
    expect(again).toHaveFocus()

    // No more marks, by tap or by key.
    const blank = first.solution.findIndex((v) => !v)
    const target = cell(Math.floor(blank / 5) + 1, (blank % 5) + 1)
    await user.click(target)
    await user.keyboard('s')
    expect(target.getAttribute('aria-label')).toMatch(/, blank$/)
    expect(status()).toBe('Solved!')

    await user.click(again)
    expect(status()).not.toBe('Solved!')
    expect(cells()).toHaveLength(25)
    expect(cells().every((c) => /, blank$/.test(c.ariaLabel ?? ''))).toBe(true)
    // A fresh puzzle, not the one just solved.
    const labels = [...document.querySelectorAll('.clue')].map((el) =>
      el.getAttribute('aria-label'),
    )
    const old = [
      ...first.columns.map((c, i) => `Column ${i + 1} clue: ${c.join(' ')}`),
      ...first.rows.map((c, i) => `Row ${i + 1} clue: ${c.join(' ')}`),
    ]
    expect(labels.map((l) => l?.replace(/, matched$/, ''))).not.toEqual(old)
    // Focus lands on the grid rather than being dropped on the page.
    expect(cell(1, 1)).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Shade' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const lines = await history(user)
    expect(lines).toHaveLength(first.solution.filter(Boolean).length + 3)
    expect(lines.slice(-2)).toEqual(['Solved!', 'New game'])
  })

  it('leaves for the menu from Back to Menu once solved', async () => {
    const user = await startEasy()
    await solve(user)
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })
})
