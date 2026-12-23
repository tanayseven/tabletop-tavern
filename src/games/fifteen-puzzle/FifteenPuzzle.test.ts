import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import FifteenPuzzle from './FifteenPuzzle.svelte'
import { canSlide, columnOf, deal, randomWalk, rowOf, SIZE } from './game'
import { seededLcg } from '../shared/testing'

/**
 * The rules have their own tests; this covers what only the screen can get
 * wrong -- the difficulty screen, taps, arrow keys, focus, labels, the status
 * line and the end-of-puzzle row. jsdom has no layout, so sizing stays in the
 * e2e spec.
 */

const SEED = 4242

async function startGame(level: 'Easy' | 'Medium' | 'Hard' = 'Easy') {
  const user = userEvent.setup()
  render(FifteenPuzzle, { props: { rng: seededLcg(SEED) } })
  await user.click(screen.getByRole('button', { name: level }))
  return user
}

function board() {
  return screen.getByRole('group', { name: /Fifteen Puzzle board/ })
}

function cells(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

function tiles(): (number | null)[] {
  return cells().map((cell) =>
    cell.textContent?.trim() ? Number(cell.textContent) : null,
  )
}

function space(): number {
  return tiles().indexOf(null)
}

function status(): string {
  return document.querySelector('.status')?.textContent ?? ''
}

/** A cell in neither the space's row nor its column. */
function offLine(): number {
  const s = space()
  return cells().findIndex(
    (_, i) => rowOf(i) !== rowOf(s) && columnOf(i) !== columnOf(s),
  )
}

/** A cell `distance` steps from the space along its row, either way. */
function alongRow(distance: number): number | null {
  const s = space()
  for (const sign of [1, -1]) {
    const column = columnOf(s) + sign * distance
    if (column >= 0 && column < SIZE) return s + sign * distance
  }
  return null
}

/** A cell `distance` steps from the space along its column, either way. */
function alongColumn(distance: number): number | null {
  const s = space()
  for (const sign of [1, -1]) {
    const row = rowOf(s) + sign * distance
    if (row >= 0 && row < SIZE) return s + sign * distance * SIZE
  }
  return null
}

/** The Easy deal the component makes from SEED, and how to undo it. */
function easySolution(): number[] {
  const { tiles: walked, path } = randomWalk(20, seededLcg(SEED))
  // The deal must be that walk, unredone, or the solution below is wrong.
  expect(deal('easy', seededLcg(SEED))).toEqual(walked)
  // Tap where the space stood before each slide, last slide first.
  return [SIZE * SIZE - 1, ...path.slice(0, -1)].reverse()
}

function moves(): number {
  return Number(status().split('Moves: ')[1])
}

/**
 * Walks the space into the top-left corner with the arrow keys: Right pulls
 * the tile on its left, Down the tile above. Extra presses against the edge
 * do nothing.
 */
async function spaceToTopLeft() {
  for (let i = 0; i < SIZE - 1; i++) {
    await fireEvent.keyDown(board(), { key: 'ArrowRight' })
    await fireEvent.keyDown(board(), { key: 'ArrowDown' })
  }
  expect(space()).toBe(0)
}

function endgame(): HTMLElement {
  return screen
    .getByRole('button', { name: 'New Puzzle', hidden: true })
    .closest('.endgame') as HTMLElement
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('FifteenPuzzle', () => {
  beforeEach(() => {
    location.hash = '#/game/fifteen-puzzle'
  })

  describe('difficulty screen', () => {
    it('offers Easy, Medium and Hard, and no Very Easy', () => {
      render(FifteenPuzzle)
      for (const name of ['Easy', 'Medium', 'Hard']) {
        expect(screen.getByRole('button', { name })).toBeInTheDocument()
      }
      expect(screen.queryByRole('button', { name: /Very Easy/ })).toBeNull()
    })

    it('goes Back to the menu', async () => {
      const user = userEvent.setup()
      render(FifteenPuzzle)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(location.hash).toBe('#/menu')
    })
  })

  describe('a fresh puzzle', () => {
    it('takes focus on the board, so the arrow keys work at once', async () => {
      await startGame()
      expect(document.activeElement).toBe(board())
    })

    it('shows its difficulty and Moves: 0', async () => {
      await startGame('Medium')
      expect(status()).toBe('Medium · Moves: 0')
    })

    it('has fifteen tiles and one space', async () => {
      await startGame()
      expect(cells()).toHaveLength(16)
      expect(
        tiles()
          .filter((tile) => tile !== null)
          .sort((a, b) => (a ?? 0) - (b ?? 0)),
      ).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
    })

    it('labels tiles by number, place and whether they can slide', async () => {
      await startGame()
      const s = space()
      expect(cells()[s].getAttribute('aria-label')).toBe(
        `Empty space, row ${rowOf(s) + 1}, column ${columnOf(s) + 1}`,
      )
      const current = tiles()
      cells().forEach((cell, i) => {
        if (i === s) return
        const where = `row ${rowOf(i) + 1}, column ${columnOf(i) + 1}`
        const slidable = canSlide(current, i) ? ', can slide' : ''
        expect(cell.getAttribute('aria-label')).toBe(
          `Tile ${current[i]}, ${where}${slidable}`,
        )
      })
    })
  })

  describe('sliding', () => {
    it('slides a tile beside the space and adds one move', async () => {
      const user = await startGame()
      const before = space()
      const target = alongRow(1) ?? (alongColumn(1) as number)
      const tile = tiles()[target]
      await user.click(cells()[target])
      expect(tiles()[before]).toBe(tile)
      expect(space()).toBe(target)
      expect(status()).toBe('Easy · Moves: 1')
      expect(screen.getByLabelText('Moves: 1')).toBeInTheDocument()
    })

    it('slides two tiles along the row and adds two moves', async () => {
      const user = await startGame()
      await user.click(cells()[alongRow(2) as number])
      expect(status()).toBe('Easy · Moves: 2')
    })

    it('slides two tiles along the column and adds two moves', async () => {
      const user = await startGame()
      await user.click(cells()[alongColumn(2) as number])
      expect(status()).toBe('Easy · Moves: 2')
    })

    it('slides three tiles at once and adds three moves', async () => {
      const user = await startGame()
      await spaceToTopLeft()
      const before = moves()
      await user.click(cells()[3])
      expect(space()).toBe(3)
      expect(moves() - before).toBe(3)
    })

    it('ignores a tile in neither row nor column, and the space', async () => {
      const user = await startGame()
      const before = tiles()
      await user.click(cells()[offLine()])
      await user.click(cells()[space()])
      expect(tiles()).toEqual(before)
      expect(status()).toBe('Easy · Moves: 0')
    })

    it('counts a slide and its undo as two moves', async () => {
      const user = await startGame()
      const before = tiles()
      const s = space()
      await user.click(cells()[alongRow(1) as number])
      await user.click(cells()[s])
      expect(tiles()).toEqual(before)
      expect(status()).toBe('Easy · Moves: 2')
    })
  })

  describe('keyboard', () => {
    it('an arrow slides the tile on the far side of the space', async () => {
      await startGame()
      const s = space()
      const keys = [
        ['ArrowLeft', s + 1, columnOf(s) < SIZE - 1],
        ['ArrowRight', s - 1, columnOf(s) > 0],
        ['ArrowUp', s + SIZE, rowOf(s) < SIZE - 1],
        ['ArrowDown', s - SIZE, rowOf(s) > 0],
      ] as const
      const [key, from] = keys.find(([, , possible]) => possible)!
      const tile = tiles()[from]
      await fireEvent.keyDown(board(), { key })
      expect(tiles()[s]).toBe(tile)
      expect(status()).toBe('Easy · Moves: 1')
    })

    it('an arrow with no tile on that side does nothing', async () => {
      await startGame()
      await spaceToTopLeft()
      const before = tiles()
      const count = status()
      // Nothing left of the space to move right, nothing above to move down.
      await fireEvent.keyDown(board(), { key: 'ArrowRight' })
      await fireEvent.keyDown(board(), { key: 'ArrowDown' })
      expect(tiles()).toEqual(before)
      expect(status()).toBe(count)
    })

    it('Tab reaches every tile but not the space', async () => {
      const user = await startGame()
      const reached = new Set<Element | null>()
      for (let i = 0; i < 15; i++) {
        await user.tab()
        reached.add(document.activeElement)
      }
      const s = space()
      const tileCells = cells().filter((_, i) => i !== s)
      expect(tileCells.every((cell) => reached.has(cell))).toBe(true)
      expect(reached.has(cells()[s])).toBe(false)
    })

    it('Enter on a focused tile taps it, and focus follows it', async () => {
      const user = await startGame()
      const target = alongRow(1) ?? (alongColumn(1) as number)
      const tile = tiles()[target]
      cells()[target].focus()
      await user.keyboard('{Enter}')
      expect(status()).toBe('Easy · Moves: 1')
      const landed = tiles().indexOf(tile)
      expect(document.activeElement).toBe(cells()[landed])
    })
  })

  describe('solving', () => {
    it('keeps the end-of-puzzle row mounted but inert while playing', async () => {
      await startGame()
      expect(endgame()).toHaveClass('hidden')
      // Svelte sets `inert` as a DOM property rather than an attribute.
      expect(endgame().inert).toBe(true)
    })

    it('solves on the last slide and stops accepting moves', async () => {
      const solution = easySolution()
      const user = await startGame()
      for (const index of solution) await user.click(cells()[index])

      expect(tiles()).toEqual([
        ...Array.from({ length: 15 }, (_, i) => i + 1),
        null,
      ])
      expect(status()).toBe(`Solved in ${solution.length} moves!`)
      expect(board()).toHaveClass('solved')
      expect(endgame()).not.toHaveClass('hidden')
      expect(endgame().inert).toBe(false)
      // The tapped tile stops doing anything; focus moves to the end row.
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'New Puzzle' }),
      )

      // Taps and arrows do nothing now, and the count stays fixed.
      await user.click(cells()[14])
      await fireEvent.keyDown(board(), { key: 'ArrowRight' })
      expect(status()).toBe(`Solved in ${solution.length} moves!`)
      expect(cells()[14].getAttribute('aria-label')).toBe(
        'Tile 15, row 4, column 3',
      )
    })

    it('New Puzzle deals afresh at the same difficulty', async () => {
      const user = await startGame()
      for (const index of easySolution()) await user.click(cells()[index])
      await user.click(screen.getByRole('button', { name: 'New Puzzle' }))

      expect(status()).toBe('Easy · Moves: 0')
      expect(endgame()).toHaveClass('hidden')
      expect(board()).not.toHaveClass('solved')
      // New Puzzle went inert under the focus; the board takes it.
      expect(document.activeElement).toBe(board())

      const lines = await history(user)
      expect(lines).toHaveLength(easySolution().length + 3)
      expect(lines.slice(-2)).toEqual([
        `Solved in ${easySolution().length} moves!`,
        'New game',
      ])
    })

    it('Back to Menu returns to the menu', async () => {
      const user = await startGame()
      for (const index of easySolution()) await user.click(cells()[index])
      await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
      expect(location.hash).toBe('#/menu')
    })
  })
})
