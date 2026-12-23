import { fireEvent, render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SeaBattle from './SeaBattle.svelte'
import { cellName, randomFleet } from './fleet'

/**
 * The rules and the computer have their own tests; this covers what only the
 * screen can get wrong -- the placement controls, whose turn a click counts
 * on, the hot-seat covers and the status line. jsdom has no layout, so sizing
 * stays in the e2e spec.
 *
 * Every test passes `() => 0` as the random source: the coin lands heads, and
 * every random fleet -- yours from "Random fleet", and the computer's -- is
 * the same top-left packing, worked out here the same way.
 */
const first = () => 0
const PACKED = randomFleet(first)
const PACKED_CELLS = new Set(PACKED.flatMap((ship) => ship.cells))
/** A cell of open sea in the packed fleet. */
const OPEN = 'J10'

type User = ReturnType<typeof userEvent.setup>

function status(): string {
  return document.querySelector('.status')?.textContent?.trim() ?? ''
}

function board(name: string | RegExp) {
  return screen.getByRole('group', { name })
}

/** A cell of the main board, by its spoken name's prefix. */
function cell(prefix: string, name: string): HTMLElement {
  return screen.getByRole('button', {
    name: new RegExp(`^${prefix}, ${name},`),
  })
}

function enemy(name: string) {
  return cell('Enemy sea', name)
}

function endgame(): HTMLElement {
  return screen
    .getByRole('button', { name: 'Play Again', hidden: true })
    .closest('.endgame') as HTMLElement
}

async function startPvc(
  difficulty = 'Easy',
  order: 'Fire first' | 'Fire second' = 'Fire first',
  options: Parameters<typeof userEvent.setup>[0] = {},
): Promise<User> {
  const user = userEvent.setup(options)
  render(SeaBattle, { props: { rng: first } })
  await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
  await user.click(screen.getByRole('button', { name: difficulty }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: order }))
  return user
}

async function startPvp(): Promise<User> {
  const user = userEvent.setup()
  render(SeaBattle, { props: { rng: first } })
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Fire first' }))
  return user
}

async function randomAndReady(user: User) {
  await user.click(screen.getByRole('button', { name: 'Random fleet' }))
  await user.click(screen.getByRole('button', { name: 'Ready' }))
}

/** Both fleets placed in hot-seat play, with Player 1 to fire first. */
async function startPvpBattle(): Promise<User> {
  const user = await startPvp()
  await randomAndReady(user)
  await user.click(
    screen.getByRole('button', { name: "I'm Player 2 — place my fleet" }),
  )
  await randomAndReady(user)
  await user.click(
    screen.getByRole('button', { name: "I'm Player 1 — show my boards" }),
  )
  return user
}

/** Opens the History section and reads its entries. */
async function entries(user: User): Promise<string[]> {
  await user.click(screen.getByRole('button', { name: 'History' }))
  const items = screen.getByRole('log').querySelectorAll('li')
  return [...items].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
}

