import { render, screen, waitFor } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Go from './Go.svelte'
import { DEAD_CHAIN, EVEN } from './fixtures'
import { seededRng } from '../shared/random'

/**
 * Turn order, refusals, the pass/resign/marking buttons and the status line
 * all live partly in the component, so they are tested here as well as in the
 * rules. jsdom has no layout, so everything about sizing stays in the e2e
 * spec.
 *
 * `Math.random` is pinned: the first draw (the coin) lands heads, so Player 1
 * -- who always calls -- wins the toss; later draws come from a seeded
 * generator, so the suggested dead-stone marking is the same every run.
 */
function pinRandom() {
  const rng = seededRng(7)
  let first = true
  vi.spyOn(Math, 'random').mockImplementation(() => {
    if (!first) return rng()
    first = false
    return 0
  })
}

async function startHotSeat(colour: 'Black' | 'White' = 'Black', size = '9×9') {
  pinRandom()
  const user = userEvent.setup()
  render(Go)
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: size }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: colour }))
  return user
}

function board() {
  return screen.getByRole('group', { name: /^Go board/ })
}

function points(): HTMLButtonElement[] {
  return Array.from(board().querySelectorAll('button'))
}

function point(name: string): HTMLButtonElement {
  return board().querySelector(
    `button[aria-label^="${name},"]`,
  ) as HTMLButtonElement
}

function status() {
  return document.querySelector('.status')?.textContent?.trim() ?? ''
}

async function playMoves(
  user: ReturnType<typeof userEvent.setup>,
  moves: string,
) {
  for (const move of moves.split(/\s+/).filter(Boolean)) {
    if (move === 'pass') {
      await user.click(screen.getByRole('button', { name: /^Pass/ }))
    } else {
      await user.click(point(move))
    }
  }
}

