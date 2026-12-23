import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Dominoes from './Dominoes.svelte'
import { dealOf, type Dealt } from './game'

/**
 * Which tiles are playable, who may act and when the hands are hidden is real
 * logic that changes on every action, and a bug in it is invisible to the
 * rules tests. jsdom has no layout, so sizing stays in the e2e spec.
 *
 * The rng always returns 0, so the coin lands heads -- Player 1 calls heads
 * and wins the toss -- and Very Easy always plays its first option.
 */
const firstChoice = () => 0

const RULES_HANDS = dealOf(
  ['6-6', '5-3', '4-1', '2-0', '3-3', '6-1', '5-5'],
  ['6-5', '6-4', '4-4', '3-2', '1-0', '5-0', '2-2'],
)

/** Player 2 leads 6-6 and Player 1 has no six: two passes block the hand. */
const BLOCK_WIN = dealOf(
  ['0-0', '1-0', '1-1', '2-0', '2-1', '3-0', '3-1'],
  ['6-6', '5-5', '4-3', '5-4', '3-3', '5-3', '4-4'],
)

/** Player 1 leads their only tile and dominoes at once, scoring 69. */
const INSTANT = dealOf(
  ['0-0'],
  ['6-6', '6-5', '5-5', '6-4', '5-4', '4-4', '6-3'],
)

interface Start {
  variant?: 'Block' | 'Draw'
  mode?: 'Player vs Player' | 'Player vs Computer'
  difficulty?: string
  lead?: boolean
  dealt?: Dealt
}

/** Walks the pre-game screens into a match. */
async function start({
  variant = 'Block',
  mode = 'Player vs Player',
  difficulty = 'Very Easy',
  lead = true,
  dealt = RULES_HANDS,
}: Start = {}) {
  const user = userEvent.setup()
  render(Dominoes, { props: { dealer: () => dealt, rng: firstChoice } })

  await user.click(screen.getByRole('button', { name: variant }))
  await user.click(screen.getByRole('button', { name: mode }))
  if (mode === 'Player vs Computer') {
    await user.click(screen.getByRole('button', { name: difficulty }))
  }
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(
    screen.getByRole('button', {
      name: lead ? 'Lead the first hand' : 'Let the other player lead',
    }),
  )
  return user
}

function status() {
  return document.querySelector('.status')!.textContent!.trim()
}

function hand() {
  return screen.getByRole('group', { name: /tiles$/ })
}

function tile(label: RegExp | string) {
  return within(hand()).getByRole('button', { name: label })
}

async function show(user: ReturnType<typeof userEvent.setup>, who: string) {
  await user.click(screen.getByRole('button', { name: `Show ${who}'s tiles` }))
}