describe('SeaBattle', () => {
  beforeEach(() => {
    location.hash = '#/game/sea-battle'
    // Tall enough for both grids; jsdom's default 768 would fold the
    // own-fleet grid away.
    window.innerHeight = 900
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('setup', () => {
    it('asks the toss winner to fire first or second, not to pick a mark', async () => {
      const user = userEvent.setup()
      render(SeaBattle, { props: { rng: first } })
      await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      expect(screen.getByText(/won the toss/)).toHaveTextContent(
        'Player 1 won the toss.',
      )
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      expect(
        screen.getByRole('heading', {
          name: 'Player 1, fire first or second?',
        }),
      ).toBeInTheDocument()
    })

    it('skips the order screen when the computer wins the toss', async () => {
      const user = userEvent.setup()
      render(SeaBattle, { props: { rng: first } })
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: 'Medium' }))
      await user.click(screen.getByRole('button', { name: 'Tails' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      expect(status()).toMatch(/^Place the Galleon \(4\), across\.$/)
    })

    it('goes back from placement to the order choice', async () => {
      const user = await startPvc()
      await user.click(cell('Your fleet', 'A1'))
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(
        screen.getByRole('button', { name: 'Fire first' }),
      ).toBeInTheDocument()

      // The ships placed so far are thrown away.
      await user.click(screen.getByRole('button', { name: 'Fire first' }))
      expect(cell('Your fleet', 'A1')).toHaveAccessibleName(
        'Your fleet, A1, open sea',
      )
    })
  })

  describe('fleet placement', () => {
    it('keeps Ready unavailable until all ten ships are placed', async () => {
      const user = await startPvc()
      const ready = screen.getByRole('button', { name: 'Ready' })
      expect(ready).toBeDisabled()

      await user.click(screen.getByRole('button', { name: 'Random fleet' }))
      expect(ready).toBeEnabled()
      expect(status()).toBe('Your fleet is placed — press Ready.')

      // Lift one ship off again and Ready goes back to unavailable.
      await user.click(cell('Your fleet', cellName(PACKED[9].cells[0])))
      expect(ready).toBeDisabled()
    })

    it('places a random fleet that is complete', async () => {
      const user = await startPvc()
      await user.click(screen.getByRole('button', { name: 'Random fleet' }))
      const ships = within(board('Your fleet')).getAllByRole('button', {
        name: /, (Galleon|Frigate|Brig|Sloop)$/,
      })
      expect(ships).toHaveLength(20)
    })

    it('refuses a ship that would run off the edge', async () => {
      const user = await startPvc()
      await user.click(cell('Your fleet', 'A8'))
      expect(status()).toMatch(
        /^Can't place the Galleon at A8: it would run off the edge of the grid\./,
      )
      expect(cell('Your fleet', 'A8')).toHaveAccessibleName(
        'Your fleet, A8, open sea',
      )
    })

    it('refuses a ship that would overlap another', async () => {
      const user = await startPvc()
      await user.click(cell('Your fleet', 'A2')) // Galleon A2-A5
      await user.click(cell('Your fleet', 'A1')) // Frigate A1-A3
      expect(status()).toMatch(
        /^Can't place the Frigate at A1: it would overlap another ship\./,
      )
    })

    it('refuses a ship that would touch another, even at a corner', async () => {
      const user = await startPvc()
      await user.click(cell('Your fleet', 'A1')) // Galleon A1-A4
      await user.click(screen.getByRole('button', { name: /^Sloop,/ }))
      await user.click(cell('Your fleet', 'B5'))
      expect(status()).toMatch(
        /^Can't place the Sloop at B5: it would touch another ship, even at a corner\./,
      )
    })

    it('picks a placed ship back up when it is clicked', async () => {
      const user = await startPvc()
      await user.click(cell('Your fleet', 'A1'))
      expect(cell('Your fleet', 'A3')).toHaveAccessibleName(
        'Your fleet, A3, Galleon',
      )
      await user.click(cell('Your fleet', 'A3'))
      expect(status()).toMatch(/^Picked up the Galleon\. Place the Galleon/)
      expect(cell('Your fleet', 'A1')).toHaveAccessibleName(
        'Your fleet, A1, open sea',
      )
    })

    it('labels each ship button with its kind and count, and speaks its size', async () => {
      await startPvc()
      const brig = screen.getByRole('button', {
        name: 'Brig, 2 cells, 3 to place',
      })
      // The size is in the spoken name and the status line; leaving it off
      // the face keeps the four buttons on one row at 400px.
      expect(brig.textContent?.trim()).toBe('Brig ×3')
    })

    it('rotates the next ship between across and down', async () => {
      const user = await startPvc()
      await user.click(screen.getByRole('button', { name: 'Rotate: across' }))
      expect(status()).toBe('Place the Galleon (4), down.')
      await user.click(cell('Your fleet', 'A1'))
      expect(cell('Your fleet', 'D1')).toHaveAccessibleName(
        'Your fleet, D1, Galleon',
      )
      expect(cell('Your fleet', 'A2')).toHaveAccessibleName(
        'Your fleet, A2, open sea',
      )
    })

    it('rotates with R and moves between cells with the arrow keys', async () => {
      const user = await startPvc()
      const a1 = cell('Your fleet', 'A1')
      a1.focus()
      await user.keyboard('{ArrowDown}{ArrowRight}')
      expect(cell('Your fleet', 'B2')).toHaveFocus()
      expect(cell('Your fleet', 'B2')).toHaveAttribute('tabindex', '0')
      expect(a1).toHaveAttribute('tabindex', '-1')

      await user.keyboard('r')
      expect(status()).toBe('Place the Galleon (4), down.')
      await user.keyboard('{Enter}')
      expect(cell('Your fleet', 'E2')).toHaveAccessibleName(
        'Your fleet, E2, Galleon',
      )
    })
  })

  describe('firing against the computer', () => {
    it('lets the toss winner fire first', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      expect(status()).toBe('Your shot.')
    })

    it('passes the turn on a miss and keeps it on a hit', async () => {
      const user = await startPvc()
      await randomAndReady(user)

      await user.click(enemy('A1'))
      expect(status()).toBe('You fired at A1: hit — another shot. Your shot.')
      expect(enemy('A1')).toHaveAccessibleName('Enemy sea, A1, hit')

      await user.click(enemy(OPEN))
      expect(status()).toBe(`You fired at ${OPEN}: miss. The computer's shot.`)
    })

    it('ignores a shot at a cell already tried', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      await user.click(enemy('A1'))
      const before = status()
      await user.click(enemy('A1'))
      expect(status()).toBe(before)
      expect(enemy('A1')).toHaveAttribute('aria-disabled', 'true')
    })

    it('never lets your own fleet grid be fired at', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      const own = board('Your fleet')
      expect(within(own).queryAllByRole('button')).toHaveLength(0)
      expect(within(own).getAllByRole('img')).toHaveLength(100)
    })

    it('only counts clicks on your own shot', async () => {
      vi.useFakeTimers()
      const user = await startPvc('Very Easy', 'Fire second', {
        advanceTimers: vi.advanceTimersByTime,
      })
      await randomAndReady(user)
      expect(status()).toBe("The computer's shot.")

      // Clicking while the computer is thinking does nothing.
      await user.click(enemy(OPEN))
      expect(enemy(OPEN)).toHaveAccessibleName(`Enemy sea, ${OPEN}, untried`)

      // Very Easy with `() => 0` fires at the first untried cell, A1, which
      // is your Galleon: a hit, so it fires again.
      await vi.advanceTimersByTimeAsync(500)
      expect(status()).toBe(
        "The computer fired at A1: hit — another shot. The computer's shot.",
      )
      expect(
        within(board('Your fleet')).getByRole('img', {
          name: 'Your fleet, A1, hit',
        }),
      ).toBeInTheDocument()
    })

    it('marks water around a sunk ship, which cannot be fired at', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      const galleon = PACKED[0].cells.map(cellName)
      for (const name of galleon) await user.click(enemy(name))
      expect(status()).toMatch(/sank a Galleon — another shot\. Your shot\.$/)
      expect(enemy('B1')).toHaveAccessibleName(
        'Enemy sea, B1, water beside a sunk ship',
      )
      expect(enemy('A1')).toHaveAccessibleName('Enemy sea, A1, sunk ship')

      const before = status()
      await user.click(enemy('B1'))
      expect(status()).toBe(before)
    })

    it('counts the ships still afloat', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      expect(
        screen.getByLabelText('Your fleet: 10 afloat, to play'),
      ).toBeInTheDocument()
      expect(
        screen.getByLabelText('Enemy fleet: 10 afloat'),
      ).toBeInTheDocument()
      const sloop = PACKED.find((ship) => ship.kind === 'sloop')!
      await user.click(enemy(cellName(sloop.cells[0])))
      expect(status()).toMatch(/sank a Sloop/)
      expect(screen.getByLabelText('Enemy fleet: 9 afloat')).toBeInTheDocument()
    })
  })

  // Each of these clicks through a whole fleet, and every role query walks
  // two hundred cells: slow under jsdom, so they get more time.
  describe('the end of the game', { timeout: 30_000 }, () => {
    async function winAgainstComputer(user: User) {
      for (const c of PACKED_CELLS) await user.click(enemy(cellName(c)))
    }

    it('keeps the endgame buttons mounted but inert while playing', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      expect(endgame()).toHaveClass('hidden')
      // Svelte sets `inert` as a DOM property rather than an attribute.
      expect(endgame().inert).toBe(true)
    })

    it('wins the moment the last ship sinks, and ignores shots after', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      await winAgainstComputer(user)

      expect(status()).toMatch(/and sank the last ship, a Sloop\. You win!$/)
      expect(endgame()).not.toHaveClass('hidden')
      expect(endgame().inert).toBe(false)

      const before = status()
      await user.click(enemy(OPEN))
      expect(status()).toBe(before)
      expect(enemy(OPEN)).toHaveAccessibleName(`Enemy sea, ${OPEN}, untried`)
    })

    it('shows every ship of your fleet at the end', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      await winAgainstComputer(user)
      const ships = within(board('Your fleet')).getAllByRole('img', {
        name: /, ship$/,
      })
      expect(ships).toHaveLength(20)
    })

    it('starts Play Again at fleet placement with the same setup', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      await winAgainstComputer(user)
      await user.click(screen.getByRole('button', { name: 'Play Again' }))

      expect(status()).toBe('Place the Galleon (4), across.')
      expect(cell('Your fleet', 'A1')).toHaveAccessibleName(
        'Your fleet, A1, open sea',
      )
      await randomAndReady(user)
      // Still against the computer, still firing first.
      expect(status()).toBe('Your shot.')
    })

    it('reveals the enemy ships never found when the computer wins', async () => {
      vi.useFakeTimers()
      const user = await startPvc('Very Easy', 'Fire second', {
        advanceTimers: vi.advanceTimersByTime,
      })
      await randomAndReady(user)
      // Very Easy with `() => 0` works through the sea from A1; you only ever
      // miss, in open sea from J10 backwards.
      const misses = Array.from({ length: 100 }, (_, i) => 99 - i).filter(
        (c) => !PACKED_CELLS.has(c),
      )
      for (let turn = 0; turn < 200; turn++) {
        if (!endgame().classList.contains('hidden')) break
        if (status().endsWith('Your shot.')) {
          await user.click(enemy(cellName(misses.shift()!)))
        } else {
          await vi.advanceTimersByTimeAsync(500)
        }
      }
      expect(status()).toMatch(/The computer wins\.$/)
      const unfound = within(board('Enemy sea')).getAllByRole('button', {
        name: /, ship not found$/,
      })
      expect(unfound).toHaveLength(20)
    })

    it('returns to the menu from Back to Menu', async () => {
      const user = await startPvc()
      await randomAndReady(user)
      await winAgainstComputer(user)
      await user.click(screen.getByRole('button', { name: 'Back to Menu' }))
      expect(location.hash).toBe('#/menu')
    })
  })

  describe('hot-seat play', () => {
    it('covers Player 1 fleet before Player 2 places theirs on an empty grid', async () => {
      const user = await startPvp()
      await randomAndReady(user)

      expect(status()).toBe(
        "Player 1's fleet is ready. Pass the device to Player 2.",
      )
      expect(screen.getByRole('dialog')).toHaveTextContent(
        "Player 1's fleet is ready.",
      )
      // Nothing secret is drawn under the cover, either.
      expect(
        screen.queryAllByRole('button', { name: /Galleon$/, hidden: true }),
      ).toHaveLength(0)

      await user.click(
        screen.getByRole('button', { name: "I'm Player 2 — place my fleet" }),
      )
      expect(status()).toBe('Player 2: place the Galleon (4), across.')
      expect(
        within(board("Player 2's fleet")).getAllByRole('button', {
          name: /, open sea$/,
        }),
      ).toHaveLength(100)
    })

    it('covers both grids before the first shot and whenever the turn passes', async () => {
      const user = await startPvpBattle()
      expect(status()).toBe("Player 1's shot.")

      // A hit keeps the turn, so no cover.
      await user.click(enemy('A1'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(enemy(OPEN))
      expect(status()).toBe(
        `Player 1 fired at ${OPEN}: miss. Pass the device to Player 2.`,
      )
      expect(screen.getByRole('dialog')).toHaveTextContent(
        `Player 1 fired at ${OPEN}: miss.`,
      )
      expect(
        screen.queryAllByRole('img', { name: /, ship$/, hidden: true }),
      ).toHaveLength(0)

      await user.click(
        screen.getByRole('button', { name: "I'm Player 2 — show my boards" }),
      )
      expect(status()).toBe(`Player 1 fired at ${OPEN}: miss. Player 2's shot.`)
      // Player 2 sees their own fleet, with Player 1's hit on it.
      expect(
        within(board("Player 2's fleet")).getByRole('img', {
          name: "Player 2's fleet, A1, hit",
        }),
      ).toBeInTheDocument()
    })

    it('never shows the enemy fleet during play', async () => {
      await startPvpBattle()
      const main = board('Enemy sea')
      expect(
        within(main).getAllByRole('button', { name: /, untried$/ }),
      ).toHaveLength(100)
      expect(
        within(main).queryAllByRole('button', { name: /ship not found/ }),
      ).toHaveLength(0)
    })

    it('goes back from Player 2 placement to Player 1, behind a cover', async () => {
      const user = await startPvp()
      await randomAndReady(user)
      await user.click(
        screen.getByRole('button', { name: "I'm Player 2 — place my fleet" }),
      )
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(status()).toBe(
        "Back to Player 1's fleet. Pass the device to Player 1.",
      )
      await user.click(
        screen.getByRole('button', { name: "I'm Player 1 — show my fleet" }),
      )
      // Player 1's fleet as they left it.
      expect(status()).toBe("Player 1's fleet is placed — press Ready.")
    })
  })

  describe('short windows', () => {
    afterEach(() => {
      window.innerHeight = 900
    })

    it('folds your fleet behind a button that swaps the grids', async () => {
      window.innerHeight = 880
      const user = await startPvc()
      await fireEvent(window, new Event('resize'))
      await randomAndReady(user)

      expect(screen.queryByRole('group', { name: 'Your fleet' })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Show my fleet' }))
      const main = board('Your fleet')
      expect(
        within(main).getAllByRole('button', { name: /, ship$/ }),
      ).toHaveLength(20)

      // Read-only while it shows your fleet.
      await user.click(cell('Your fleet', OPEN))
      expect(status()).toBe('Your shot.')

      await user.click(screen.getByRole('button', { name: 'Show enemy sea' }))
      expect(board('Enemy sea')).toBeInTheDocument()
    })
  })

  it('logs shots but nothing of either fleet', async () => {
    const user = await startPvc()
    await randomAndReady(user)
    await user.click(enemy('A1'))
    await user.click(enemy(OPEN))
    expect(await entries(user)).toEqual([
      'New game',
      'You: A1: hit',
      `You: ${OPEN}: miss`,
    ])
  })
})
