import { act, render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MemoryMatch from './MemoryMatch.svelte'
import { deal } from './game'

/**
 * The rules are covered in game.test.ts; this covers what only the component
 * decides: the setup screens, which clicks turn a card, the mismatch pause and
 * the computer's timing. jsdom has no layout, so sizing stays in e2e.
 *
 * `rng = () => 0` makes everything predictable: the coin lands heads, and the
 * deal is whatever `deal(size, () => 0)` gives, which the tests read here.
 */
const rng = () => 0
const LAYOUT = deal(4, rng)

/** Index of the other card with the same symbol as `index`. */
function partner(index: number): number {
  return LAYOUT.findIndex((face, i) => i !== index && face === LAYOUT[index])
}

/** The first card whose symbol differs from card 0's. */
const MISMATCH = LAYOUT.findIndex((face) => face !== LAYOUT[0])

type User = ReturnType<typeof userEvent.setup>

function setupUser(): User {
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

async function start(
  user: User,
  modeName: string,
  opts: { size?: 'Small' | 'Large'; difficulty?: string; coin?: string } = {},
) {
  render(MemoryMatch, { rng })
  await user.click(
    screen.getByRole('button', {
      name: new RegExp(`^${opts.size ?? 'Small'}`),
    }),
  )
  await user.click(screen.getByRole('button', { name: modeName }))
  if (opts.difficulty) {
    await user.click(screen.getByRole('button', { name: opts.difficulty }))
  }
  if (modeName !== 'Solo') {
    await user.click(screen.getByRole('button', { name: opts.coin ?? 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
  }
}

function cards(): HTMLButtonElement[] {
  return Array.from(
    screen
      .getByRole('group', { name: 'Memory Match board' })
      .querySelectorAll('button'),
  )
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

/** The stat tiles, as a screen reader hears them. */
function tiles(): string[] {
  const hud = screen.getByRole('group', { name: 'Game stats' })
  return within(hud)
    .getAllByRole('group')
    .map((tile) => tile.getAttribute('aria-label')!)
}

/** The numbers alone, without whose turn it is. */
function score(): string {
  return tiles()
    .map((label) => label.replace(', to play', ''))
    .join(' · ')
}

function faceUp() {
  return cards().filter((c) =>
    c.getAttribute('aria-label')?.endsWith('face up'),
  )
}

/** Opens the History section and reads its entries. */
async function entries(user: User): Promise<string[]> {
  await user.click(screen.getByRole('button', { name: 'History' }))
  const items = screen.getByRole('log').querySelectorAll('li')
  return [...items].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
}

describe('MemoryMatch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    location.hash = '#/game/memory-match'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('deals 16 face-down cards on Small and 36 on Large', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    expect(cards()).toHaveLength(16)
    expect(faceUp()).toHaveLength(0)
    expect(score()).toBe('Pairs: 0 of 8 · Turns: 0')
    expect(status()).toBe('Your turn: pick a card.')
  })

  it('deals 36 on Large', async () => {
    const user = setupUser()
    await start(user, 'Solo', { size: 'Large' })
    expect(cards()).toHaveLength(36)
    expect(score()).toBe('Pairs: 0 of 18 · Turns: 0')
  })

  it('skips difficulty, toss and mark in Solo', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    expect(screen.queryByRole('button', { name: 'Heads' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('goes straight from the toss to play, with no mark to pick', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    expect(status()).toBe("Player 1's turn: pick a card.")
    expect(tiles()).toEqual(['Player 1: 0 pairs, to play', 'Player 2: 0 pairs'])
    expect(score()).toBe('Player 1: 0 pairs · Player 2: 0 pairs')
  })

  it('steps back through the setup screens', async () => {
    const user = setupUser()
    render(MemoryMatch, { rng })
    await user.click(screen.getByRole('button', { name: /^Large/ }))
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('heading', { name: 'How do you want to play?' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('heading', { name: 'Choose a board' }),
    ).toBeInTheDocument()
  })

  it('turns a face-down card up and ignores a second click on it', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    await user.click(cards()[0])
    expect(faceUp()).toEqual([cards()[0]])
    expect(cards()[0].textContent).not.toContain('✦')
    expect(status()).toBe('Your turn: pick a second card.')

    await user.click(cards()[0])
    expect(faceUp()).toHaveLength(1)
    expect(score()).toBe('Pairs: 0 of 8 · Turns: 0')
  })

  it('claims a match, marks the claimer, and keeps the turn', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(cards()[partner(0)])

    expect(cards()[0].getAttribute('aria-label')).toMatch(
      /claimed by Player 1$/,
    )
    expect(cards()[0].querySelector('.badge')?.textContent).toBe('P1')
    expect(score()).toBe('Player 1: 1 pair · Player 2: 0 pairs')
    expect(status()).toMatch(/^Player 1 found a pair of .+ and goes again\.$/)

    // A claimed card does nothing when clicked.
    await user.click(cards()[0])
    expect(score()).toBe('Player 1: 1 pair · Player 2: 0 pairs')
  })

  it('turns a mismatch back after the pause and passes the turn', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(cards()[MISMATCH])
    expect(faceUp()).toHaveLength(2)
    expect(status()).toMatch(/don't match\. Next: Player 2\.$/)

    await act(() => vi.advanceTimersByTime(1500))
    expect(faceUp()).toHaveLength(0)
    expect(status()).toBe("Player 2's turn: pick a card.")
  })

  it('ends the pause early on a click, without turning that card', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(cards()[MISMATCH])
    const other = cards().findIndex((_, i) => i !== 0 && i !== MISMATCH)

    await user.click(cards()[other])
    expect(faceUp()).toHaveLength(0)
    expect(status()).toBe("Player 2's turn: pick a card.")
  })

  it('ends the pause early on a click between the cards, too', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(cards()[MISMATCH])
    expect(faceUp()).toHaveLength(2)

    await user.click(screen.getByRole('group', { name: 'Memory Match board' }))
    expect(faceUp()).toHaveLength(0)
    expect(status()).toBe("Player 2's turn: pick a card.")
  })

  it('a click between the cards does nothing outside a pause', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(screen.getByRole('group', { name: 'Memory Match board' }))
    expect(faceUp()).toHaveLength(1)
    // And a card click that makes a mismatch is not cut short by bubbling.
    await user.click(cards()[MISMATCH])
    expect(faceUp()).toHaveLength(2)
  })

  it('counts a Solo turn for every two cards', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    await user.click(cards()[0])
    await user.click(cards()[MISMATCH])
    expect(score()).toBe('Pairs: 0 of 8 · Turns: 1')
    await user.click(cards()[0]) // ends the pause
    await user.click(cards()[0])
    await user.click(cards()[partner(0)])
    expect(score()).toBe('Pairs: 1 of 8 · Turns: 2')
    expect(cards()[0].querySelector('.badge')?.textContent).toBe('Found')
  })

  it('turns cards from the keyboard', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    cards()[0].focus()
    await user.keyboard('{Enter}')
    await user.tab()
    expect(document.activeElement).toBe(cards()[1])
    await user.keyboard(' ')
    expect(score()).toBe('Pairs: 0 of 8 · Turns: 1')
  })

  it('finishes a Solo game and offers Play Again', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    const row = screen
      .getByRole('button', { name: 'Play Again', hidden: true })
      .closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    expect(row.inert).toBe(true)

    const done = new Set<number>()
    for (let i = 0; i < 16; i++) {
      if (done.has(i)) continue
      await user.click(cards()[i])
      await user.click(cards()[partner(i)])
      done.add(i).add(partner(i))
    }
    expect(status()).toBe('All 8 pairs found in 8 turns.')
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    // Over: clicking cards changes nothing.
    await user.click(cards()[3])
    expect(status()).toBe('All 8 pairs found in 8 turns.')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(faceUp()).toHaveLength(0)
    expect(score()).toBe('Pairs: 0 of 8 · Turns: 0')
    expect(row).toHaveClass('hidden')
  })

  it('lets the computer play, keep its turn after a match, and ignores clicks meanwhile', async () => {
    const user = setupUser()
    // Tails against a heads coin: the computer wins the toss and starts.
    await start(user, 'Player vs Computer', {
      difficulty: 'Hard',
      coin: 'Tails',
    })
    expect(status()).toBe("The computer's turn: pick a card.")

    // Clicks during its turn turn nothing.
    await user.click(cards()[5])
    expect(faceUp()).toHaveLength(0)

    // With rng 0 it explores the first unknown card, then the next one.
    await act(() => vi.advanceTimersByTime(600))
    expect(faceUp()).toHaveLength(1)
    expect(status()).toBe("The computer's turn: pick a second card.")
    await act(() => vi.advanceTimersByTime(600))

    // The deal opens 0, 1, 1, 2, 2, ...: card 0 and card 1 don't match.
    expect(status()).toMatch(/don't match\. Next: You\.$/)
    await act(() => vi.advanceTimersByTime(1500))
    expect(status()).toBe('Your turn: pick a card.')
    await user.click(cards()[5])
    expect(faceUp()).toHaveLength(1)
  })

  it("keeps the computer's turn after it finds a pair", async () => {
    const user = setupUser()
    await start(user, 'Player vs Computer', { difficulty: 'Hard' })
    // You miss with cards 0 and 1, showing the computer card 1's symbol.
    await user.click(cards()[0])
    await user.click(cards()[1])
    await act(() => vi.advanceTimersByTime(1500))
    expect(status()).toBe("The computer's turn: pick a card.")

    // It explores card 2, the partner of card 1, and claims them.
    await act(() => vi.advanceTimersByTime(600))
    await act(() => vi.advanceTimersByTime(600))
    expect(score()).toBe('You: 0 pairs · Computer: 1 pair')
    expect(status()).toMatch(
      /^The computer found a pair of .+ and goes again\.$/,
    )
    expect(cards()[2].querySelector('.badge')?.textContent).toBe('CPU')

    // Still its turn: your click turns nothing.
    await user.click(cards()[9])
    expect(faceUp()).toHaveLength(0)
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    expect(playAgain).toBeInTheDocument()
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    expect(row.inert).toBe(true)
  })

  it('gives every card its position and state, never a hidden symbol', async () => {
    const user = setupUser()
    await start(user, 'Solo')
    expect(cards()[5].getAttribute('aria-label')).toBe(
      'Row 2, card 2, face down',
    )
  })

  it('logs a pair once both cards are up, without saying where they lie', async () => {
    const user = setupUser()
    await start(user, 'Player vs Player')
    await user.click(cards()[0])
    await user.click(cards()[MISMATCH])
    await act(() => vi.advanceTimersByTime(1500))
    await user.click(cards()[0])
    const log = await entries(user)
    expect(log).toHaveLength(2)
    expect(log[0]).toBe('New game')
    expect(log[1]).toMatch(/^Player [12]: \w+ and \w+: no match$/)
  })
})
