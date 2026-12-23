import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Mancala from './Mancala.svelte'
import { CAPTURE, END_IN_STORE } from './fixtures'
import { replay, type Game } from './game'

/**
 * Which pits can be played, what the status line says and when the computer
 * may move are real logic that changes on every sowing, and a bug in any of
 * them is invisible to the rules tests. jsdom has no layout, so everything
 * about sizing stays in the e2e spec.
 */

interface Start {
  mode?: 'pvp' | 'pvc'
  /** Whether the toss winner -- always Player 1 here -- goes first. */
  goFirst?: boolean
  startPosition?: Game
}

/**
 * Walks the pre-game screens. The coin is pinned to heads and the player
 * calls heads, so Player 1 always wins the toss and makes the choice.
 */
async function start({ mode = 'pvp', goFirst = true, startPosition }: Start) {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  const user = userEvent.setup()
  render(Mancala, { props: { startPosition } })

  await user.click(
    screen.getByRole('button', {
      name: mode === 'pvp' ? 'Player vs Player' : 'Player vs Computer',
    }),
  )
  if (mode === 'pvc') {
    await user.click(screen.getByRole('button', { name: 'Very Easy' }))
  }
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(
    screen.getByRole('button', { name: goFirst ? 'Go first' : 'Go second' }),
  )
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Mancala board' })
}

