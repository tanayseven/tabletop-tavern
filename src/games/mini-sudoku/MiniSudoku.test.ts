import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { specOf } from './grid'
import MiniSudoku from './MiniSudoku.svelte'
import { generatePuzzle } from './puzzle'
import { seededRng } from '../shared/random'

/**
 * Which cells are marked, tinted and locked is real logic that changes on
 * every keypress, and a bug in the wiring is invisible to the rules tests.
 * jsdom has no layout, so everything about sizing stays in the e2e spec.
 *
 * The component takes an injectable random source, so every test here plays
 * a known puzzle: the one `generatePuzzle` deals from the same seed.
 */

const SEED = 11

/** The puzzle and answer the component will deal on its first New Puzzle. */
function expected(level: 'easy' | 'medium' | 'hard' = 'easy') {
  const puzzle = generatePuzzle(level, seededRng(SEED))
  return { givens: puzzle.givens, solution: puzzle.solution }
}

async function startPuzzle(level: 'Easy' | 'Medium' | 'Hard' = 'Easy') {
  const user = userEvent.setup()
  render(MiniSudoku, { rng: seededRng(SEED) })
  await user.click(screen.getByRole('button', { name: level }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Mini Sudoku board' })
}

/** The cell at a 1-based row and column, found by its own label. */
function cell(row: number, column: number): HTMLButtonElement {
  return within(board()).getByRole('button', {
    name: new RegExp(`^row ${row}, column ${column},`),
  })
}

function indexOf(row: number, column: number) {
  return (row - 1) * 6 + (column - 1)
}

function rowColOf(index: number): [number, number] {
  return [Math.floor(index / 6) + 1, (index % 6) + 1]
}

/** Empty cells, in reading order. */
function emptyCells(givens: readonly (number | null)[]): number[] {
  return givens.flatMap((g, i) => (g === null ? [i] : []))
}

/** Any given, as [row, column, digit]. */
function aGiven(givens: readonly (number | null)[]): [number, number, number] {
  const index = givens.findIndex((g) => g !== null)
  return [...rowColOf(index), givens[index]!]
}

function pad(name: string) {
  return within(screen.getByRole('group', { name: 'Number pad' })).getByRole(
    'button',
    { name },
  )
}

function status() {
  return document.querySelector('.status')!.textContent
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('MiniSudoku', () => {
  beforeEach(() => {
    location.hash = '#/game/mini-sudoku'
  })

  describe('flow', () => {
    it('offers Easy, Medium and Hard, and goes straight to a puzzle', async () => {
      await startPuzzle('Medium')
      expect(board()).toBeInTheDocument()
      expect(within(board()).getAllByRole('button')).toHaveLength(36)
      // No mode, coin toss or mark screens on the way.
      expect(screen.queryByText(/Heads|Player vs/)).toBeNull()
    })

    it('deals a puzzle of the chosen difficulty', async () => {
      await startPuzzle('Hard')
      const { givens } = expected('hard')
      expect(status()).toBe(`${emptyCells(givens).length} cells left`)
    })

    it('returns to the menu from the difficulty screen', async () => {
      const user = userEvent.setup()
      render(MiniSudoku)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })

    it('names each difficulty plainly and describes it separately', () => {
      render(MiniSudoku)
      const easy = screen.getByRole('button', { name: 'Easy' })
      expect(easy).toHaveAccessibleDescription(/20 cells given/)
    })
  })

  describe('the board', () => {
    it('shows the givens, and no cell is selected at the start', async () => {
      await startPuzzle()
      const { givens } = expected()
      expect(
        specOf(
          within(board())
            .getAllByRole('button')
            .map((b) => b.getAttribute('aria-label')!)
            .sort((a, b) => cellOrder(a) - cellOrder(b))
            .map((label) => {
              const m = label.match(/given (\d)/)
              return m ? Number(m[1]) : null
            }),
        ),
      ).toBe(specOf(givens))
      expect(document.querySelector('.cell.selected')).toBeNull()
    })

    it('announces row, column and given / entry / empty for each cell', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const [gr, gc, gd] = aGiven(givens)
      expect(cell(gr, gc)).toHaveAccessibleName(
        `row ${gr}, column ${gc}, given ${gd}`,
      )

      const [er, ec] = rowColOf(emptyCells(givens)[0])
      expect(cell(er, ec)).toHaveAccessibleName(
        `row ${er}, column ${ec}, empty`,
      )
      await user.click(cell(er, ec))
      await user.keyboard('4')
      expect(cell(er, ec).getAttribute('aria-label')).toMatch(
        new RegExp(`^row ${er}, column ${ec}, 4`),
      )
    })

    it('marks givens apart from entries by class, which carries the weight', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const [gr, gc] = aGiven(givens)
      const [er, ec] = rowColOf(emptyCells(givens)[0])
      await user.click(cell(er, ec))
      await user.keyboard('1')
      expect(cell(gr, gc)).toHaveClass('given')
      expect(cell(er, ec)).toHaveClass('entry')
      expect(cell(er, ec)).not.toHaveClass('given')
    })
  })

  describe('entering and erasing', () => {
    it('types a digit into the selected empty cell', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const left = emptyCells(givens).length
      const [r, c] = rowColOf(emptyCells(givens)[0])

      await user.click(cell(r, c))
      await user.keyboard('5')
      expect(cell(r, c)).toHaveTextContent('5')
      expect(status()).toMatch(new RegExp(`^${left - 1} cells left`))
      expect(
        screen.getByLabelText(`Cells left: ${left - 1}`),
      ).toBeInTheDocument()
    })

    it('places a digit with the number pad alone', async () => {
      const user = await startPuzzle()
      const [r, c] = rowColOf(emptyCells(expected().givens)[0])
      await user.click(cell(r, c))
      await user.click(pad('3'))
      expect(cell(r, c)).toHaveTextContent('3')
    })

    it('replaces an existing entry', async () => {
      const user = await startPuzzle()
      const [r, c] = rowColOf(emptyCells(expected().givens)[0])
      await user.click(cell(r, c))
      await user.keyboard('5')
      await user.keyboard('4')
      expect(cell(r, c)).toHaveTextContent('4')
    })

    it('empties a cell with Erase, Backspace and Delete', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const left = emptyCells(givens).length
      const [r, c] = rowColOf(emptyCells(givens)[0])
      await user.click(cell(r, c))

      for (const action of [
        () => user.click(pad('Erase')),
        () => user.keyboard('{Backspace}'),
        () => user.keyboard('{Delete}'),
      ]) {
        await user.keyboard('5')
        expect(cell(r, c)).toHaveTextContent('5')
        await action()
        expect(cell(r, c)).toHaveTextContent('')
        expect(status()).toBe(`${left} cells left`)
      }
    })

    it('ignores keys that are not digits 1 to 6', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const left = emptyCells(givens).length
      const [r, c] = rowColOf(emptyCells(givens)[0])
      await user.click(cell(r, c))
      await user.keyboard('7890ax ')
      expect(cell(r, c)).toHaveTextContent('')
      expect(status()).toBe(`${left} cells left`)
    })

    it('never overwrites or erases a given', async () => {
      const user = await startPuzzle()
      const [r, c, d] = aGiven(expected().givens)
      await user.click(cell(r, c))
      await user.keyboard(String((d % 6) + 1))
      await user.click(pad('Erase'))
      await user.keyboard('{Backspace}')
      expect(cell(r, c)).toHaveTextContent(String(d))
    })
  })

  describe('clashes', () => {
    it('marks both an entry and the given it clashes with', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      // An empty cell sharing a row with a given: put that given's digit in it.
      const empty = emptyCells(givens).find((i) =>
        givens.some(
          (g, j) => g !== null && Math.floor(j / 6) === Math.floor(i / 6),
        ),
      )!
      const rowStart = Math.floor(empty / 6) * 6
      const givenIndex = givens.findIndex(
        (g, j) => g !== null && j >= rowStart && j < rowStart + 6,
      )
      const digit = givens[givenIndex]!
      const [r, c] = rowColOf(empty)
      const [gr, gc] = rowColOf(givenIndex)

      await user.click(cell(r, c))
      await user.keyboard(String(digit))

      expect(cell(r, c)).toHaveClass('conflict')
      expect(cell(gr, gc)).toHaveClass('conflict')
      expect(cell(gr, gc).getAttribute('aria-label')).toMatch(/, conflicts$/)
      expect(status()).toMatch(/some numbers clash/)

      // Removing it clears the mark from both, and from the status line.
      await user.keyboard('{Backspace}')
      expect(cell(gr, gc)).not.toHaveClass('conflict')
      expect(document.querySelector('.conflict')).toBeNull()
      expect(status()).not.toMatch(/clash/)
    })

    it('does not mark a wrong digit that clashes with nothing', async () => {
      const user = await startPuzzle('Hard')
      const { givens, solution } = expected('hard')
      // A cell where some wrong digit sees no copy of itself.
      const grid = [...givens]
      let target: [number, number] | null = null
      for (const i of emptyCells(givens)) {
        for (let d = 1; d <= 6 && !target; d++) {
          if (d === solution[i]) continue
          const r = Math.floor(i / 6)
          const c = i % 6
          const box = Math.floor(r / 2) * 2 + Math.floor(c / 3)
          const sees = grid.some((g, j) => {
            const jr = Math.floor(j / 6)
            const jc = j % 6
            const jb = Math.floor(jr / 2) * 2 + Math.floor(jc / 3)
            return g === d && (jr === r || jc === c || jb === box)
          })
          if (!sees) target = [i, d]
        }
        if (target) break
      }
      expect(target).not.toBeNull()
      const [index, digit] = target!
      const [r, c] = rowColOf(index)
      await user.click(cell(r, c))
      await user.keyboard(String(digit))
      expect(cell(r, c)).toHaveTextContent(String(digit))
      expect(document.querySelector('.conflict')).toBeNull()
    })
  })

  describe('highlighting', () => {
    it('tints the row, column and box and highlights the same digit', async () => {
      const user = await startPuzzle()
      const { givens } = expected()
      const [r, c, d] = aGiven(givens)
      await user.click(cell(r, c))

      expect(cell(r, c)).toHaveClass('selected')
      const same = givens.flatMap((g, i) =>
        g === d && i !== indexOf(r, c) ? [i] : [],
      )
      for (const i of same) expect(cell(...rowColOf(i))).toHaveClass('same')
      // 12 peers, less any holding the same digit (there can't be one).
      expect(document.querySelectorAll('.cell.peer')).toHaveLength(12)
    })

    it('highlights no digits when an empty cell is selected', async () => {
      const user = await startPuzzle()
      const [r, c] = rowColOf(emptyCells(expected().givens)[0])
      await user.click(cell(r, c))
      expect(document.querySelectorAll('.cell.peer')).toHaveLength(12)
      expect(document.querySelectorAll('.cell.same')).toHaveLength(0)
    })
  })

  describe('keyboard', () => {
    it('moves the selection with the arrow keys and stops at the edges', async () => {
      const user = await startPuzzle()
      await user.click(cell(1, 1))
      await user.keyboard('{ArrowUp}{ArrowLeft}')
      expect(cell(1, 1)).toHaveClass('selected')
      expect(cell(1, 1)).toHaveFocus()

      await user.keyboard('{ArrowRight}{ArrowRight}')
      expect(cell(1, 3)).toHaveClass('selected')
      await user.keyboard('{ArrowDown}')
      expect(cell(2, 3)).toHaveClass('selected')
      expect(cell(2, 3)).toHaveFocus()
    })

    it('is a single tab stop, landing on the selected cell', async () => {
      const user = await startPuzzle()
      const tabbable = () =>
        within(board())
          .getAllByRole('button')
          .filter((b) => b.tabIndex === 0)
      expect(tabbable()).toEqual([cell(1, 1)])

      await user.click(cell(2, 6))
      expect(tabbable()).toEqual([cell(2, 6)])
    })
  })

  describe('solving', () => {
    async function solveAllBut(user: ReturnType<typeof userEvent.setup>) {
      const { givens, solution } = expected()
      const empties = emptyCells(givens)
      for (const i of empties.slice(0, -1)) {
        await user.click(cell(...rowColOf(i)))
        await user.keyboard(String(solution[i]))
      }
      return { last: empties[empties.length - 1], solution }
    }

    it('keeps the end-of-puzzle buttons mounted but inert until solved', async () => {
      await startPuzzle()
      const newPuzzle = screen.getByRole('button', {
        name: 'New Puzzle',
        hidden: true,
      })
      const row = newPuzzle.closest('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
      // Svelte sets `inert` as a DOM property rather than an attribute.
      expect(row.inert).toBe(true)

      const padRow = screen.getByRole('group', { name: 'Number pad' })
      expect(padRow.inert).toBe(false)
    })

    it('solves on the last cell, locks the board, and swaps pad for endgame', async () => {
      const user = await startPuzzle()
      const { last, solution } = await solveAllBut(user)
      expect(status()).toBe('1 cell left')

      await user.click(cell(...rowColOf(last)))
      await user.keyboard(String(solution[last]))
      expect(status()).toBe('Solved!')

      const padRow = document.querySelector('.pad') as HTMLElement
      const endgame = document.querySelector('.endgame') as HTMLElement
      expect(padRow.inert).toBe(true)
      expect(padRow).toHaveClass('hidden')
      expect(endgame.inert).toBe(false)
      expect(screen.getByRole('button', { name: 'New Puzzle' })).toHaveFocus()

      // Cells can still be selected, but nothing changes them.
      const [r, c] = rowColOf(last)
      await user.click(cell(r, c))
      await user.keyboard('{Backspace}')
      await user.keyboard(String((solution[last] % 6) + 1))
      expect(cell(r, c)).toHaveTextContent(String(solution[last]))
      expect(status()).toBe('Solved!')
    })

    it('is not solved while full but clashing, and solves once fixed', async () => {
      const user = await startPuzzle()
      const { last, solution } = await solveAllBut(user)
      const wrong = (solution[last] % 6) + 1
      const [r, c] = rowColOf(last)
      await user.click(cell(r, c))
      await user.keyboard(String(wrong))
      expect(status()).toBe('The grid is full, but some numbers clash.')

      await user.keyboard(String(solution[last]))
      expect(status()).toBe('Solved!')
    })

    it('deals a fresh puzzle at the same difficulty from New Puzzle', async () => {
      const user = await startPuzzle()
      const { last, solution } = await solveAllBut(user)
      await user.click(cell(...rowColOf(last)))
      await user.keyboard(String(solution[last]))

      await user.click(screen.getByRole('button', { name: 'New Puzzle' }))

      // The same seeded source deals the next Easy puzzle, as the game would.
      const rng = seededRng(SEED)
      generatePuzzle('easy', rng)
      const next = generatePuzzle('easy', rng)
      expect(status()).toBe(`${emptyCells(next.givens).length} cells left`)
      expect(specOf(next.givens)).not.toBe(specOf(expected().givens))
      expect(document.querySelector('.cell.selected')).toBeNull()
      // Focus is not dropped on the page as New Puzzle goes inert.
      expect(board()).toHaveFocus()
      expect((document.querySelector('.pad') as HTMLElement).inert).toBe(false)
      expect(
        within(board())
          .getAllByRole('button')
          .some((b) => b.getAttribute('aria-label')!.endsWith(', empty')),
      ).toBe(true)

      const lines = await history(user)
      expect(lines).toHaveLength(emptyCells(expected().givens).length + 3)
      expect(lines.slice(-2)).toEqual(['Solved!', 'New game'])
    })
  })
})

/** Reading-order index of a cell from its label, since the DOM is box-major. */
function cellOrder(label: string): number {
  const m = label.match(/^row (\d), column (\d)/)!
  return indexOf(Number(m[1]), Number(m[2]))
}
