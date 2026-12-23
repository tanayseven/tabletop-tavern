import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChineseCheckers from './ChineseCheckers.svelte'
import { at, blockedTarget, oneFromWin, ownGoal, stepSix } from './fixtures'
import type { Game } from './game'

/**
 * Which holes are offered, whose turn it is and who won under the rule
 * against blocking are real logic that changes on every click, and a bug in
 * the wiring is invisible to the rules tests. jsdom has no layout, so
 * everything about sizing stays in the e2e spec.
 */

type Colour = 'Ruby' | 'Jade'

/**
 * Walks the pre-game screens into a hot-seat game where Player 1 wins the toss
 * and plays `colour`. The coin is pinned to heads so the call always wins.
 */
async function startHotSeat(
  options: {
    colour?: Colour
    startPosition?: Game
    call?: 'Heads' | 'Tails'
  } = {},
) {
  const user = userEvent.setup()
  render(ChineseCheckers, { props: { startPosition: options.startPosition } })

  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(
    screen.getByRole('button', { name: options.call ?? 'Heads' }),
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(
    screen.getByRole('button', { name: options.colour ?? 'Ruby' }),
  )
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Chinese Checkers board' })
}

function holes(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

function hole(label: string): HTMLButtonElement {
  return holes()[at(label)]
}

function name(label: string): string {
  return hole(label).getAttribute('aria-label') ?? ''
}

function offered(): string[] {
  return holes()
    .map((b) => b.getAttribute('aria-label') ?? '')
    .filter((n) => n.includes('legal move'))
}

function status() {
  return document.querySelector('.status')!.textContent ?? ''
}

describe('ChineseCheckers', () => {
  beforeEach(() => {
    location.hash = '#/game/chinese-checkers'
    // The coin comes up heads, so calling Heads wins the toss.
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders all 121 holes, ten pegs a side', async () => {
    await startHotSeat()
    expect(holes()).toHaveLength(121)
    expect(
      holes().filter((b) => /Ruby peg/.test(b.ariaLabel ?? '')),
    ).toHaveLength(10)
    expect(
      holes().filter((b) => /Jade peg/.test(b.ariaLabel ?? '')),
    ).toHaveLength(10)
  })

  it('starts Player 1 at the bottom whatever colour they play', async () => {
    await startHotSeat({ colour: 'Jade' })
    expect(name('17-1')).toBe('Row 17, hole 1: Jade peg')
    expect(name('1-1')).toBe('Row 1, hole 1: Ruby peg')
    expect(status()).toMatch(/^Player 1's turn — Jade \(ring pegs\)/)
  })

  it('lets the toss winner’s side move first', async () => {
    // Calling tails loses, so Player 2 picks Jade and moves first from the top.
    const user = await startHotSeat({ call: 'Tails', colour: 'Jade' })
    expect(status()).toMatch(/^Player 2's turn — Jade/)
    expect(name('17-1')).toContain('Ruby peg')

    await user.click(hole('14-1'))
    expect(offered()).toEqual([])
    await user.click(hole('4-1'))
    expect(name('4-1')).toContain('selected')
  })

  it('names every hole by row, position and contents', async () => {
    await startHotSeat()
    expect(name('9-5')).toBe('Row 9, hole 5: empty')
    expect(name('14-1')).toBe('Row 14, hole 1: Ruby peg')
  })

  it('shows a selected peg’s moves and makes one on a click', async () => {
    const user = await startHotSeat({ startPosition: stepSix() })
    await user.click(hole('9-5'))

    expect(name('9-5')).toContain('selected')
    expect(offered()).toHaveLength(6)
    expect(status()).toContain('Peg on row 9, hole 5 selected: 6 moves.')

    await user.click(hole('8-5'))
    expect(name('8-5')).toBe('Row 8, hole 5: Ruby peg, last move')
    expect(name('9-5')).toBe('Row 9, hole 5: empty, last move')
    expect(status()).toMatch(/^Player 2's turn — Jade \(ring pegs\)\.$/)
    expect(
      screen.getByText(
        /Player 1 moved row 9, hole 5 to row 8, hole 5 \(a step\)/,
      ),
    ).toBeInTheDocument()
  })

  it('deselects on a second click and switches to another peg', async () => {
    const user = await startHotSeat()
    await user.click(hole('14-1'))
    expect(name('14-1')).toContain('selected')

    await user.click(hole('14-1'))
    expect(name('14-1')).not.toContain('selected')
    expect(offered()).toEqual([])

    await user.click(hole('14-1'))
    await user.click(hole('14-4'))
    expect(name('14-1')).not.toContain('selected')
    expect(name('14-4')).toContain('selected')
  })

  it('ignores an opponent’s peg and an unoffered hole', async () => {
    const user = await startHotSeat()
    await user.click(hole('14-1'))
    await user.click(hole('4-1')) // the opponent's
    await user.click(hole('9-5')) // empty but not offered
    expect(name('14-1')).toContain('selected')
    expect(name('9-5')).toBe('Row 9, hole 5: empty')
    expect(status()).toMatch(/^Player 1's turn/)
  })

  it('names the winner, stops mentioning turns and shows the end buttons', async () => {
    const user = await startHotSeat({ startPosition: oneFromWin() })
    const row = screen
      .getByRole('button', { name: 'Play Again', hidden: true })
      .closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)

    await user.click(hole('5-8'))
    await user.click(hole('4-4'))

    expect(status()).toBe(
      'Player 1 wins (Ruby) — all ten target holes are filled.',
    )
    expect(status()).not.toMatch(/turn/)
    expect(screen.getByLabelText('Player 1 (Ruby): 1 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2 (Jade): 0 won')).toBeInTheDocument()
    expect(screen.getByLabelText('Played: 1')).toBeInTheDocument()
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    // The board accepts nothing more.
    await user.click(hole('11-4'))
    expect(name('11-4')).not.toContain('selected')
  })

  it('wins on a full target with the other side still in it, in two lines', async () => {
    const user = await startHotSeat({ startPosition: blockedTarget() })
    await user.click(hole('5-8'))
    await user.click(hole('4-4'))
    expect(status()).toBe(
      "Player 1 wins (Ruby) — the target is full, 2 of them the other side's.",
    )
  })

  it('gives the win to the other side when a move fills their target', async () => {
    const user = await startHotSeat({ startPosition: ownGoal() })
    await user.click(hole('13-5'))
    await user.click(hole('14-1'))
    expect(status()).toBe(
      "Player 2 wins (Jade) — Player 1's move filled the last hole of Jade's target.",
    )
  })

  it('starts Play Again from the opening, with the same side first', async () => {
    const user = await startHotSeat({ startPosition: oneFromWin() })
    await user.click(hole('5-8'))
    await user.click(hole('4-4'))
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(name('17-1')).toContain('Ruby peg')
    expect(name('1-1')).toContain('Jade peg')
    expect(status()).toMatch(/^Player 1's turn — Ruby/)
    expect(screen.getByText('No moves yet.')).toBeInTheDocument()
  })

  it('moves focus between neighbouring holes with the arrow keys', async () => {
    const user = await startHotSeat()
    hole('9-5').focus()
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(hole('9-6'))
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(hole('8-7'))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(hole('9-6'))
    // Only the focused hole is a tab stop.
    expect(holes().filter((b) => b.tabIndex === 0)).toEqual([hole('9-6')])
  })

  it('selects with Enter', async () => {
    const user = await startHotSeat()
    hole('14-1').focus()
    await user.keyboard('{Enter}')
    expect(name('14-1')).toContain('selected')
  })

  it('announces the status line', async () => {
    await startHotSeat()
    expect(document.querySelector('.status')).toHaveAttribute(
      'aria-live',
      'polite',
    )
  })
})

describe('ChineseCheckers against the computer', () => {
  beforeEach(() => {
    location.hash = '#/game/chinese-checkers'
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('ignores clicks on the computer’s turn, then lets it move', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(ChineseCheckers)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Hard' }))
    // Tails loses against a heads flip: the computer moves first.
    await user.click(screen.getByRole('button', { name: 'Tails' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(status()).toMatch(/^The computer's turn/)
    await user.click(hole('14-1'))
    expect(name('14-1')).not.toContain('selected')

    await vi.advanceTimersByTimeAsync(1000)
    expect(status()).toMatch(/^Your turn/)
    expect(screen.getByText(/^The computer moved/)).toBeInTheDocument()
  })
})
