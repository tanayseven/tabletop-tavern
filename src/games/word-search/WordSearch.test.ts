import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import WordSearch from './WordSearch.svelte'
import { generate, type Placement, type Puzzle } from './puzzle'
import { seededRng } from '../shared/random'

/**
 * The rules are covered in game.test.ts and puzzle.test.ts. This covers what
 * only the screen can get wrong: the three setup screens and their Back
 * buttons, taps, drags and keys reaching the rules, the marks and labels on
 * letters and words, and the end buttons. jsdom has no layout, so sizing
 * stays in the e2e spec.
 */

const SEED = 4242

/** The Easy puzzle the component will make from `seededRng(SEED)`. */
function expectedPuzzle(): Puzzle {
  return generate('easy', 'In the kitchen', seededRng(SEED))
}

async function startEasy() {
  const user = userEvent.setup()
  render(WordSearch, { rng: seededRng(SEED) })
  await user.click(screen.getByRole('button', { name: 'Easy' }))
  await user.click(screen.getByRole('button', { name: 'In the kitchen' }))
  return user
}

function grid() {
  return screen.getByRole('group', { name: 'Word Search grid' })
}

function cells(): HTMLButtonElement[] {
  return Array.from(grid().querySelectorAll('button'))
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function ends(p: Placement): [HTMLButtonElement, HTMLButtonElement] {
  return [cells()[p.cells[0]], cells()[p.cells[p.cells.length - 1]]]
}

async function findWord(
  user: ReturnType<typeof userEvent.setup>,
  p: Placement,
) {
  const [first, last] = ends(p)
  await user.click(first)
  await user.click(last)
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('WordSearch setup', () => {
  beforeEach(() => {
    location.hash = '#/game/word-search'
  })

  it('starts at the difficulty choice, with three levels and no Very Easy', () => {
    render(WordSearch)
    for (const name of ['Easy', 'Medium', 'Hard']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.getByText(/8 by 8, 6 words/)).toBeInTheDocument()
    expect(screen.getByText(/10 by 10, 8 words/)).toBeInTheDocument()
    expect(screen.getByText(/11 by 11, 10 words/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    // No mode, toss or mark.
    expect(screen.queryByRole('button', { name: /Player vs/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Heads' })).toBeNull()
  })

  it('leaves for the menu from Back on the difficulty screen', async () => {
    const user = userEvent.setup()
    render(WordSearch)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(location.hash).toBe('#/menu')
  })

  it('offers eleven themes and Surprise me, and Back returns to difficulty', async () => {
    const user = userEvent.setup()
    render(WordSearch)
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    expect(screen.getByText('Choose a theme')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Surprise me' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Birds' })).toBeInTheDocument()
    // Surprise me, eleven themes and Back.
    expect(screen.getAllByRole('button')).toHaveLength(13)

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Choose a difficulty')).toBeInTheDocument()
  })

  it.each([
    ['Easy', 8, 6],
    ['Medium', 10, 8],
    ['Hard', 11, 10],
  ])(
    'makes a %s puzzle %i letters a side with %i words',
    async (name, n, words) => {
      const user = userEvent.setup()
      render(WordSearch, { rng: seededRng(SEED) })
      await user.click(screen.getByRole('button', { name }))
      await user.click(screen.getByRole('button', { name: 'Surprise me' }))
      expect(cells()).toHaveLength(n * n)
      expect(screen.getAllByRole('listitem')).toHaveLength(words)
    },
  )
})

describe('WordSearch play', () => {
  beforeEach(() => {
    location.hash = '#/game/word-search'
  })

  it('shows the puzzle it was given, with nothing found', async () => {
    await startEasy()
    const puzzle = expectedPuzzle()
    expect(cells().map((c) => c.textContent)).toEqual(puzzle.letters)
    expect(screen.getByText('In the kitchen — 0 of 6 found')).toBeVisible()
    expect(
      screen.getAllByRole('listitem').map((li) => li.textContent?.trim()),
    ).toEqual(puzzle.placements.map((p) => `${p.word}, not found yet`))
    expect(status()).toBe(
      "Find 6 words. Tap a word's first letter, then its last.",
    )
  })

  it('names the start letter and marks it', async () => {
    const user = await startEasy()
    const puzzle = expectedPuzzle()
    await user.click(cells()[0])
    expect(status()).toMatch(
      new RegExp(`^Started at row 1, column 1 \\(${puzzle.letters[0]}\\)`),
    )
    expect(cells()[0]).toHaveClass('start')
    expect(cells()[0]).toHaveAttribute('aria-pressed', 'true')
    expect(cells()[0].getAttribute('aria-label')).toMatch(/selection start$/)

    await user.click(cells()[0])
    expect(cells()[0]).not.toHaveClass('start')
    expect(status()).toBe('Selection cancelled.')
  })

  it('crosses off and ticks a found word, and marks its letters', async () => {
    const user = await startEasy()
    const p = expectedPuzzle().placements[0]
    await findWord(user, p)

    expect(status()).toBe(`Found ${p.word}! 1 of 6 words.`)
    expect(screen.getByLabelText('Words found: 1 of 6')).toBeInTheDocument()
    expect(screen.getByText('In the kitchen — 1 of 6 found')).toBeVisible()
    const item = screen.getAllByRole('listitem')[0]
    expect(item).toHaveClass('done')
    expect(item.textContent).toContain('✓')
    expect(item.textContent).toContain(', found')
    for (const k of p.cells) {
      expect(cells()[k]).toHaveClass('found')
      expect(cells()[k].getAttribute('aria-label')).toMatch(/, found$/)
    }
  })

  it('finds a word tapped last letter first', async () => {
    const user = await startEasy()
    const p = expectedPuzzle().placements[1]
    const [first, last] = ends(p)
    await user.click(last)
    await user.click(first)
    expect(status()).toBe(`Found ${p.word}! 1 of 6 words.`)
  })

  it('finds a word by dragging, and a release outside the grid cancels', async () => {
    await startEasy()
    const p = expectedPuzzle().placements[2]
    const [first, last] = ends(p)

    // Released outside: nothing happens, and no selection is started.
    await fireEvent.pointerDown(first)
    await fireEvent.pointerUp(document.body)
    expect(status()).toMatch(/^Find 6 words/)
    expect(first).not.toHaveClass('start')

    await fireEvent.pointerDown(first)
    await fireEvent.pointerUp(last)
    expect(status()).toBe(`Found ${p.word}! 1 of 6 words.`)
  })

  it('announces each status change through one live region', async () => {
    const user = await startEasy()
    const live = document.querySelectorAll('[aria-live]')
    expect(live).toHaveLength(1)
    expect(live[0]).toHaveClass('status')
    await user.click(cells()[0])
    expect(live[0].textContent).toMatch(/^Started at/)
  })

  it('re-announces a message that repeats', async () => {
    const user = await startEasy()
    // The same bent selection twice gives the same text both times; the
    // text node must still be replaced so a screen reader hears it again.
    await user.click(cells()[0])
    await user.click(cells()[2 * 8 + 1])
    const first = document.querySelector('.status span')
    expect(status()).toMatch(/straight lines only/)
    await user.click(cells()[0])
    await user.click(cells()[2 * 8 + 1])
    const second = document.querySelector('.status span')
    expect(status()).toMatch(/straight lines only/)
    expect(second).not.toBe(first)
  })

  it('moves with arrow keys, marks with Enter and Space, and cancels with Escape', async () => {
    const user = await startEasy()
    cells()[0].focus()
    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(document.activeElement).toBe(cells()[9])

    await user.keyboard('{Enter}')
    expect(cells()[9]).toHaveClass('start')
    await user.keyboard('{Escape}')
    expect(cells()[9]).not.toHaveClass('start')
    expect(status()).toBe('Selection cancelled.')

    await user.keyboard(' ')
    expect(cells()[9]).toHaveClass('start')
  })

  it('finds a word from the keyboard alone', async () => {
    const user = await startEasy()
    const p = expectedPuzzle().placements.find((x) => x.direction === 'E')!
    const [a, b] = [p.cells[0], p.cells[p.cells.length - 1]]
    cells()[a].focus()
    await user.keyboard('{Enter}')
    for (let k = a; k < b; k++) await user.keyboard('{ArrowRight}')
    await user.keyboard('{Enter}')
    expect(status()).toBe(`Found ${p.word}! 1 of 6 words.`)
  })

  it('keeps the end buttons mounted but inert while playing', async () => {
    await startEasy()
    const newPuzzle = screen.getByRole('button', {
      name: 'New Puzzle',
      hidden: true,
    })
    const row = newPuzzle.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a property, not an attribute.
    expect(row.inert).toBe(true)
  })

  it('solves with the last word, then ignores taps on the grid', async () => {
    const user = await startEasy()
    for (const p of expectedPuzzle().placements) await findWord(user, p)

    expect(status()).toBe('All 6 words found. Puzzle solved!')
    const row = screen
      .getByRole('button', { name: 'New Puzzle' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)
    expect(cells()[0]).toHaveAttribute('aria-disabled', 'true')

    await user.click(cells()[0])
    expect(cells()[0]).not.toHaveClass('start')
    expect(status()).toBe('All 6 words found. Puzzle solved!')
  })

  it('New Puzzle gives a fresh puzzle at the same difficulty and theme', async () => {
    const user = await startEasy()
    const before = expectedPuzzle()
    for (const p of before.placements) await findWord(user, p)
    await user.click(screen.getByRole('button', { name: 'New Puzzle' }))

    expect(cells()).toHaveLength(64)
    expect(cells().map((c) => c.textContent)).not.toEqual(before.letters)
    expect(screen.getByText('In the kitchen — 0 of 6 found')).toBeVisible()
    expect(status()).toMatch(/^Find 6 words/)

    expect(await history(user)).toEqual([
      'New game',
      ...before.placements.map((p) => `Found ${p.word}`),
      'All 6 words found',
      'New game',
    ])
  })

  it('Back to Menu leaves for the menu', async () => {
    const user = await startEasy()
    for (const p of expectedPuzzle().placements) await findWord(user, p)
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })
})