describe('Dominoes setup', () => {
  beforeEach(() => {
    location.hash = '#/game/dominoes'
  })

  it('asks for the game first, then the shared screens', async () => {
    const user = userEvent.setup()
    render(Dominoes, { props: { rng: firstChoice } })
    expect(screen.getByRole('heading', { name: 'Which game?' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Draw' }))
    expect(
      screen.getByRole('heading', { name: 'How do you want to play?' }),
    ).toBeVisible()

    // Back from the mode screen returns to the game choice.
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Which game?' })).toBeVisible()
  })

  it('lets the toss winner choose who leads', async () => {
    const user = userEvent.setup()
    render(Dominoes, { props: { dealer: () => RULES_HANDS, rng: firstChoice } })
    await user.click(screen.getByRole('button', { name: 'Block' }))
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    expect(screen.getByText(/Player 1 won the toss/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(
      screen.getByRole('heading', {
        name: 'Player 1, who leads the first hand?',
      }),
    ).toBeVisible()

    // Back from the lead choice undoes the toss.
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Heads' })).toBeVisible()
  })
})

describe('Dominoes play', () => {
  beforeEach(() => {
    location.hash = '#/game/dominoes'
  })

  it('hides both hands until the leader asks to see theirs', async () => {
    const user = await start()
    expect(status()).toBe('Pass the device to Player 1.')
    expect(screen.queryByRole('group', { name: /tiles$/ })).toBeNull()

    await show(user, 'Player 1')
    expect(status()).toBe("Player 1's turn: lead any tile.")
    expect(within(hand()).getAllByRole('button')).toHaveLength(7)
  })

  it('lets the leader set down any tile', async () => {
    const user = await start()
    await show(user, 'Player 1')

    for (const button of within(hand()).getAllByRole('button')) {
      expect(button).toHaveClass('playable')
      expect(button.getAttribute('aria-label')).toMatch(/, playable$/)
    }
    await user.click(tile(/^two and blank/))
    expect(
      screen.getByRole('group', { name: /Left end 2, right end 0/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Player 1 led 2–0.')).toBeInTheDocument()
  })

  it('hides the hands again whenever the turn passes', async () => {
    const user = await start()
    await show(user, 'Player 1')
    await user.click(tile(/^six and one/))

    expect(status()).toBe('Pass the device to Player 2.')
    expect(screen.queryByRole('group', { name: /tiles$/ })).toBeNull()
    await show(user, 'Player 2')
    expect(status()).toBe("Player 2's turn: play a tile.")
  })

  it('marks tiles that do not fit, and explains instead of playing them', async () => {
    const user = await start()
    await show(user, 'Player 1')
    await user.click(tile(/^six and one/)) // ends 6 and 1
    await show(user, 'Player 2')

    const misfit = tile(/^three and two/)
    expect(misfit).toHaveClass('nofit')
    expect(misfit.getAttribute('aria-label')).toBe(
      'three and two, does not fit',
    )
    await user.click(misfit)

    expect(status()).toBe("3–2 doesn't match either open end.")
    expect(within(hand()).getAllByRole('button')).toHaveLength(7)
  })

  it('asks which end for a tile that fits both, and plays it there', async () => {
    const user = await start({
      dealt: dealOf(['6-5', '6-1', '0-0'], ['5-1', '3-3', '2-2']),
    })
    await show(user, 'Player 1')
    await user.click(tile(/^six and five/))
    await show(user, 'Player 2')
    await user.click(tile(/^five and one/)) // ends 6 and 1
    await show(user, 'Player 1')

    const left = screen.getByRole('button', { name: /^Left end/ })
    const right = screen.getByRole('button', { name: /^Right end/ })
    expect(left).toBeDisabled()

    await user.click(tile(/^six and one/))
    expect(tile(/^six and one/)).toHaveClass('selected')
    expect(left).toBeEnabled()
    expect(right).toBeEnabled()
    expect(right).toHaveAccessibleName(
      'Right end, showing one, play the selected tile here',
    )

    // A tile that doesn't fit only explains: the selection stays.
    await user.click(tile(/^double blank/))
    expect(status()).toBe("0–0 doesn't match either open end.")
    expect(tile(/^six and one/)).toHaveClass('selected')
    expect(right).toBeEnabled()

    await user.click(right)
    expect(
      screen.getByRole('group', { name: /Left end 6, right end 6/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Player 1 played 6–1 on the right end.'),
    ).toBeInTheDocument()
  })

  it('enables Pass only when no tile fits, and blocks on two passes', async () => {
    const user = await start({ lead: false, dealt: BLOCK_WIN })
    await show(user, 'Player 2')

    const pass = screen.getByRole('button', { name: 'Pass' })
    const draw = screen.getByRole('button', { name: 'Draw' })
    // Player 2 holds a tile that fits (any tile, for the lead).
    expect(pass).toBeDisabled()
    await user.click(tile(/^double six/))

    await show(user, 'Player 1')
    expect(status()).toBe("Player 1's turn: no tile fits, so pass.")
    expect(draw).toBeDisabled() // never in the Block game
    await user.click(pass)
    await show(user, 'Player 2')
    await user.click(pass)

    expect(status()).toBe(
      'Blocked: Player 1 holds 15 pips, Player 2 48. Player 1 scores 48.',
    )
    expect(screen.getByLabelText('Player 1: 48')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2: 0')).toBeInTheDocument()
  })

  it('does not hide the hand or pass the turn on a draw', async () => {
    const user = await start({
      variant: 'Draw',
      lead: false,
      dealt: dealOf(
        ['5-5', '4-3', '2-1', '1-0', '3-3', '5-2', '4-0'],
        ['6-6', '0-0', '1-1', '2-0', '3-1', '4-4', '5-4'],
        ['3-0', '4-2', '6-3'],
      ),
    })
    await show(user, 'Player 2')
    await user.click(tile(/^double six/))
    await show(user, 'Player 1')

    expect(status()).toBe("Player 1's turn: no tile fits, so draw.")
    const draw = screen.getByRole('button', { name: 'Draw' })
    await user.click(draw)
    await user.click(draw)

    expect(within(hand()).getAllByRole('button')).toHaveLength(9)
    expect(status()).toBe("Player 1's turn: no tile fits, so draw.")
    await user.click(draw) // 6-3 fits
    expect(draw).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pass' })).toBeDisabled()
    expect(status()).toBe("Player 1's turn: play a tile.")
  })

  it('keeps the end-of-hand buttons mounted but inert while playing', async () => {
    await start()
    for (const name of ['Next Hand', 'Play Again', 'Back to Menu']) {
      const button = screen.getByRole('button', { name, hidden: true })
      expect(button).toBeInTheDocument()
      const row = button.closest('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
      // Svelte sets `inert` as a DOM property rather than an attribute.
      expect(row.inert).toBe(true)
    }
  })

  it('shows both hands and Next Hand once a hand ends, and ignores tiles', async () => {
    const user = await start({ lead: false, dealt: BLOCK_WIN })
    await show(user, 'Player 2')
    await user.click(tile(/^double six/))
    await show(user, 'Player 1')
    await user.click(screen.getByRole('button', { name: 'Pass' }))
    await show(user, 'Player 2')
    await user.click(screen.getByRole('button', { name: 'Pass' }))

    const next = screen.getByRole('button', { name: 'Next Hand' })
    expect((next.closest('.endgame') as HTMLElement).inert).toBe(false)
    expect(
      screen.getByRole('group', { name: /^Player 2's tiles: double five/ }),
    ).toBeInTheDocument()

    const before = status()
    await user.click(tile(/^double blank/))
    expect(status()).toBe(before)

    // The winner, Player 1, leads the next hand.
    await user.click(next)
    expect(status()).toBe('Pass the device to Player 1.')
  })

  it('ends the match at the target and starts again from 0-0', async () => {
    const user = await start({ dealt: INSTANT })
    await show(user, 'Player 1')
    await user.click(tile(/^double blank/))
    expect(status()).toBe('Player 1 dominoes and scores 69.')

    await user.click(screen.getByRole('button', { name: 'Next Hand' }))
    await show(user, 'Player 1')
    await user.click(tile(/^double blank/))
    // The hand's result keeps the status line to two lines; the match result
    // goes on the line under the table, which is also announced.
    expect(status()).toBe('Player 1 dominoes and scores 69.')
    const log = document.querySelector('.log')!
    expect(log).toHaveAttribute('aria-live', 'polite')
    expect(log).toHaveTextContent('Player 1 wins the match, 138 to 0!')

    const again = screen.getByRole('button', { name: 'Play Again' })
    expect((again.closest('.endgame') as HTMLElement).inert).toBe(false)
    await user.click(again)
    expect(screen.getByLabelText('Hand: 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 1: 0, to play')).toBeInTheDocument()
    expect(screen.getByLabelText('Player 2: 0')).toBeInTheDocument()
    expect(screen.getByText(/first to 100$/)).toBeInTheDocument()
    // The same first leader.
    expect(status()).toBe('Pass the device to Player 1.')
  })

  it('moves between tiles with the arrow keys and plays with Enter', async () => {
    const user = await start()
    await show(user, 'Player 1')
    const tiles = within(hand()).getAllByRole('button')
    expect(document.activeElement).toBe(tiles[0])

    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(tiles[1])
    // Only one tile in the hand is a tab stop.
    expect(tiles.filter((t) => t.tabIndex === 0)).toEqual([tiles[1]])

    await user.keyboard('{Enter}')
    expect(screen.getByText('Player 1 led 5–3.')).toBeInTheDocument()
  })
})

describe('Dominoes against the computer', () => {
  beforeEach(() => {
    location.hash = '#/game/dominoes'
  })

  it('shows your tiles without a cover, and ignores them on its turn', async () => {
    const user = await start({ mode: 'Player vs Computer', lead: false })
    expect(status()).toBe("The computer's turn…")
    expect(
      screen.getByRole('group', { name: "The computer's tiles: 7, face down" }),
    ).toBeInTheDocument()

    await user.click(tile(/^double six/))
    expect(within(hand()).getAllByRole('button')).toHaveLength(7)

    // Very Easy, with the rng at 0, leads its first tile.
    await waitFor(() => expect(status()).toBe('Your turn: play a tile.'), {
      timeout: 2000,
    })
    expect(screen.getByText('The computer led 6–5.')).toBeInTheDocument()
  })

  it('replies after you lead', async () => {
    const user = await start({ mode: 'Player vs Computer', difficulty: 'Easy' })
    expect(status()).toBe('Your turn: lead any tile.')
    await user.click(tile(/^six and one/))
    // Easy plays its heaviest tile that fits: 6-5 on the left.
    await waitFor(
      () =>
        expect(
          screen.getByText('The computer played 6–5 on the left end.'),
        ).toBeInTheDocument(),
      { timeout: 2000 },
    )
  })
})