function pits(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

/** A pit by owner ("Player 1's", "Your", ...) and number. */
function pit(owner: string, number: number): HTMLButtonElement {
  return pits().find((b) =>
    b.getAttribute('aria-label')?.startsWith(`${owner} pit ${number},`),
  )!
}

function count(button: HTMLElement): number {
  return Number(button.querySelector('.count')?.textContent)
}

function status(): string {
  return document.querySelector('.status')?.textContent?.trim() ?? ''
}

/** Opens the History section and reads its entries. */
async function entries(
  user: ReturnType<typeof userEvent.setup>,
): Promise<string[]> {
  await user.click(screen.getByRole('button', { name: 'History' }))
  const items = screen.getByRole('log').querySelectorAll('li')
  return [...items].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
}

describe('Mancala', () => {
  beforeEach(() => {
    location.hash = '#/game/mancala'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders twelve pits and two stores, four seeds a pit', async () => {
    await start({})
    expect(pits()).toHaveLength(12)
    expect(pits().every((p) => count(p) === 4)).toBe(true)
    expect(
      screen.getByRole('img', { name: "Player 1's store, 0 seeds" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: "Player 2's store, 0 seeds" }),
    ).toBeInTheDocument()
  })

  it('names the player to move, and marks their tile', async () => {
    await start({})
    expect(status()).toBe("Player 1's turn.")
    expect(
      screen.getByLabelText('Player 1 (bottom): 0 seeds, to play'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2 (top): 0 seeds')).toBeInTheDocument()
  })

  it('sows one seed into each following pit and describes the move', async () => {
    const user = await start({})
    await user.click(pit("Player 1's", 1))

    expect(count(pit("Player 1's", 1))).toBe(0)
    expect([2, 3, 4, 5].map((n) => count(pit("Player 1's", n)))).toEqual([
      5, 5, 5, 5,
    ])
    expect(count(pit("Player 1's", 6))).toBe(4)
    expect(status()).toBe(
      'Player 1 sowed 4 seeds from pit 1; the last landed in their own pit 5. ' +
        "Player 2's turn.",
    )
    expect(pit("Player 1's", 5).getAttribute('aria-label')).toContain(
      'last seed landed here',
    )
  })

  it('names every pit by owner, number, count and whether it can be played', async () => {
    await start({})
    expect(pit("Player 1's", 2)).toHaveAccessibleName(
      "Player 1's pit 2, 4 seeds, can be played",
    )
    expect(pit("Player 2's", 2)).toHaveAccessibleName(
      "Player 2's pit 2, 4 seeds",
    )
  })

  it('announces a free turn when the last seed lands in the store', async () => {
    const user = await start({})
    await user.click(pit("Player 1's", 3))
    expect(status()).toMatch(/so Player 1 goes again\. Player 1's turn\.$/)
    expect(
      screen.getByRole('img', {
        name: "Player 1's store, 1 seed, last seed landed here",
      }),
    ).toBeInTheDocument()
  })

  it("ignores the opponent's pits and empty pits", async () => {
    const user = await start({ startPosition: replay(CAPTURE) })
    const before = status()

    await user.click(pit("Player 1's", 2)) // empty
    await user.click(pit("Player 2's", 1)) // not yours
    expect(status()).toBe(before)
    expect(pit("Player 1's", 2)).toHaveAttribute('aria-disabled', 'true')
  })

  it('describes a capture', async () => {
    const user = await start({ startPosition: replay(CAPTURE) })
    await user.click(pit("Player 1's", 1))
    expect(status()).toMatch(
      /last landed in their own empty pit 2, capturing 6 seeds/,
    )
  })

  it('lets the toss winner choose to go second', async () => {
    const user = await start({ goFirst: false })
    expect(status()).toBe("Player 2's turn.")

    await user.click(pit("Player 1's", 1))
    expect(count(pit("Player 1's", 1))).toBe(4)

    await user.click(pit("Player 2's", 1))
    expect(count(pit("Player 2's", 1))).toBe(0)
  })

  it('ends the game, gives the result and ignores further clicks', async () => {
    const user = await start({ startPosition: replay(END_IN_STORE) })
    await user.click(pit("Player 1's", 6))

    expect(status()).toBe(
      'Player 1 sowed 1 seed from pit 6; the last landed in the store. ' +
        "Player 1's row is empty, so Player 2 adds their last 10 seeds. " +
        'Player 1 wins, 34 to 14.',
    )
    const after = status()
    for (const p of pits()) await user.click(p)
    expect(status()).toBe(after)
    expect(
      pits().every((p) => p.getAttribute('aria-disabled') === 'true'),
    ).toBe(true)

    const row = screen
      .getByRole('button', { name: 'Play Again' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)
  })

  it('Play Again restores four seeds a pit and the same first player', async () => {
    const user = await start({ startPosition: replay(END_IN_STORE) })
    await user.click(pit("Player 1's", 6))
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(pits().every((p) => count(p) === 4)).toBe(true)
    expect(status()).toBe("Player 1's turn.")
    expect(
      screen
        .getByRole('button', { name: 'Play Again', hidden: true })
        .closest('.endgame'),
    ).toHaveClass('hidden')
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await start({})
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    expect(playAgain).toBeInTheDocument()

    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it("ignores clicks on the computer's turn, then lets the computer move", async () => {
    const user = await start({ mode: 'pvc', goFirst: false })
    expect(status()).toBe('The computer is thinking…')
    expect(
      pits().every((p) => p.getAttribute('aria-disabled') === 'true'),
    ).toBe(true)

    await user.click(pit('Your', 1))
    expect(count(pit('Your', 1))).toBe(4)

    // Math.random is pinned, so Very Easy sows its first pit.
    await waitFor(() => expect(status()).toMatch(/^The computer sowed/), {
      timeout: 2000,
    })
    expect(status()).toMatch(/Your turn\.$/)
  })

  it('skips the first-or-second screen when the computer wins the toss', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1) // heads
    const user = userEvent.setup()
    render(Mancala)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: 'Tails' }))
    expect(
      screen.getByText(/The computer wins the toss and will sow first/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.queryByRole('button', { name: 'Go first' })).toBeNull()
    expect(status()).toBe('The computer is thinking…')
  })

  it('steps back from the first-or-second choice to the coin call', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const user = userEvent.setup()
    render(Mancala)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      screen.getByRole('heading', {
        name: 'Player 1, do you want to sow first or second?',
      }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('heading', { name: 'Call the coin' }),
    ).toBeInTheDocument()
  })

  it('can be played from the keyboard', async () => {
    const user = await start({})
    pit("Player 1's", 3).focus()
    await user.keyboard('{Enter}')
    expect(count(pit("Player 1's", 3))).toBe(0)
    expect(document.activeElement).toBe(pit("Player 1's", 3))

    await user.tab()
    await user.keyboard(' ')
    expect(count(pit("Player 1's", 4))).toBe(0)
  })

  it('logs the last sowing, the sweep and the result once, then a new game', async () => {
    const user = await start({ startPosition: replay(END_IN_STORE) })
    await user.click(pit("Player 1's", 6))
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    const log = await entries(user)
    expect(log).toHaveLength(5)
    expect(log[0]).toBe('New game')
    expect(log[1]).toMatch(/^Player 1 \(bottom\): Pit 6, 1 seed$/)
    expect(log[2]).toMatch(/^Bottom row is empty/)
    expect(log[3]).toMatch(/wins, \d+ to \d+$|^A draw/)
    expect(log[4]).toBe('New game')
  })
})
