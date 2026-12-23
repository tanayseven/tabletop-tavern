import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NineMensMorris from './NineMensMorris.svelte'
import { BASE_DONE, BLOCKED_AT_PLACING, MILL_ROW, type Step } from './fixtures'

/**
 * Which points react to a click depends on the phase, the selection and any
 * pending removal, and none of that is visible to the rules tests. jsdom has
 * no layout, so everything about sizing stays in the e2e spec.
 */

type User = ReturnType<typeof userEvent.setup>

/** Walks the pre-game screens into a hot-seat game, Player 1 as `side`. */
async function startHotSeat(side: 'Light' | 'Dark' = 'Light') {
  const user = userEvent.setup()
  render(NineMensMorris)

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: side }))
  return user
}

function board() {
  return screen.getByRole('group', { name: "Nine Men's Morris board" })
}

function points(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** A point by name, whatever stands on it. */
function point(name: string): HTMLButtonElement {
  const found = points().find((button) =>
    button.getAttribute('aria-label')?.startsWith(`${name},`),
  )
  if (!found) throw new Error(`No point ${name}`)
  return found
}

function label(name: string): string {
  return point(name).getAttribute('aria-label') ?? ''
}

function status(): string {
  return document.querySelector('.status')?.textContent ?? ''
}

/** The stat tiles, as a screen reader hears them. */
function tiles(): string[] {
  const hud = screen.getByRole('group', { name: 'Game stats' })
  return within(hud)
    .getAllByRole('group')
    .map((tile) => tile.getAttribute('aria-label')!)
}

/** One side's tile, whichever player holds it. */
function counts(side: 'Light' | 'Dark'): string {
  return tiles().find((label) => label.includes(`(${side}): `)) ?? ''
}

async function play(user: User, steps: readonly Step[]) {
  for (const step of steps) {
    if (typeof step === 'string') {
      await user.click(point(step))
    } else {
      await user.click(point(step[0]))
      await user.click(point(step[1]))
    }
  }
}

describe('NineMensMorris', () => {
  beforeEach(() => {
    location.hash = '#/game/nine-mens-morris'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says on the side screen that Light places first', async () => {
    const user = userEvent.setup()
    render(NineMensMorris)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText(/Light always places first/)).toBeInTheDocument()
  })

  it('starts with 24 empty points, nine in hand each, and Light to place', async () => {
    await startHotSeat()
    expect(points()).toHaveLength(24)
    expect(
      points().every((b) => b.getAttribute('aria-label')?.includes('empty')),
    ).toBe(true)
    expect(status()).toMatch(/\(Light\) to place a piece/)
    expect(tiles()[2]).toBe('No removal: 0 of 100, moves')
    expect(counts('Light')).toMatch(/to play$/)
    expect(counts('Dark')).not.toMatch(/to play/)
    expect(counts('Light')).toContain(': 0 on board, 9 in hand')
    expect(counts('Dark')).toContain(': 0 on board, 9 in hand')
  })

  it('has Light place first even when Player 1 chose Dark', async () => {
    await startHotSeat('Dark')
    expect(status()).toMatch(/\(Light\) to place a piece/)
  })

  it('places a piece, updates the counts and passes the turn', async () => {
    const user = await startHotSeat()
    await user.click(point('d7'))

    expect(label('d7')).toBe('d7, Light piece, last move')
    expect(counts('Light')).toContain(': 1 on board, 8 in hand')
    expect(status()).toMatch(/\(Dark\) to place a piece/)
  })

  it('ignores a click on an occupied point while placing', async () => {
    const user = await startHotSeat()
    await user.click(point('d7'))
    await user.click(point('d7'))

    expect(label('d7')).toContain('Light piece')
    expect(counts('Dark')).toContain(', 9 in hand')
    expect(status()).toMatch(/\(Dark\) to place a piece/)
  })

  it('cannot pick up a piece while its side still has pieces in hand', async () => {
    const user = await startHotSeat()
    await play(user, ['d7', 'b6'])
    await user.click(point('d7'))
    expect(label('d7')).not.toContain('selected')
    // The click on d6 places a new piece rather than moving d7.
    await user.click(point('d6'))
    expect(label('d6')).toContain('Light piece')
    expect(label('d7')).toContain('Light piece')
    expect(counts('Light')).toContain(', 7 in hand')
  })

  it('asks for a removal after a mill, and only accepts a marked piece', async () => {
    const user = await startHotSeat()
    await play(user, MILL_ROW)
    expect(status()).toMatch(/\(Light\) to place a piece/)

    await user.click(point('g7'))
    expect(status()).toMatch(/\(Light\) closed a mill: remove a Dark piece/)
    expect(label('b6')).toContain('can be removed')
    expect(label('d6')).toContain('can be removed')
    expect(counts('Light')).toContain(': 3 on board, 6 in hand')

    // Own pieces and empty points do nothing while a removal is pending.
    await user.click(point('a7'))
    await user.click(point('b2'))
    expect(label('b2')).toBe('b2, empty')
    expect(status()).toMatch(/closed a mill/)

    await user.click(point('d6'))
    expect(label('d6')).toBe('d6, empty')
    expect(counts('Dark')).toContain(': 1 on board, 7 in hand')
    expect(status()).toMatch(/\(Dark\) to place a piece/)
  })

  it('selects a movable piece, marks its destinations and moves it', async () => {
    const user = await startHotSeat()
    await play(user, BASE_DONE)
    expect(status()).toMatch(/\(Light\) to move: pick a piece/)

    await user.click(point('d3'))
    expect(label('d3')).toContain('selected')
    expect(label('c3')).toContain('can move here')
    expect(label('d2')).toContain('can move here')
    expect(label('d1')).not.toContain('can move here')

    // A non-neighbour refuses the move and keeps the selection.
    await user.click(point('d1'))
    expect(label('d3')).toContain('selected')

    await user.click(point('d2'))
    expect(label('d2')).toContain('Light piece')
    expect(label('d3')).toBe('d3, empty')
    expect(status()).toMatch(/\(Dark\) to move/)
  })

  it('switches, clears and refuses selections', async () => {
    const user = await startHotSeat()
    await play(user, BASE_DONE)

    // g7's neighbours are both taken.
    await user.click(point('g7'))
    expect(label('g7')).not.toContain('selected')

    await user.click(point('d3'))
    await user.click(point('c4'))
    expect(label('d3')).not.toContain('selected')
    expect(label('c4')).toContain('selected')
    expect(label('c3')).toContain('can move here')
    expect(label('d2')).not.toContain('can move here')

    await user.click(point('c4'))
    expect(label('c4')).not.toContain('selected')

    await user.click(point('d3'))
    await user.keyboard('{Escape}')
    expect(label('d3')).not.toContain('selected')
  })

  it('is playable from the keyboard', async () => {
    const user = await startHotSeat()
    await play(user, BASE_DONE)

    point('d3').focus()
    await user.keyboard('{Enter}')
    expect(label('d3')).toContain('selected')
    point('d2').focus()
    await user.keyboard(' ')
    expect(label('d2')).toContain('Light piece')
  })

  it('ends the game, reveals the endgame row and ignores later clicks', async () => {
    const user = await startHotSeat()
    const row = screen
      .getByRole('button', { name: 'Play Again', hidden: true })
      .closest('.endgame') as HTMLElement
    // Present in the DOM -- that is what reserves its space -- but inert.
    expect(row).toHaveClass('hidden')
    expect(row.inert).toBe(true)

    await play(user, [...BLOCKED_AT_PLACING, 'e3'])
    expect(status()).toMatch(/\(Dark\) wins — Light has no legal move\./)
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    await user.click(point('d3'))
    await user.click(point('f4'))
    expect(label('d3')).toBe('d3, empty')
    expect(label('f4')).not.toContain('selected')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(
      points().every((b) => b.getAttribute('aria-label')?.includes('empty')),
    ).toBe(true)
    expect(status()).toMatch(/\(Light\) to place a piece/)
    expect(row.inert).toBe(true)
  })

  it('returns to the menu from the endgame row', async () => {
    const user = await startHotSeat()
    await play(user, [...BLOCKED_AT_PLACING, 'e3'])
    await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
    expect(location.hash).toBe('#/menu')
  })

  it('ignores clicks while the computer is thinking, then lets it place', async () => {
    // Heads comes up, so the call of Heads wins and the player takes Dark:
    // the computer has Light and places first.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const user = userEvent.setup()
    render(NineMensMorris)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Very Easy' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Dark' }))

    expect(status()).toMatch(/Computer \(Light\) to place a piece/)
    await user.click(point('d1'))
    expect(label('d1')).toBe('d1, empty')

    await waitFor(() => expect(status()).toMatch(/Player \(Dark\) to place/))
    expect(counts('Light')).toContain(': 1 on board, 8 in hand')

    await user.click(point('d1'))
    expect(label('d1')).toContain('Dark piece')
  })
})