describe('Go', () => {
  beforeEach(() => {
    location.hash = '#/game/go'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('setup', () => {
    it('asks for a board size between the mode and the toss', async () => {
      const user = userEvent.setup()
      render(Go)
      await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
      expect(screen.getByText('Choose a board size')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '13×13' }))
      expect(screen.getByText('Call the coin')).toBeInTheDocument()

      // Back from the toss returns to the size, and from there to the mode.
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Choose a board size')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('How do you want to play?')).toBeInTheDocument()
    })

    it('asks for the size after the difficulty against the computer', async () => {
      const user = userEvent.setup()
      render(Go)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: 'Hard' }))
      expect(screen.getByText('Choose a board size')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Choose a difficulty')).toBeInTheDocument()
    })

    it('does not describe Hard as unbeatable', async () => {
      const user = userEvent.setup()
      render(Go)
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      expect(
        screen.getByRole('button', { name: 'Hard' }),
      ).toHaveAccessibleDescription(/beatable/i)
    })
  })

  describe('placing stones and turn order', () => {
    it('renders 81 points on 9x9', async () => {
      await startHotSeat()
      expect(points()).toHaveLength(81)
    })

    it('letters a 13x13 board A to N without I, centred on G7', async () => {
      const user = await startHotSeat('Black', '13×13')
      expect(points()).toHaveLength(169)
      expect(point('N13')).toBeTruthy()
      expect(point('A1')).toBeTruthy()
      expect(board().querySelector('button[aria-label^="I"]')).toBeNull()
      await user.click(point('G7'))
      expect(status()).toBe('Black played G7 — Player 2 (White) to move.')
    })

    it('starts with Black and alternates', async () => {
      const user = await startHotSeat()
      expect(status()).toBe('Player 1 (Black) to move.')

      await user.click(point('E5'))
      expect(status()).toBe('Black played E5 — Player 2 (White) to move.')
      expect(point('E5')).toHaveAccessibleName('E5, Black stone, last move')

      await user.click(point('D4'))
      expect(status()).toBe('White played D4 — Player 1 (Black) to move.')
      expect(point('D4')).toHaveAccessibleName('D4, White stone, last move')
      expect(point('E5')).toHaveAccessibleName('E5, Black stone')
      expect(point('A1')).toHaveAccessibleName('A1, empty')
    })

    it('ignores a click on an occupied point', async () => {
      const user = await startHotSeat()
      await user.click(point('E5'))
      await user.click(point('E5'))
      expect(status()).toBe('Black played E5 — Player 2 (White) to move.')
    })

    it('lets Player 2 open as Black when Player 1 takes White', async () => {
      const user = await startHotSeat('White')
      expect(status()).toBe('Player 2 (Black) to move.')
      await user.click(point('E5'))
      expect(point('E5')).toHaveClass('black')
    })
  })

  describe('capture and refusals', () => {
    it('counts captures on each player tile', async () => {
      const user = await startHotSeat()
      await playMoves(user, 'D5 E5 F5 E6 E4 J9 D6 J8 F6 J7 E7')
      expect(point('E5')).toHaveAccessibleName('E5, empty')
      expect(
        screen.getByLabelText(/^Player 1 \(Black\): 2 captured/),
      ).toBeInTheDocument()
      expect(
        screen.getByLabelText(/^Player 2 \(White\): 0 captured/),
      ).toBeInTheDocument()
    })

    it('refuses suicide and keeps the same player to move', async () => {
      const user = await startHotSeat()
      await playMoves(user, 'E6 J9 D5 J8 F5 J7 E4')
      await user.click(point('E5'))
      expect(point('E5')).toHaveAccessibleName('E5, empty')
      expect(status()).toBe(
        'Not allowed: that stone would have no liberties. Player 2 (White) to move.',
      )
    })

    it('refuses retaking a ko straight away', async () => {
      const user = await startHotSeat()
      await playMoves(user, 'E6 F6 D5 G5 E4 F4 A9 E5 F5')
      await user.click(point('E5'))
      expect(status()).toMatch(
        /^Not allowed: that would repeat an earlier position \(ko\)\./,
      )
      expect(status()).toMatch(/Player 2 \(White\) to move\.$/)
    })
  })

  describe('passing, resigning and the end of play', () => {
    it('hands the turn over on a pass', async () => {
      const user = await startHotSeat()
      await user.click(screen.getByRole('button', { name: 'Pass (Black)' }))
      expect(status()).toBe('Black passed — Player 2 (White) to move.')
    })

    it('starts marking on two passes, and the buttons change their words', async () => {
      const user = await startHotSeat()
      await playMoves(user, 'E5 pass pass')
      expect(status()).toMatch(/^Both players passed\./)
      expect(
        screen.getByRole('button', { name: 'Accept score' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Resume play' }),
      ).toBeInTheDocument()
    })

    it('needs a second press to resign, and the other side wins', async () => {
      const user = await startHotSeat()
      await playMoves(user, 'E5 E3')
      await user.click(screen.getByRole('button', { name: 'Resign (Black)' }))
      expect(status()).toBe('White played E3 — Player 1 (Black) to move.')

      await user.click(
        screen.getByRole('button', { name: 'Confirm resign (Black)' }),
      )
      expect(status()).toBe('Player 2 (White) wins by resignation.')
      expect(
        screen.getByRole('button', { name: 'Play Again' }),
      ).toBeInTheDocument()
    })

    it('cancels a half-finished resign when a stone is played', async () => {
      const user = await startHotSeat()
      await user.click(screen.getByRole('button', { name: 'Resign (Black)' }))
      await user.click(point('E5'))
      expect(
        screen.getByRole('button', { name: 'Resign (White)' }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Confirm resign/ }),
      ).toBeNull()
    })
  })

  describe('dead stones and counting', () => {
    it('counts with komi and reports the winner by the margin', async () => {
      const user = await startHotSeat()
      await playMoves(user, `${EVEN} pass pass`)
      expect(status()).toMatch(/Count: Black 36, White 43\.5\.$/)
      await user.click(screen.getByRole('button', { name: 'Accept score' }))
      expect(status()).toBe(
        'Player 2 (White) wins by 7.5 points (Black 36, White 43.5).',
      )
    })

    it('shows the suggested marking and territory on each point', async () => {
      const user = await startHotSeat()
      await playMoves(user, DEAD_CHAIN)
      expect(point('B5')).toHaveAccessibleName('B5, White stone, marked dead')
      expect(point('A3')).toHaveAccessibleName('A3, empty, Black territory')
      expect(point('E3')).toHaveAccessibleName('E3, empty, White territory')
      expect(status()).toMatch(/Count: Black 27, White 61\.5\.$/)
    })

    it('marks a whole chain alive or dead with one tap', async () => {
      const user = await startHotSeat()
      await playMoves(user, DEAD_CHAIN)
      await user.click(point('B5'))
      expect(point('B5')).toHaveAccessibleName('B5, White stone')
      expect(point('B6')).toHaveAccessibleName('B6, White stone')
      expect(status()).toMatch(/Count: Black 11, White 63\.5\.$/)
    })

    it('clears the marks on Resume play, and one pass does not end play', async () => {
      const user = await startHotSeat()
      await playMoves(user, `${EVEN} pass pass`)
      await user.click(screen.getByRole('button', { name: 'Resume play' }))
      expect(status()).toBe('Player 1 (Black) to move.')
      await user.click(screen.getByRole('button', { name: 'Pass (Black)' }))
      expect(status()).toBe('Black passed — Player 2 (White) to move.')
    })

    it('starts a fresh game with the same setup on Play Again', async () => {
      const user = await startHotSeat('White')
      await playMoves(user, 'E5 pass pass')
      await user.click(screen.getByRole('button', { name: 'Accept score' }))
      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(status()).toBe('Player 2 (Black) to move.')
      expect(
        points().every((p) => p.getAttribute('aria-label')?.endsWith('empty')),
      ).toBe(true)
      expect(
        screen.getByLabelText(/\(Black\): 0 captured, to play$/),
      ).toBeInTheDocument()
      expect(
        screen.getByLabelText(/\(White\): 0 captured$/),
      ).toBeInTheDocument()
    })
  })

  describe('keyboard', () => {
    it('moves between points with the arrow keys and places with Enter', async () => {
      const user = await startHotSeat()
      // The board has one tab stop, starting on the centre point.
      point('E5').focus()
      await user.keyboard('{ArrowUp}{ArrowUp}{ArrowLeft}{Enter}')
      expect(status()).toBe('Black played D7 — Player 2 (White) to move.')
      expect(point('D7')).toHaveAttribute('tabindex', '0')
      expect(point('E5')).toHaveAttribute('tabindex', '-1')
    })

    it('places with Space too', async () => {
      const user = await startHotSeat()
      point('E5').focus()
      await user.keyboard(' ')
      expect(status()).toBe('Black played E5 — Player 2 (White) to move.')
    })
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await startHotSeat()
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

  it('lets the computer open as Black, ignoring clicks while it thinks', async () => {
    pinRandom()
    const user = userEvent.setup()
    render(Go)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: '9×9' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'White' }))

    expect(status()).toBe('Computer (Black) is thinking…')
    await user.click(point('A1'))
    expect(point('A1')).toHaveAccessibleName('A1, empty')
    expect(screen.getByRole('button', { name: 'Pass (Black)' })).toBeDisabled()

    await waitFor(
      () => expect(status()).toBe('Black played E5 — Your move (White).'),
      { timeout: 2000 },
    )
  })
})

