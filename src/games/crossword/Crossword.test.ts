import { fireEvent, render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Crossword, { resetSession } from './Crossword.svelte'
import { analyse, type Level, type Puzzle } from './grid'
import { deal } from './library'
import { seededLcg } from '../shared/testing'

/**
 * The rules are covered in game.test.ts and grid.test.ts. This covers what
 * only the screen can get wrong: selection and highlighting, keyboard and
 * on-screen input, labels, the clue bar and lists, and the keys giving way to
 * the end-of-puzzle buttons. jsdom has no layout, so sizing stays in the e2e
 * spec.
 */

const SEED = 4242

/** The puzzle the component will deal first from `seededLcg(SEED)`. */
function expectedPuzzle(level: Level = 'easy'): Puzzle {
  return analyse(deal({}, level, seededLcg(SEED)).spec)
}

async function start(level = 'Easy') {
  const user = userEvent.setup()
  render(Crossword, { rng: seededLcg(SEED) })
  await user.click(screen.getByRole('button', { name: level }))
  return user
}

function grid() {
  return screen.getByRole('group', { name: 'Crossword grid' })
}

function squares(): HTMLButtonElement[] {
  return Array.from(grid().querySelectorAll('button'))
}

/** The square at `row`, `column`, counting from 1 -- found by its label. */
function square(row: number, column: number): HTMLButtonElement {
  return within(grid()).getByRole('button', {
    name: new RegExp(`^Row ${row}, column ${column},`),
  })
}

function rowColumn(puzzle: Puzzle, cell: number): [number, number] {
  return [Math.floor(cell / puzzle.size) + 1, (cell % puzzle.size) + 1]
}

function squareAt(puzzle: Puzzle, cell: number) {
  return square(...rowColumn(puzzle, cell))
}

function letterIn(el: HTMLElement): string {
  return el.querySelector('.letter')?.textContent ?? ''
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function key(letter: string) {
  return screen.getByRole('button', { name: `Letter ${letter}` })
}

/** The Across and Down lists under the keys. */
function lists(): HTMLElement {
  return document.querySelector('.lists') as HTMLElement
}

function clueBar() {
  return document.querySelector('.clue-text')?.textContent ?? ''
}

/** Fills every Across answer from the clue lists and the on-screen keys. */
async function solveWithKeys(
  user: ReturnType<typeof userEvent.setup>,
  puzzle: Puzzle,
  except?: { cell: number; letter: string },
) {
  for (const answer of puzzle.answers) {
    if (answer.direction !== 'across') continue
    await user.click(
      within(lists()).getByRole('button', {
        name: new RegExp(`^${answer.number} Across:`),
      }),
    )
    for (let i = 0; i < answer.word.length; i++) {
      const cell = answer.cells[i]
      const letter =
        except && except.cell === cell ? except.letter : answer.word[i]
      await user.click(key(letter))
    }
  }
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('Crossword', () => {
  beforeEach(() => {
    location.hash = '#/game/crossword'
    resetSession()
  })

  it('starts at the difficulty choice: Easy, Medium and Hard only', () => {
    render(Crossword)
    expect(screen.getByRole('button', { name: 'Easy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Medium' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(Crossword)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it.each([
    ['Easy', 'easy', 5],
    ['Medium', 'medium', 7],
    ['Hard', 'hard', 9],
  ] as const)('%s deals a %s grid of %ix%i', async (label, level, size) => {
    await start(label)
    const puzzle = expectedPuzzle(level)
    expect(puzzle.size).toBe(size)
    expect(grid().children).toHaveLength(size * size)
    const whites = puzzle.solution.filter((l) => l !== null).length
    expect(squares()).toHaveLength(whites)
    expect(status()).toBe(`${whites} squares left to fill.`)
  })

  it('starts on the first square of 1 Across, and is one tab stop', async () => {
    await start()
    const puzzle = expectedPuzzle()
    const first = puzzle.answers[0]
    const el = squareAt(puzzle, first.cells[0])
    expect(el).toHaveClass('selected')
    expect(el).toHaveAttribute('aria-current', 'true')
    expect(squares().filter((b) => b.tabIndex === 0)).toEqual([el])
    expect(clueBar()).toBe(`${first.number} Across: ${first.clue}`)
  })

  it('lights the rest of the current answer and marks its clue', async () => {
    await start()
    const puzzle = expectedPuzzle()
    const first = puzzle.answers[0]
    for (const cell of first.cells.slice(1)) {
      expect(squareAt(puzzle, cell)).toHaveClass('word')
    }
    const clue = screen.getByRole('button', {
      name: `${first.number} Across: ${first.clue}`,
    })
    expect(clue).toHaveAttribute('aria-current', 'true')
  })

  it('numbers squares only where answers start, never black ones', async () => {
    await start()
    const puzzle = expectedPuzzle()
    puzzle.numbers.forEach((n, cell) => {
      if (n === null) return
      expect(squareAt(puzzle, cell).querySelector('.number')?.textContent).toBe(
        String(n),
      )
    })
    // Black squares are not buttons at all, so they can't be selected.
    expect(grid().querySelectorAll('.block button')).toHaveLength(0)
    expect(grid().querySelectorAll('.block')).toHaveLength(
      puzzle.solution.filter((l) => l === null).length,
    )
  })

  it('types with the real keyboard in capitals and moves along', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [a, b] = puzzle.answers[0].cells

    squareAt(puzzle, a).focus()
    await user.keyboard('q')
    expect(letterIn(squareAt(puzzle, a))).toBe('Q')
    expect(squareAt(puzzle, b)).toHaveClass('selected')
    expect(squareAt(puzzle, b)).toHaveFocus()
    expect(squareAt(puzzle, a).getAttribute('aria-label')).toMatch(/, Q$/)
  })

  it('erases back a square with Backspace and in place with Delete', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [a, b] = puzzle.answers[0].cells
    const total = puzzle.solution.filter((l) => l !== null).length

    squareAt(puzzle, a).focus()
    await user.keyboard('xy')
    expect(status()).toBe(`${total - 2} squares left to fill.`)
    expect(
      screen.getByLabelText(`Squares left: ${total - 2}`),
    ).toBeInTheDocument()

    await user.click(squareAt(puzzle, b))
    await user.keyboard('{Delete}')
    expect(letterIn(squareAt(puzzle, b))).toBe('')
    expect(squareAt(puzzle, b)).toHaveClass('selected')

    await user.keyboard('{Backspace}')
    expect(letterIn(squareAt(puzzle, a))).toBe('')
    expect(squareAt(puzzle, a)).toHaveClass('selected')
    expect(status()).toBe(`${total} squares left to fill.`)
  })

  it('erases with the on-screen key', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [a] = puzzle.answers[0].cells
    await user.click(key('M'))
    expect(letterIn(squareAt(puzzle, a))).toBe('M')
    await user.click(screen.getByRole('button', { name: 'Erase' }))
    expect(letterIn(squareAt(puzzle, a))).toBe('')
  })

  it('switches direction on a second click, Space, or the clue bar', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const first = puzzle.answers[0].cells[0]
    const downHere = puzzle.answers[puzzle.down[first]]

    await user.click(squareAt(puzzle, first))
    expect(clueBar()).toBe(`${downHere.number} Down: ${downHere.clue}`)

    await user.keyboard(' ')
    expect(clueBar()).toMatch(/ Across: /)

    await user.click(screen.getByRole('button', { name: /Switch direction$/ }))
    expect(clueBar()).toMatch(/ Down: /)
    expect(squareAt(puzzle, first)).toHaveClass('selected')
  })

  it('moves between clues with the bar, Enter and Shift+Enter', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [first, second] = puzzle.answers
    const last = puzzle.answers[puzzle.answers.length - 1]

    await user.click(screen.getByRole('button', { name: 'Next clue' }))
    expect(clueBar()).toBe(`${second.number} Across: ${second.clue}`)
    await user.click(screen.getByRole('button', { name: 'Previous clue' }))
    await user.click(screen.getByRole('button', { name: 'Previous clue' }))
    expect(clueBar()).toBe(`${last.number} Down: ${last.clue}`)

    squareAt(puzzle, last.cells[0]).focus()
    await user.keyboard('{Enter}')
    expect(clueBar()).toBe(`${first.number} Across: ${first.clue}`)
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(clueBar()).toBe(`${last.number} Down: ${last.clue}`)
  })

  it('moves with the arrows, switching direction first across it', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [a, b] = puzzle.answers[0].cells
    squareAt(puzzle, a).focus()

    await user.keyboard('{ArrowRight}')
    expect(squareAt(puzzle, b)).toHaveClass('selected')
    expect(squareAt(puzzle, b)).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(squareAt(puzzle, b)).toHaveClass('selected')
    expect(clueBar()).toMatch(/ Down: /)
  })

  it('focuses a clicked square, so the arrows work where clicks do not focus', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const [a, b, c] = puzzle.answers[0].cells
    // A bare click event, as Safari and WebKit webviews send: no focus.
    await fireEvent.click(squareAt(puzzle, b))
    expect(squareAt(puzzle, b)).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(squareAt(puzzle, c)).toHaveClass('selected')
    expect(squareAt(puzzle, a)).not.toHaveClass('selected')
  })

  it('selects a clue from the list', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const down = puzzle.answers.find((a) => a.direction === 'down')!
    await user.click(
      screen.getByRole('button', {
        name: `${down.number} Down: ${down.clue}`,
      }),
    )
    expect(squareAt(puzzle, down.cells[0])).toHaveClass('selected')
    expect(clueBar()).toBe(`${down.number} Down: ${down.clue}`)
  })

  it('lets Tab leave the grid', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    squareAt(puzzle, puzzle.answers[0].cells[0]).focus()
    await user.tab()
    expect(grid().contains(document.activeElement)).toBe(false)
  })

  it('ignores keys that are not letters or the listed controls', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    squareAt(puzzle, puzzle.answers[0].cells[0]).focus()
    const before = status()
    await user.keyboard('1.;{Escape}{Home}')
    expect(status()).toBe(before)
    expect(squares().every((s) => letterIn(s) === '')).toBe(true)
  })

  it('strikes through a clue once its answer is filled, right or wrong', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const first = puzzle.answers[0]
    for (let i = 0; i < first.word.length; i++) await user.click(key('Z'))
    const clue = screen.getByRole('button', {
      name: `${first.number} Across: ${first.clue}, filled`,
    })
    expect(clue).toHaveClass('filled')
  })

  it('solves a whole puzzle with the on-screen keys alone', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const endgame = document.querySelector('.endgame') as HTMLElement
    // Hidden and unreachable until the solve, but mounted, so its space is
    // reserved. Svelte sets `inert` as a property, not an attribute.
    expect(endgame).toHaveClass('hidden')
    expect(endgame.inert).toBe(true)

    await solveWithKeys(user, puzzle)

    expect(status()).toBe('Solved! Every answer is right.')
    expect(document.querySelector('.status')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(endgame).not.toHaveClass('hidden')
    expect(endgame.inert).toBe(false)
    expect(screen.getByRole('button', { name: 'New Puzzle' })).toHaveFocus()
    const keyboard = document.querySelector('.keyboard') as HTMLElement
    expect(keyboard).toHaveClass('hidden')
    expect(keyboard.inert).toBe(true)
    // The selection highlight is gone.
    expect(grid().querySelectorAll('.selected, .word')).toHaveLength(0)
  })

  it('says a full grid is wrong without saying where, then solves on the fix', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    const wrongCell = puzzle.answers[0].cells[0]
    const right = puzzle.solution[wrongCell]!
    const wrong = right === 'Q' ? 'Z' : 'Q'

    await solveWithKeys(user, puzzle, { cell: wrongCell, letter: wrong })
    expect(status()).toBe('The grid is full, but at least one letter is wrong.')
    // Nothing marks the wrong square, and the keys stay.
    const el = squareAt(puzzle, wrongCell)
    expect(el.getAttribute('aria-label')).toMatch(new RegExp(`, ${wrong}$`))
    const marks = [...el.classList].filter(
      (c) =>
        !['square', 'selected', 'word'].includes(c) && !c.startsWith('svelte-'),
    )
    expect(marks).toEqual([])
    expect(document.querySelector('.keyboard')).not.toHaveClass('hidden')

    await user.click(squareAt(puzzle, wrongCell))
    await user.click(key(right))
    expect(status()).toBe('Solved! Every answer is right.')
  })

  it('ignores the grid and the keyboard once solved', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    await solveWithKeys(user, puzzle)
    const before = squares().map(letterIn)

    await user.click(squares()[0])
    await user.keyboard('a{Backspace}{Delete}')
    expect(squares().map(letterIn)).toEqual(before)
    expect(status()).toBe('Solved! Every answer is right.')
  })

  it('deals a different puzzle of the same level on New Puzzle', async () => {
    const user = await start()
    const puzzle = expectedPuzzle()
    await solveWithKeys(user, puzzle)
    await user.click(screen.getByRole('button', { name: 'New Puzzle' }))

    const whites = squares()
    expect(whites.every((s) => letterIn(s) === '')).toBe(true)
    expect(status()).toMatch(/squares left to fill\.$/)
    expect(grid().children).toHaveLength(25)
    const firstClue = within(lists()).getAllByRole('button', {
      name: / Across: /,
    })[0]
    const firstNow = firstClue.getAttribute('aria-label')
    expect(firstNow).not.toBe(
      `${puzzle.answers[0].number} Across: ${puzzle.answers[0].clue}`,
    )

    const lines = await history(user)
    expect(lines).toHaveLength(puzzle.answers.length + 3)
    expect(lines[1]).toBe(
      `${puzzle.answers[0].number} Across: ${puzzle.answers[0].word}`,
    )
    expect(lines.slice(-2)).toEqual([
      'Solved! Every answer is right.',
      'New game',
    ])
  })

  it('leaves for the menu from Back to Menu', async () => {
    const user = await start()
    await solveWithKeys(user, expectedPuzzle())
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })

  it('counts an abandoned puzzle as seen when coming back', async () => {
    const user = userEvent.setup()
    const puzzle = expectedPuzzle()
    const first = render(Crossword, { rng: seededLcg(SEED) })
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    first.unmount()

    // A remount, as when the player leaves and comes back: same seed, but
    // the session remembers the first deal.
    render(Crossword, { rng: seededLcg(SEED) })
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    const label = within(lists())
      .getAllByRole('button', { name: / Across: / })[0]
      .getAttribute('aria-label')
    expect(label).not.toBe(
      `${puzzle.answers[0].number} Across: ${puzzle.answers[0].clue}`,
    )
  })
})
