import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import KillerSudoku from './KillerSudoku.svelte'
import { generate } from './puzzle'
import { seededRng } from '../shared/random'

/**
 * The rules are covered in game.test.ts, puzzle.test.ts and solver.test.ts.
 * This covers what only the screen can get wrong: the build, selection,
 * keyboard and pad input, the cage totals, outlines and marks on each cell,
 * and the pad giving way to the end-of-puzzle buttons. jsdom has no layout,
 * so sizing stays in the e2e spec.
 */

const SEED = 12345

/** The Easy puzzle the component will generate from `seededRng(SEED)`. */
function expectedPuzzle() {
  return generate('easy', seededRng(SEED))
}

/** Chooses Easy and waits for the puzzle to be built. */
async function startEasy() {
  const user = userEvent.setup()
  render(KillerSudoku, { rng: seededRng(SEED) })
  await user.click(screen.getByRole('button', { name: 'Easy' }))
  await screen.findByRole('button', { name: /^row 1, column 1,/ })
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Killer Sudoku board' })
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

function digitIn(el: HTMLElement): string {
  return el.querySelector('.digit')?.textContent?.trim() ?? ''
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** A cell, and another in its cage sharing no row, column or box, if there is one. */
function cagePairApart(): [number, number] | null {
  for (const { cells } of expectedPuzzle().cages) {
    for (const a of cells) {
      for (const b of cells) {
        const ra = Math.floor(a / 9)
        const rb = Math.floor(b / 9)
        const ca = a % 9
        const cb = b % 9
        const box = (r: number, c: number) =>
          Math.floor(r / 3) * 3 + Math.floor(c / 3)
        if (ra !== rb && ca !== cb && box(ra, ca) !== box(rb, cb)) {
          return [a, b]
        }
      }
    }
  }
  return null
}

// Solving clicks and types into all 81 cells, which takes a few seconds of
// jsdom work and runs well past the 5s default while the full suite is busy.
const SOLVE_TIMEOUT = 20_000

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('KillerSudoku', () => {
  beforeEach(() => {
    location.hash = '#/game/killer-sudoku'
  })

  it('starts at the difficulty choice, with no Very Easy', () => {
    render(KillerSudoku)
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Medium' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    // Straight to the difficulty: no mode, toss or mark screens.
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(KillerSudoku)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it('says it is building, then goes straight to an empty puzzle', async () => {
    const user = userEvent.setup()
    render(KillerSudoku, { rng: seededRng(SEED) })
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    // The board's space is there from the start, so nothing jumps.
    expect(board()).toBeInTheDocument()
    await screen.findByRole('button', { name: /^row 1, column 1,/ })

    expect(board().querySelectorAll('button')).toHaveLength(81)
    expect(status()).toBe('81 cells left')
    expect(screen.getByLabelText('Cells left: 81')).toBeInTheDocument()
    expect(board().getAttribute('aria-busy')).toBe('false')
    for (const b of board().querySelectorAll('button')) {
      expect(digitIn(b as HTMLElement)).toBe('')
    }
  })

  it('shows each cage’s total once, in its first cell', async () => {
    await startEasy()
    const { cages } = expectedPuzzle()
    expect(board().querySelectorAll('.total')).toHaveLength(cages.length)
    for (const cage of cages) {
      const [r, c] = rowColumn(cage.cells[0])
      expect(cell(r, c).querySelector('.total')?.textContent).toBe(
        String(cage.total),
      )
      for (const other of cage.cells.slice(1)) {
        const [or, oc] = rowColumn(other)
        expect(cell(or, oc).querySelector('.total')).toBeNull()
      }
    }
  })

  it('draws each cage’s outline only where it meets another cage', async () => {
    await startEasy()
    const { cages } = expectedPuzzle()
    const cage = cages.find((c) => c.cells.length >= 2)!
    const [a, b] = cage.cells
    const [ar, ac] = rowColumn(a)
    const edge = cell(ar, ac).querySelector('.edge')!
    // The first cell is always the top-left of its cage, so its top and
    // left sides face another cage; its partner joins it right or below.
    expect(edge).toHaveClass('t')
    expect(edge).toHaveClass('l')
    expect(edge).toHaveClass(b === a + 1 ? 'join-r' : 'join-b')
    expect(edge.getAttribute('aria-hidden')).toBe('true')
  })

  it('announces each cell’s cage size and total', async () => {
    await startEasy()
    const { cages } = expectedPuzzle()
    const cage = cages[0]
    const [r, c] = rowColumn(cage.cells[0])
    const size = cage.cells.length
    expect(cell(r, c).getAttribute('aria-label')).toBe(
      `row ${r}, column ${c}, empty, cage of ${size} ${
        size === 1 ? 'cell' : 'cells'
      } totalling ${cage.total}`,
    )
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
    await user.click(cell(1, 1))
    expect(cell(1, 1)).toHaveClass('selected')
    await user.keyboard('5')

    expect(digitIn(cell(1, 1))).toBe('5')
    expect(cell(1, 1).getAttribute('aria-label')).toMatch(
      /^row 1, column 1, 5(, conflicts)?, cage of /,
    )
    expect(status()).toMatch(/^80 cells left/)
    expect(screen.getByLabelText('Cells left: 80')).toBeInTheDocument()
  })

  it('places a digit with the number pad alone, and replaces it', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    await user.click(screen.getByRole('button', { name: '4' }))
    expect(digitIn(cell(1, 1))).toBe('4')

    await user.click(screen.getByRole('button', { name: '7' }))
    expect(digitIn(cell(1, 1))).toBe('7')
    expect(status()).toMatch(/^80 cells left/)
  })

  it('empties a cell with Erase, Backspace or Delete', async () => {
    const user = await startEasy()
    await user.click(cell(2, 2))

    for (const clear of [
      () => user.click(screen.getByRole('button', { name: 'Erase' })),
      () => user.keyboard('{Backspace}'),
      () => user.keyboard('{Delete}'),
    ]) {
      await user.keyboard('5')
      expect(digitIn(cell(2, 2))).toBe('5')
      await clear()
      expect(digitIn(cell(2, 2))).toBe('')
      expect(cell(2, 2).getAttribute('aria-label')).toMatch(
        /^row 2, column 2, empty,/,
      )
      expect(status()).toBe('81 cells left')
    }
  })

  it('ignores keys that are not the digits 1 to 9', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    await user.keyboard('0a{Enter} ')
    expect(digitIn(cell(1, 1))).toBe('')
    expect(status()).toBe('81 cells left')
  })

  it('moves with the arrow keys and stops at the edges', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    await user.keyboard('{ArrowUp}{ArrowLeft}')
    expect(cell(1, 1)).toHaveClass('selected')

    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}')
    expect(cell(2, 3)).toHaveClass('selected')
    expect(cell(2, 3)).toHaveFocus()
    expect(cell(2, 3).tabIndex).toBe(0)
    expect(cell(1, 1).tabIndex).toBe(-1)
  })

  it('marks both clashing cells in a row, and clears both once fixed', async () => {
    const user = await startEasy()
    await user.click(cell(1, 1))
    await user.keyboard('5')
    await user.click(cell(1, 9))
    await user.keyboard('5')

    for (const [r, c] of [
      [1, 1],
      [1, 9],
    ]) {
      expect(cell(r, c)).toHaveClass('clash')
      expect(cell(r, c).getAttribute('aria-label')).toMatch(/, conflicts,/)
    }
    expect(status()).toMatch(/some numbers clash/)

    await user.keyboard('{Backspace}')
    expect(cell(1, 1)).not.toHaveClass('clash')
    expect(status()).not.toMatch(/clash/)
  })

  it('marks a clash inside a cage even when the cells share nothing else', async () => {
    const pair = cagePairApart()
    // Easy cages are small, so a seed may have no such pair; the rule is
    // covered in game.test.ts either way.
    if (!pair) return
    const user = await startEasy()
    const [ar, ac] = rowColumn(pair[0])
    const [br, bc] = rowColumn(pair[1])
    await user.click(cell(ar, ac))
    await user.keyboard('1')
    await user.click(cell(br, bc))
    await user.keyboard('1')
    expect(cell(ar, ac)).toHaveClass('clash')
    expect(cell(br, bc)).toHaveClass('clash')
  })

  it('marks a cage that goes over its total with a solid outline and underlined total', async () => {
    const user = await startEasy()
    const { cages } = expectedPuzzle()
    // A cage of two or more whose total is under 9 + 1: a 9 in it is over
    // as soon as it lands... any multi-cell cage with total < 10 will do.
    const cage = cages.find((c) => c.cells.length >= 2 && c.total < 10)!
    const [hr, hc] = rowColumn(cage.cells[0])
    const [or, oc] = rowColumn(cage.cells[1])

    await user.click(cell(or, oc))
    await user.keyboard('9')
    expect(status()).toMatch(/a cage does not add up/)
    expect(cell(hr, hc).querySelector('.edge')).toHaveClass('bad')
    expect(cell(or, oc).querySelector('.edge')).toHaveClass('bad')
    expect(cell(hr, hc).querySelector('.total')).toHaveClass('bad')
    expect(cell(hr, hc).getAttribute('aria-label')).toMatch(
      /, cage does not add up$/,
    )

    await user.keyboard('{Backspace}')
    expect(cell(hr, hc).querySelector('.edge')).not.toHaveClass('bad')
    expect(status()).toBe('81 cells left')
  })

  it('tints the selection’s row, column and box, its cage more, and lights matching digits', async () => {
    const user = await startEasy()
    const { cages } = expectedPuzzle()
    const cage = cages.find((c) => c.cells.length === 3) ?? cages[0]
    const [r, c] = rowColumn(cage.cells[0])

    // An empty cell: row, column, box and cage tinted, no digits lit.
    await user.click(cell(r, c))
    expect(board().querySelectorAll('.in-cage')).toHaveLength(
      cage.cells.length - 1,
    )
    expect(board().querySelectorAll('.same')).toHaveLength(0)
    const tinted =
      board().querySelectorAll('.peer').length +
      [...board().querySelectorAll('.in-cage')].length
    // 20 peers, plus any cage cells outside them.
    expect(tinted).toBeGreaterThanOrEqual(20)

    // A digit lights every other copy of it, wherever it is.
    const sel = cage.cells[0]
    const far = Array.from({ length: 81 }, (_, i) => i).find(
      (i) =>
        !cage.cells.includes(i) &&
        Math.floor(i / 9) !== Math.floor(sel / 9) &&
        i % 9 !== sel % 9 &&
        Math.floor(i / 27) !== Math.floor(sel / 27) &&
        Math.floor((i % 9) / 3) !== Math.floor((sel % 9) / 3),
    )!
    const [fr, fc] = rowColumn(far)
    await user.keyboard('3')
    await user.click(cell(fr, fc))
    await user.keyboard('3')
    await user.click(cell(r, c))
    expect(cell(fr, fc)).toHaveClass('same')
    expect(cell(fr, fc)).not.toHaveClass('peer')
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

  it(
    'solves, locks the board, and starts a fresh puzzle on New Puzzle',
    async () => {
      const user = await startEasy()
      const { solution } = expectedPuzzle()
      const labels = () =>
        [...board().querySelectorAll('button')]
          .map((b) => b.getAttribute('aria-label'))
          .join('|')
      const first = labels()

      for (let i = 0; i < 81; i++) {
        const [r, c] = rowColumn(i)
        await user.click(cell(r, c))
        await user.keyboard(String(solution[i]))
      }

      expect(status()).toBe('Solved!')
      const pad = screen.getByRole('group', {
        name: 'Number pad',
        hidden: true,
      })
      expect(pad.inert).toBe(true)
      expect(pad).toHaveClass('hidden')

      const again = screen.getByRole('button', { name: 'New Puzzle' })
      expect((again.closest('.endgame') as HTMLElement).inert).toBe(false)
      expect(again).toHaveFocus()

      // No more input: Backspace on a filled cell changes nothing.
      await user.click(cell(1, 1))
      await user.keyboard('{Backspace}')
      expect(digitIn(cell(1, 1))).toBe(String(solution[0]))
      expect(status()).toBe('Solved!')

      await user.click(again)
      await screen.findByText('81 cells left')
      expect(board().querySelectorAll('.selected')).toHaveLength(0)
      // Focus is not dropped on the page as New Puzzle goes inert.
      expect(board()).toHaveFocus()
      expect(screen.getByRole('group', { name: 'Number pad' }).inert).toBe(
        false,
      )
      // A fresh puzzle, not the same one again.
      expect(labels()).not.toBe(first)

      const lines = await history(user)
      expect(lines).toHaveLength(81 + 3)
      expect(lines.slice(-2)).toEqual(['Solved!', 'New game'])
    },
    SOLVE_TIMEOUT,
  )

  it(
    'leaves for the menu from Back to Menu once solved',
    async () => {
      const user = await startEasy()
      const { solution } = expectedPuzzle()
      for (let i = 0; i < 81; i++) {
        const [r, c] = rowColumn(i)
        await user.click(cell(r, c))
        await user.keyboard(String(solution[i]))
      }
      await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
      expect(location.hash).toBe('#/menu')
    },
    SOLVE_TIMEOUT,
  )
})