describe('Go history', () => {
  beforeEach(() => {
    location.hash = '#/game/go'
    vi.spyOn(Math, 'random').mockReturnValue(0)
    // jsdom lays nothing out, so say the window has room beside the board.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const lines = () =>
    screen.getAllByRole('listitem').map((li) => li.textContent?.trim())

  it('logs both players, one result and the next game', async () => {
    const user = await startHotSeat()
    expect(lines()).toEqual(['New game'])
    await playMoves(user, 'E5 pass pass')
    await user.click(screen.getByRole('button', { name: 'Accept score' }))
    const text = lines()
    expect(text.slice(1, 5)).toEqual([
      'Player 1 (Black): E5',
      'Player 2 (White): Passed',
      'Player 1 (Black): Passed',
      'Both passed. Marking dead stones',
    ])
    expect(text).toHaveLength(6)
    expect(text[5]).toMatch(/^(Black|White) wins by /)

    const ended = lines().length
    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(ended + 1)
  })

  it("logs the computer's moves too", async () => {
    const user = userEvent.setup()
    render(Go)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: /^Very Easy/ }))
    await user.click(screen.getByRole('button', { name: '9×9' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Black' }))
    await user.click(point('E5'))
    await waitFor(() => expect(lines()).toHaveLength(3), { timeout: 4000 })
    expect(lines()[1]).toBe('Player (Black): E5')
    expect(lines()[2]).toMatch(/^Computer \(White\): /)
  })
})
