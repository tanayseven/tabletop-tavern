import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { generate, type Grid } from './puzzle'
import Sudoku from './Sudoku.svelte'
import { seededLcg } from '../shared/testing'

/**
 * The rules are covered in game.test.ts and puzzle.test.ts. This covers what
 * only the screen can get wrong: selection, keyboard and pad input, the
 * labels and marks on each cell, and the pad giving way to the end-of-puzzle
 * buttons. jsdom has no layout, so sizing stays in the e2e spec.
 */

const SEED = 12345

/** The Easy puzzle the component will generate from `seededLcg(SEED)`. */
function expectedPuzzle() {
  return generate('easy', seededLcg(SEED))
}

async function startEasy() {
  const user = userEvent.setup()
  render(Sudoku, { rng: seededLcg(SEED) })
  await user.click(screen.getByRole('button', { name: 'Easy' }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Sudoku board' })
}

/** The cell at `row`, `column`, counting from 1 -- found by its label, not DOM order. */
function cell(row: number, column: number): HTMLButtonElement {
  return screen.getByRole('button', {
    name: new RegExp(`^row ${row}, column ${column},`),
  })
}

function rowColumn(index: number): [number, number] {
  return [Math.floor(index / 9) + 1, (index % 9) + 1]
}

function firstEmpty(givens: Grid): number {
  return givens.findIndex((v) => v === null)
}

function firstGiven(givens: Grid): number {
  return givens.findIndex((v) => v !== null)
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('Sudoku', () => {
  beforeEach(() => {
    location.hash = '#/game/sudoku'
  })

  it('starts at the difficulty choice, with no Very Easy', () => {
    render(Sudoku)
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Medium' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    // Straight to the difficulty: no mode, toss or mark screens.
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(Sudoku)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it('goes straight to a puzzle with all 81 cells', async () => {
    await startEasy()
    expect(board().querySelectorAll('button')).toHaveLength(81)
    const left = expectedPuzzle().givens.filter((v) => v === null).length
    expect(status()).toBe(`${left} cells left`)
    expect(screen.getByLabelText(`Cells left: ${left}`)).toBeInTheDocument()
  })

  it('selects nothing at the start, and makes the board one tab stop', async () => {
    await startEasy()
    expect(board().querySelectorAll('.selected')).toHaveLength(0)
    const stops = [...board().querySelectorAll('button')].filter(
      (b) => b.tabIndex === 0,
    )
    expect(stops).toHaveLength(1)
  })

  it('types a digit into a selected empty cell', async () => {
    const user = await startEasy()
    const { givens } = expectedPuzzle()
    const [r, c] = rowColumn(firstEmpty(givens))
    const left = givens.filter((v) => v === null).length

    await user.click(cell(r, c))
    expect(cell(r, c)).toHaveClass('selected')
    await user.keyboard('5')

    expect(cell(r, c).textContent?.trim()).toBe('5')
    // An entry is announced as its bare digit, as in Mini Sudoku. 5 may clash.
    expect(cell(r, c).getAttribute('aria-label')).toMatch(
      new RegExp(`^row ${r}, column ${c}, 5(, conflicts)?$`),
    )
    expect(status()).toMatch(new RegExp(`^${left - 1} cells left`))
    expect(screen.getByLabelText(`Cells left: ${left - 1}`)).toBeInTheDocument()
  })

  it('places a digit with the number pad alone', async () => {
    const user = await startEasy()
    const [r, c] = rowColumn(firstEmpty(expectedPuzzle().givens))

    await user.click(cell(r, c))
    await user.click(screen.getByRole('button', { name: '4' }))
    expect(cell(r, c).textContent?.trim()).toBe('4')

    // And replaces it, without erasing first.
    await user.click(screen.getByRole('button', { name: '7' }))
    expect(cell(r, c).textContent?.trim()).toBe('7')
  })

  it('empties an entry with Erase, Backspace or Delete', async () => {
    const user = await startEasy()
    const [r, c] = rowColumn(firstEmpty(expectedPuzzle().givens))
    await user.click(cell(r, c))

    for (const clear of [
      () => user.click(screen.getByRole('button', { name: 'Erase' })),
      () => user.keyboard('{Backspace}'),
      () => user.keyboard('{Delete}'),
    ]) {
      await user.keyboard('5')
      expect(cell(r, c).textContent?.trim()).toBe('5')
      await clear()
      expect(cell(r, c).textContent?.trim()).toBe('')
      expect(cell(r, c).getAttribute('aria-label')).toMatch(/empty$/)
    }
  })

  it('ignores keys that are not the digits 1 to 9', async () => {
    const user = await startEasy()
    const [r, c] = rowColumn(firstEmpty(expectedPuzzle().givens))
    await user.click(cell(r, c))
    const before = status()

    await user.keyboard('0a{Enter} ')
    expect(cell(r, c).textContent?.trim()).toBe('')
    expect(status()).toBe(before)
  })

  it('never overwrites or erases a given', async () => {
    const user = await startEasy()
    const { givens } = expectedPuzzle()
    const index = firstGiven(givens)
    const [r, c] = rowColumn(index)
    const digit = String(givens[index])
    const other = digit === '9' ? '1' : '9'

    await user.click(cell(r, c))
    await user.keyboard(other)
    await user.keyboard('{Backspace}')
    await user.click(screen.getByRole('button', { name: 'Erase' }))

    expect(cell(r, c).textContent?.trim()).toBe(digit)
    expect(cell(r, c)).toHaveClass('given')
    expect(cell(r, c).getAttribute('aria-label')).toMatch(
      new RegExp(`given ${digit}$`),
    )
  })

  it('moves with the arrow keys and stops at the edges', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    await user.keyboard('{ArrowUp}{ArrowLeft}')
    expect(cell(1, 1)).toHaveClass('selected')

    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(cell(2, 2)).toHaveClass('selected')
    expect(cell(2, 2)).toHaveFocus()
    expect(cell(2, 2).tabIndex).toBe(0)
    expect(cell(1, 1).tabIndex).toBe(-1)
  })

  it('marks both clashing cells, and clears both once fixed', async () => {
    const user = await startEasy()
    const { givens } = expectedPuzzle()
    // An empty cell in the same row as a given: entering that given's digit
    // must mark the pair.
    const empty = firstEmpty(givens)
    const row = Math.floor(empty / 9)
    const partner = givens.findIndex(
      (v, i) => v !== null && Math.floor(i / 9) === row,
    )
    const [er, ec] = rowColumn(empty)
    const [pr, pc] = rowColumn(partner)

    await user.click(cell(er, ec))
    await user.keyboard(String(givens[partner]))

    expect(cell(er, ec)).toHaveClass('clash')
    expect(cell(pr, pc)).toHaveClass('clash')
    expect(cell(er, ec).getAttribute('aria-label')).toMatch(/, conflicts$/)
    expect(cell(pr, pc).getAttribute('aria-label')).toMatch(/, conflicts$/)
    expect(status()).toMatch(/some numbers clash/)

    await user.keyboard('{Backspace}')
    expect(cell(er, ec)).not.toHaveClass('clash')
    expect(cell(pr, pc)).not.toHaveClass('clash')
    expect(status()).not.toMatch(/clash/)
  })

  it('tints the selection’s row, column and box, and lights matching digits', async () => {
    const user = await startEasy()
    const { givens } = expectedPuzzle()
    const index = firstGiven(givens)
    const [r, c] = rowColumn(index)
    await user.click(cell(r, c))

    // 20 peers, less any that hold the same digit (there are none: the
    // puzzle has no clashes), so 20 tinted -- plus every other copy lit.
    expect(board().querySelectorAll('.peer')).toHaveLength(20)
    const copies = givens.filter(
      (v, i) => v === givens[index] && i !== index,
    ).length
    expect(board().querySelectorAll('.same')).toHaveLength(copies)

    // An empty cell tints the same but lights no digits.
    const [er, ec] = rowColumn(firstEmpty(givens))
    await user.click(cell(er, ec))
    expect(board().querySelectorAll('.peer')).toHaveLength(20)
    expect(board().querySelectorAll('.same')).toHaveLength(0)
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

    const pad = screen.getByRole('group', { name: 'Number pad' })
    expect(pad.inert).toBe(false)
  })

  it('solves, locks the board, and starts a fresh puzzle on New Puzzle', async () => {
    const user = await startEasy()
    const { givens, solution } = expectedPuzzle()

    for (let i = 0; i < 81; i++) {
      if (givens[i] !== null) continue
      const [r, c] = rowColumn(i)
      await user.click(cell(r, c))
      await user.keyboard(String(solution[i]))
    }

    expect(status()).toBe('Solved!')
    const pad = screen.getByRole('group', { name: 'Number pad', hidden: true })
    expect(pad.inert).toBe(true)
    expect(pad).toHaveClass('hidden')

    const again = screen.getByRole('button', { name: 'New Puzzle' })
    expect((again.closest('.endgame') as HTMLElement).inert).toBe(false)
    expect(again).toHaveFocus()

    // No more input: Backspace on a filled entry changes nothing.
    const [r, c] = rowColumn(firstEmpty(givens))
    await user.click(cell(r, c))
    await user.keyboard('{Backspace}')
    expect(cell(r, c).textContent?.trim()).toBe(
      String(solution[firstEmpty(givens)]),
    )
    expect(status()).toBe('Solved!')

    await user.click(again)
    expect(status()).toMatch(/cells left$/)
    expect(board().querySelectorAll('.selected')).toHaveLength(0)
    // Focus is not dropped on the page as New Puzzle goes inert.
    expect(board()).toHaveFocus()
    expect(screen.getByRole('group', { name: 'Number pad' }).inert).toBe(false)

    const lines = await history(user)
    expect(lines).toHaveLength(givens.filter((v) => v === null).length + 3)
    expect(lines.slice(-2)).toEqual(['Solved!', 'New game'])
  })

  it('leaves for the menu from Back to Menu once solved', async () => {
    const user = await startEasy()
    const { givens, solution } = expectedPuzzle()
    for (let i = 0; i < 81; i++) {
      if (givens[i] !== null) continue
      const [r, c] = rowColumn(i)
      await user.click(cell(r, c))
      await user.keyboard(String(solution[i]))
    }
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })
})
