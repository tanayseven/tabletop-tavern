import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Kakuro from './Kakuro.svelte'
import { generate, type Run } from './puzzle'
import { seededLcg } from '../shared/testing'

/**
 * The rules are covered in game.test.ts and puzzle.test.ts. This covers what
 * only the screen can get wrong: selection, keyboard and pad input, the
 * labels and marks on each square and clue, and the pad giving way to the
 * end-of-puzzle buttons. jsdom has no layout, so sizing stays in the e2e spec.
 */

const SEED = 4242

/** The Easy puzzle the component will generate from `seededLcg(SEED)`. */
function expectedPuzzle() {
  return generate('easy', seededLcg(SEED))
}

const PUZZLE = expectedPuzzle()
const SIZE = PUZZLE.board.size
const WHITES = PUZZLE.board.white.flatMap((w, i) => (w ? [i] : []))

async function startEasy() {
  const user = userEvent.setup()
  render(Kakuro, { rng: seededLcg(SEED) })
  await user.click(screen.getByRole('button', { name: 'Easy' }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Kakuro board' })
}

/** Row and column of a square, counting from 1, dark squares included. */
function rowColumn(index: number): [number, number] {
  return [Math.floor(index / SIZE) + 1, (index % SIZE) + 1]
}

/** The white square at `index` -- found by its label, not DOM order. */
function square(index: number): HTMLButtonElement {
  const [r, c] = rowColumn(index)
  return screen.getByRole('button', {
    name: new RegExp(`^Row ${r}, column ${c}:`),
  })
}

function clue(index: number): HTMLElement {
  return board().children[index] as HTMLElement
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** The first run of exactly two squares, which an Easy puzzle always has. */
function pairRun(): Run {
  const run = PUZZLE.board.runs.find((r) => r.cells.length === 2)
  if (!run) throw new Error('No two-square run in the test puzzle')
  return run
}

async function solveAll(user: ReturnType<typeof userEvent.setup>) {
  for (const i of WHITES) {
    await user.click(square(i))
    await user.keyboard(String(PUZZLE.solution[i]))
  }
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('Kakuro', () => {
  beforeEach(() => {
    location.hash = '#/game/kakuro'
  })

  it('starts at the difficulty choice, with no Very Easy', () => {
    render(Kakuro)
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Medium' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    // Straight to the difficulty: no mode, toss or mark screens.
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(Kakuro)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it('goes straight to a puzzle with every square of a 6x6 board', async () => {
    await startEasy()
    expect(board().children).toHaveLength(36)
    expect(board().querySelectorAll('button')).toHaveLength(WHITES.length)
    expect(status()).toBe(`${WHITES.length} squares left`)
  })

  it('makes each Hard square part of a 10x10 board', async () => {
    const user = userEvent.setup()
    render(Kakuro, { rng: seededLcg(SEED) })
    await user.click(screen.getByRole('button', { name: 'Hard' }))
    expect(board().children).toHaveLength(100)
  })

  it('shows each clue total in its half of the clue square', async () => {
    await startEasy()
    for (const run of PUZZLE.board.runs) {
      const el = clue(run.clue)
      expect(el).toHaveClass('clue')
      expect(el.querySelector(`.total.${run.direction}`)?.textContent).toBe(
        String(run.total),
      )
      expect(el.getAttribute('aria-label')).toMatch(
        new RegExp(`${run.direction} ${run.total}`),
      )
    }
  })

  it('cannot select or type into a clue or blank square', async () => {
    const user = await startEasy()
    const el = clue(PUZZLE.board.runs[0].clue)
    expect(el.tagName).toBe('DIV')
    await user.click(el)
    await user.keyboard('5')
    expect(board().querySelectorAll('.selected')).toHaveLength(0)
    expect(status()).toBe(`${WHITES.length} squares left`)
  })

  it('selects nothing at the start, and makes the board one tab stop', async () => {
    await startEasy()
    expect(board().querySelectorAll('.selected')).toHaveLength(0)
    const stops = [...board().querySelectorAll('button')].filter(
      (b) => b.tabIndex === 0,
    )
    expect(stops).toHaveLength(1)
    expect(stops[0]).toBe(square(WHITES[0]))
  })

  it('types a digit into a selected empty square', async () => {
    const user = await startEasy()
    const target = WHITES[0]
    const [r, c] = rowColumn(target)
    await user.click(square(target))
    expect(square(target)).toHaveClass('selected')
    await user.keyboard('5')

    expect(square(target).textContent?.trim()).toBe('5')
    const { across, down } = PUZZLE.board
    const runs = PUZZLE.board.runs
    expect(square(target).getAttribute('aria-label')).toBe(
      `Row ${r}, column ${c}: 5. Across total ${runs[across[target]].total}, ` +
        `down total ${runs[down[target]].total}.`,
    )
    expect(status()).toMatch(new RegExp(`^${WHITES.length - 1} squares left`))
    expect(
      screen.getByLabelText(`Squares left: ${WHITES.length - 1}`),
    ).toBeInTheDocument()
  })

  it('places and replaces a digit with the number pad alone', async () => {
    const user = await startEasy()
    const target = WHITES[0]
    await user.click(square(target))
    await user.click(screen.getByRole('button', { name: '4' }))
    expect(square(target).textContent?.trim()).toBe('4')
    await user.click(screen.getByRole('button', { name: '7' }))
    expect(square(target).textContent?.trim()).toBe('7')
  })

  it('empties a square with Erase, Backspace or Delete', async () => {
    const user = await startEasy()
    const target = WHITES[0]
    await user.click(square(target))

    for (const clear of [
      () => user.click(screen.getByRole('button', { name: 'Erase' })),
      () => user.keyboard('{Backspace}'),
      () => user.keyboard('{Delete}'),
    ]) {
      await user.keyboard('5')
      expect(square(target).textContent?.trim()).toBe('5')
      await clear()
      expect(square(target).textContent?.trim()).toBe('')
      expect(square(target).getAttribute('aria-label')).toMatch(/: empty\./)
    }
  })

  it('ignores keys that are not the digits 1 to 9', async () => {
    const user = await startEasy()
    await user.click(square(WHITES[0]))
    const before = status()
    await user.keyboard('0a{Enter} ')
    expect(square(WHITES[0]).textContent?.trim()).toBe('')
    expect(status()).toBe(before)
  })

  it('marks and announces a repeat, and clears it once fixed', async () => {
    const user = await startEasy()
    const [a, b] = pairRun().cells
    await user.click(square(a))
    await user.keyboard('5')
    await user.click(square(b))
    await user.keyboard('5')

    for (const i of [a, b]) {
      expect(square(i)).toHaveClass('repeat')
      expect(square(i).getAttribute('aria-label')).toMatch(/: 5, repeats\./)
    }
    expect(status()).toMatch(/a digit repeats in a run/)

    await user.keyboard('{Backspace}')
    expect(square(a)).not.toHaveClass('repeat')
    expect(status()).not.toMatch(/repeats/)
  })

  it('marks a total that cannot work, and ticks one that adds up', async () => {
    const user = await startEasy()
    const run = pairRun()
    const [a, b] = run.cells
    // Two different digits whose sum is not the total.
    const [x, y] = run.total === 17 ? [1, 2] : [9, 8]
    await user.click(square(a))
    await user.keyboard(String(x))
    await user.click(square(b))
    await user.keyboard(String(y))

    const el = clue(run.clue)
    const total = el.querySelector(`.total.${run.direction}`)!
    expect(total.textContent).toBe(`${run.total}!`)
    expect(total).toHaveClass('bad')
    expect(el).toHaveClass('wrong')
    expect(el.getAttribute('aria-label')).toMatch(
      new RegExp(`${run.direction} ${run.total}, does not add up`),
    )
    expect(status()).toMatch(/a total does not add up/)

    // The solution's digits make it add up.
    await user.click(square(a))
    await user.keyboard(String(PUZZLE.solution[a]))
    await user.click(square(b))
    await user.keyboard(String(PUZZLE.solution[b]))
    expect(total.textContent).toBe(`${run.total}✓`)
    expect(el.getAttribute('aria-label')).toMatch(
      new RegExp(`${run.direction} ${run.total}, adds up`),
    )
    expect(el).not.toHaveClass('wrong')
  })

  it('tints both runs of the selection and outlines their two clues', async () => {
    const user = await startEasy()
    const target = WHITES[0]
    const { runs, across, down } = PUZZLE.board
    const a = runs[across[target]]
    const d = runs[down[target]]
    await user.click(square(target))

    const tinted = new Set([...a.cells, ...d.cells])
    tinted.delete(target)
    expect(board().querySelectorAll('.run')).toHaveLength(tinted.size)
    for (const i of tinted) expect(square(i)).toHaveClass('run')
    expect(board().querySelectorAll('.clue.active')).toHaveLength(
      a.clue === d.clue ? 1 : 2,
    )
    expect(clue(a.clue)).toHaveClass('active')
    expect(clue(d.clue)).toHaveClass('active')
  })

  it('moves with the arrow keys, jumping dark squares, and stops at the last', async () => {
    const user = await startEasy()
    // The first white square in reading order has only dark squares above
    // it, so Up stays put. Right runs along its row to the last white square,
    // over any dark ones between, and stays there.
    const start = WHITES[0]
    await user.click(square(start))
    await user.keyboard('{ArrowUp}')
    expect(square(start)).toHaveClass('selected')

    const row = Math.floor(start / SIZE)
    const rowWhites = WHITES.filter((i) => Math.floor(i / SIZE) === row)
    const last = rowWhites[rowWhites.length - 1]
    for (let k = 0; k < SIZE; k++) await user.keyboard('{ArrowRight}')
    expect(square(last)).toHaveClass('selected')
    expect(square(last)).toHaveFocus()
    expect(square(last).tabIndex).toBe(0)
    expect(square(start).tabIndex).toBe(-1)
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
    expect(screen.getByRole('group', { name: 'Number pad' }).inert).toBe(false)
  })

  it('counts down to "1 square left"', async () => {
    const user = await startEasy()
    for (const i of WHITES.slice(0, -1)) {
      await user.click(square(i))
      await user.keyboard(String(PUZZLE.solution[i]))
    }
    expect(status()).toBe('1 square left')
  })

  it('solves, locks the board, and starts a fresh puzzle on New Puzzle', async () => {
    const user = await startEasy()
    await solveAll(user)

    expect(status()).toBe('Solved!')
    const pad = screen.getByRole('group', { name: 'Number pad', hidden: true })
    expect(pad.inert).toBe(true)
    expect(pad).toHaveClass('hidden')

    const again = screen.getByRole('button', { name: 'New Puzzle' })
    expect((again.closest('.endgame') as HTMLElement).inert).toBe(false)
    expect(again).toHaveFocus()

    // No more input: Backspace on a filled square changes nothing.
    await user.click(square(WHITES[0]))
    await user.keyboard('{Backspace}')
    expect(square(WHITES[0]).textContent?.trim()).toBe(
      String(PUZZLE.solution[WHITES[0]]),
    )
    expect(status()).toBe('Solved!')

    await user.click(again)
    expect(status()).toMatch(/squares left$/)
    expect(board().children).toHaveLength(36)
    expect(board().querySelectorAll('.selected')).toHaveLength(0)
    expect(
      [...board().querySelectorAll('button')].every(
        (b) => b.textContent?.trim() === '',
      ),
    ).toBe(true)
    // Focus is not dropped on the page as New Puzzle goes inert.
    expect(board()).toHaveFocus()
    expect(screen.getByRole('group', { name: 'Number pad' }).inert).toBe(false)

    const lines = await history(user)
    expect(lines).toHaveLength(WHITES.length + 3)
    expect(lines.slice(-2)).toEqual(['Solved!', 'New game'])
  })

  it('leaves for the menu from Back to Menu once solved', async () => {
    const user = await startEasy()
    await solveAll(user)
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })
})
