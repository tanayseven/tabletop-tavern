import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fixedDeal, orderedDeal } from './fixtures'
import FreeCell from './FreeCell.svelte'

/**
 * The rules and the click handling are covered without rendering in
 * `game.test.ts` and `table.test.ts`. What is left for here is the wiring:
 * the options screen, that each place on the table is a control with the
 * right name, that clicks reach the right handler, and what the screen says.
 * jsdom has no layout, so sizing stays in the e2e spec.
 */

const status = () => document.querySelector('.status')!.textContent!.trim()
const moves = () =>
  screen.getByLabelText(/^Moves: \d+$/).getAttribute('aria-label')
const card = (name: string | RegExp) => screen.getByRole('button', { name })

function column(n: number) {
  return screen.getByRole('group', { name: new RegExp(`^Column ${n},`) })
}

function startWith(columns = fixedDeal({})) {
  const user = userEvent.setup()
  render(FreeCell, { start: columns })
  return user
}

describe('FreeCell', () => {
  beforeEach(() => {
    location.hash = '#/game/freecell'
  })

  it('offers three free-cell counts, each named without its blurb', () => {
    render(FreeCell)
    const four = screen.getByRole('button', { name: 'Four free cells' })
    expect(four).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'Two free cells' }),
    ).toHaveAccessibleDescription(/some deals cannot be won/)
    expect(screen.getByRole('switch', { name: 'Auto-move' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
  })

  it('deals a typed number, the same layout every time', async () => {
    const user = userEvent.setup()
    const { unmount } = render(FreeCell)
    await user.type(screen.getByLabelText('Deal number'), '617')
    await user.click(screen.getByRole('button', { name: 'Deal' }))
    expect(screen.getByLabelText('Deal: 617')).toBeInTheDocument()
    const first = column(1).getAttribute('aria-label')
    const labels = within(column(1))
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'))
    unmount()

    render(FreeCell)
    await user.type(screen.getByLabelText('Deal number'), '617')
    await user.click(screen.getByRole('button', { name: 'Deal' }))
    expect(column(1).getAttribute('aria-label')).toBe(first)
    expect(
      within(column(1))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(labels)
  })

  it('refuses a deal number out of range', async () => {
    const user = userEvent.setup()
    render(FreeCell)
    await user.type(screen.getByLabelText('Deal number'), '0')
    await user.click(screen.getByRole('button', { name: 'Deal' }))
    expect(
      screen.getByText('Enter a deal number from 1 to 1,000,000.'),
    ).toBeInTheDocument()
  })

  it('deals a random number from the injected generator', async () => {
    const user = userEvent.setup()
    render(FreeCell, { rng: () => 0 })
    await user.click(screen.getByRole('button', { name: 'Random Deal' }))
    expect(screen.getByLabelText('Deal: 1')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 0')
  })

  it('shows only the chosen number of free cells', async () => {
    const user = userEvent.setup()
    render(FreeCell, { rng: () => 0 })
    await user.click(screen.getByRole('button', { name: 'Two free cells' }))
    await user.click(screen.getByRole('button', { name: 'Random Deal' }))
    expect(screen.getAllByRole('button', { name: /^Free cell/ })).toHaveLength(
      2,
    )
    // Back to four for the tests that follow, since the choice is remembered.
    await user.click(screen.getByRole('button', { name: 'New Deal' }))
    expect(
      screen.getByRole('button', { name: 'Two free cells' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Four free cells' }))
  })

  it('names every card by rank, suit and column', () => {
    startWith(fixedDeal({ 0: ['9C'] }))
    expect(card('9 of clubs, column 1, at the foot')).toBeInTheDocument()
    expect(within(column(1)).getAllByRole('button')).toHaveLength(7)
    expect(within(column(5)).getAllByRole('button')).toHaveLength(6)
    expect(card('hearts foundation, empty')).toBeInTheDocument()
  })

  it('moves a card to a free cell with two clicks and counts it', async () => {
    const user = startWith(fixedDeal({ 0: ['9C'] }))
    await user.click(card(/^9 of clubs/))
    expect(status()).toBe('Selected 9♣.')
    expect(card(/^9 of clubs.*selected$/)).toBeInTheDocument()

    await user.click(card('Free cell 1, empty'))
    expect(card('9 of clubs, free cell 1')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 1')
    expect(status()).toBe('9♣ went to free cell 1.')
  })

  it('announces a refused move on the status line', async () => {
    const user = startWith(fixedDeal({ 0: ['7H'], 1: ['8D'] }))
    await user.click(card(/^7 of hearts/))
    await user.click(card(/^8 of diamonds/))
    expect(status()).toMatch(/colours must alternate/)
    expect(moves()).toBe('Moves: 0')
  })

  it('sends a card up on a second click, and announces what auto-moves', async () => {
    const user = startWith(
      fixedDeal({ 0: ['2D', '9C'], 1: ['10H'], 2: ['AD'] }),
    )
    expect(card('diamonds foundation, up to the Ace')).toBeInTheDocument()
    await user.click(card(/^9 of clubs/))
    await user.click(card(/^10 of hearts/))
    expect(status()).toBe('9♣ moved to column 2. 2♦ went up on its own.')
    expect(card('diamonds foundation, up to the 2')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 1')

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(card('diamonds foundation, up to the Ace')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 0')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('switches auto-move from beside the move counter', async () => {
    const user = startWith()
    const toggle = screen.getByRole('switch', { name: 'Auto-move' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(status()).toBe('Auto-move is off.')
    await user.click(toggle) // remembered, so put it back
  })

  it('restarts the deal with the counter at zero', async () => {
    const user = startWith(fixedDeal({ 0: ['9C'] }))
    await user.click(card(/^9 of clubs/))
    await user.click(card('Free cell 1, empty'))
    await user.click(screen.getByRole('button', { name: 'Restart Deal' }))
    expect(card('9 of clubs, column 1, at the foot')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 0')
  })

  it('finishes itself and shows the end-of-game buttons', async () => {
    const columns = orderedDeal()
    columns[7].push(columns[7].shift()!)
    const user = startWith(columns)

    const row = screen
      .getByRole('button', { name: 'Deal Again', hidden: true })
      .closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)

    await user.click(card(/^Queen of clubs/))
    await user.click(card('Free cell 1, empty'))
    expect(status()).toBe('You won in 1 move!')
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('returns to the options screen on New Deal', async () => {
    const user = startWith()
    await user.click(screen.getByRole('button', { name: 'New Deal' }))
    expect(screen.getByRole('button', { name: 'Random Deal' })).toBeVisible()
  })
})
