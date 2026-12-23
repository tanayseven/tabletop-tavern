import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import SnakesAndLadders, { type Delays } from './SnakesAndLadders.svelte'
import { FINISH } from './layouts'
import { newGame, outcome, roll, type Game, type Rules } from './game'
import { plainOptions, rulesFor } from './seats'
import { sound } from './sound.svelte'

/**
 * Which buttons are available when, and what the status line and board say
 * after each roll, are real logic that the rules tests can't see. jsdom has no
 * layout, so everything about sizing stays in the e2e spec.
 */

/** No pauses: the computer and the stepping animation run on the next tick. */
const INSTANT: Delays = { step: 0, jump: 0, computer: 0, choose: 0 }

/**
 * Dice that roll exactly what the test says, in order. `rollDie` maps an RNG
 * value v to 1 + floor(v * 6), so the middle of each sixth gives that face.
 */
function dice(faces: number[]) {
  const queue = [...faces]
  return () => {
    const face = queue.shift()
    if (face === undefined) throw new Error('ran out of scripted dice')
    return (face - 1) / 6 + 1 / 12
  }
}

async function setUp(
  faces: number[],
  { players = 2, people = [] as number[], configure = async () => {} } = {},
) {
  const user = userEvent.setup()
  render(SnakesAndLadders, { rng: dice(faces), delays: INSTANT })

  await user.click(screen.getByRole('button', { name: `${players} players` }))
  // Every seat after the first starts as the computer.
  for (const seat of people) {
    const row = screen.getByRole('group', {
      name: `Player ${seat + 1} is played by`,
    })
    await user.click(within(row).getByRole('button', { name: 'Person' }))
  }
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await configure()
  await user.click(screen.getByRole('button', { name: 'Start' }))
  return user
}

function rollButton() {
  return screen.getByRole('button', { name: /^Roll/ })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function squares() {
  const board = screen.getByRole('list', { name: 'Snakes and Ladders board' })
  return within(board).getAllByRole('listitem')
}

/** The stat tiles, as a screen reader hears them. */
function players(): string[] {
  const hud = screen.getByRole('group', { name: 'Game stats' })
  return within(hud)
    .getAllByRole('group')
    .map((tile) => tile.getAttribute('aria-label')!.replace(/\s+/g, ' '))
}

/**
 * Dice for a two-player hot-seat game on the plain Classic board in which
 * Player 1 races home taking the best roll each time and Player 2 rolls 1s.
 */
function raceToWin(): number[] {
  const rules: Rules = rulesFor(plainOptions(1))
  let game: Game = newGame(2)
  const faces: number[] = []
  while (!game.over) {
    let face = 1
    if (game.turn === 0) {
      const from = game.positions[0]
      const finals = [1, 2, 3, 4, 5, 6].map(
        (d) => outcome(rules.layout, rules.overshoot, from, d).final,
      )
      face = finals.indexOf(Math.max(...finals)) + 1
    }
    faces.push(face)
    game = roll(game, rules, [face])
  }
  return faces
}

/** Opens the History section and reads its entries. */
async function entries(
  user: ReturnType<typeof userEvent.setup>,
): Promise<string[]> {
  await user.click(screen.getByRole('button', { name: 'History' }))
  const items = screen.getByRole('log').querySelectorAll('li')
  return [...items].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
}

describe('SnakesAndLadders', () => {
  beforeEach(() => {
    location.hash = '#/game/snakes-and-ladders'
    sound.setMuted(false)
  })

  it('asks for the number of players, then who each one is', async () => {
    const user = userEvent.setup()
    render(SnakesAndLadders, { delays: INSTANT })
    await user.click(screen.getByRole('button', { name: '4 players' }))

    // Player 1 has no choice; the other three do.
    expect(
      screen.queryByRole('group', { name: 'Player 1 is played by' }),
    ).toBeNull()
    for (const seat of [2, 3, 4]) {
      const row = screen.getByRole('group', {
        name: `Player ${seat} is played by`,
      })
      expect(
        within(row).getByRole('button', { name: 'Computer' }),
      ).toHaveAttribute('aria-pressed', 'true')
    }
  })

  it("starts every board and rules option at the plain game's setting", async () => {
    const user = userEvent.setup()
    render(SnakesAndLadders, { delays: INSTANT })
    await user.click(screen.getByRole('button', { name: '2 players' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByRole('radio', { name: /Classic-style/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Bounce back' })).toBeChecked()
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).not.toBeChecked()
    }
    expect(screen.getByRole('spinbutton', { name: 'Seed' })).toBeDisabled()

    // Difficulty is shown but unavailable, and says why.
    expect(screen.getByRole('radio', { name: /^Hard/ })).toBeDisabled()
    expect(
      screen.getByText(/only applies when players choose their die/),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Choose your die' }))
    expect(screen.getByRole('radio', { name: /^Hard/ })).toBeEnabled()
  })

  it('goes back one setup screen at a time', async () => {
    const user = userEvent.setup()
    render(SnakesAndLadders, { delays: INSTANT })
    await user.click(screen.getByRole('button', { name: '3 players' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Who is each player?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('How many players?')).toBeInTheDocument()
  })

  it('picks a new seed for "New random layout"', async () => {
    const user = userEvent.setup()
    render(SnakesAndLadders, { delays: INSTANT })
    await user.click(screen.getByRole('button', { name: '2 players' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    const seed = screen.getByRole('spinbutton', { name: 'Seed' })
    const before = (seed as HTMLInputElement).value
    await user.click(screen.getByRole('button', { name: 'New random layout' }))
    expect(screen.getByRole('radio', { name: /Random/ })).toBeChecked()
    expect(seed).toBeEnabled()
    expect((seed as HTMLInputElement).value).not.toBe(before)
  })

  it('says when a typed seed is out of range, and keeps the last good one', async () => {
    const user = userEvent.setup()
    render(SnakesAndLadders, { delays: INSTANT })
    await user.click(screen.getByRole('button', { name: '2 players' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('radio', { name: /Random/ }))

    const seed = screen.getByRole('spinbutton', { name: 'Seed' })
    await user.clear(seed)
    await user.type(seed, '4321')
    expect(seed).not.toHaveAttribute('aria-invalid', 'true')

    await user.clear(seed)
    await user.type(seed, '0')
    expect(seed).toHaveAttribute('aria-invalid', 'true')
    expect(seed).toHaveAccessibleDescription(
      'A seed is a whole number from 1 to 999,999; still using 4321.',
    )
  })

  it('shows the seed of a random layout on the play screen', async () => {
    await setUp([], {
      configure: async () => {
        const user = userEvent.setup()
        await user.click(screen.getByRole('radio', { name: /Random/ }))
        const seed = screen.getByRole('spinbutton', { name: 'Seed' })
        await user.clear(seed)
        await user.type(seed, '4321')
      },
    })
    expect(screen.getByText('Board: Random · seed 4321')).toBeInTheDocument()
  })

  it('gives only the seats in play a token, all at the start', async () => {
    await setUp([], { players: 3, people: [1, 2] })
    expect(squares()).toHaveLength(100)
    expect(players()).toHaveLength(3)
    for (const tile of players()) expect(tile).toMatch(/: 0 sq., 0 won/)
    expect(document.querySelectorAll('.board .token')).toHaveLength(0)
  })

  it('moves a token by the roll and says so', async () => {
    const user = await setUp([3], { people: [1] })
    expect(status()).toBe("Player 1's turn — press Roll.")

    await user.click(rollButton())
    await waitFor(() =>
      expect(status()).toBe(
        "Player 1 rolled 3: the start to 3. Player 2's turn — press Roll.",
      ),
    )
    expect(squares()[2]).toHaveTextContent('Square 3, Player 1 here')
    expect(players()[0]).toContain('Player 1: 3 sq.,')
  })

  it('announces every sq., its snake or ladder, and its tokens', async () => {
    await setUp([])
    expect(squares()[27]).toHaveTextContent('Square 28, ladder up to 76')
    expect(squares()[97]).toHaveTextContent('Square 98, snake down to 79')
    // The short visible label as well as the drawing.
    expect(squares()[27]).toHaveTextContent('↑76')
    expect(squares()[97]).toHaveTextContent('↓79')
  })

  it('goes in seat order and wraps round', async () => {
    const user = await setUp([1, 1, 1, 1], { players: 3, people: [1, 2] })
    for (const next of ['Player 2', 'Player 3', 'Player 1', 'Player 2']) {
      await user.click(rollButton())
      await waitFor(() => expect(status()).toContain(`${next}'s turn`))
    }
    expect(players()[0]).toContain('Player 1: 2 sq.,')
  })

  it('lets the computer roll by itself, with Roll unavailable meanwhile', async () => {
    const user = await setUp([2, 4])
    await user.click(rollButton())
    // Player 2 is the computer: it rolls the 4 without anyone pressing.
    await waitFor(() =>
      expect(status()).toContain('Player 2 (computer) rolled 4'),
    )
    await waitFor(() => expect(status()).toContain("Player 1's turn"))
    expect(rollButton()).toBeEnabled()
  })

  it('lets a person choose which of two dice to move by', async () => {
    const user = await setUp([2, 5], {
      people: [1],
      configure: async () => {
        await userEvent
          .setup()
          .click(screen.getByRole('checkbox', { name: 'Choose your die' }))
      },
    })
    expect(rollButton()).toHaveAccessibleName('Roll both dice')
    await user.click(rollButton())

    expect(status()).toBe('Player 1 rolled 2 and 5 — choose one to move by.')
    expect(rollButton()).toBeDisabled()

    await user.click(
      screen.getByRole('button', { name: 'Move by 5, the second die' }),
    )
    await waitFor(() => expect(status()).toContain('moved 5: the start to 5'))
    expect(players()[0]).toContain('Player 1: 5 sq.,')
  })

  it('wins, tallies the win, and keeps the tally through Play Again', async () => {
    const faces = raceToWin()
    const user = await setUp(faces, { people: [1] })
    const endgame = screen
      .getByRole('button', { name: 'Play Again', hidden: true })
      .closest('.endgame') as HTMLElement
    expect(endgame.inert).toBe(true)

    for (let k = 0; k < faces.length; k++) {
      await waitFor(() => expect(rollButton()).toBeEnabled())
      await user.click(rollButton())
    }
    await waitFor(() => expect(status()).toMatch(/Player 1 wins!$/))
    expect(rollButton()).toBeDisabled()
    expect(endgame.inert).toBe(false)
    expect(endgame).not.toHaveClass('hidden')
    expect(players()[0]).toContain('1 won')
    expect(squares()[FINISH - 1]).toHaveTextContent('Player 1 here')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(players()[0]).toContain('1 won')
    expect(players()[0]).toBe('Player 1: 0 sq., 1 won, to play')
    expect(status()).toBe("Player 1's turn — press Roll.")
    expect(endgame.inert).toBe(true)
  })

  it('starts the tally from zero on a fresh visit', async () => {
    await setUp([])
    for (const tile of players()) expect(tile).toContain('0 won')
  })

  it('toggles sound with a speaker, named in words, and remembers it for the visit', async () => {
    const user = await setUp([], { people: [1] })
    const toggle = screen.getByRole('button', { name: 'Sound: on' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(toggle).toHaveTextContent('🔊')
    await user.click(toggle)
    expect(toggle).toHaveAccessibleName('Sound: off')
    expect(toggle).toHaveTextContent('🔇')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    // Back to the menu and in again: the game screen is new, mute is not.
    cleanup()
    await setUp([])
    expect(screen.getByRole('button', { name: 'Sound: off' })).toBeVisible()
  })

  it('keeps the dice-choice buttons mounted but inert with nothing to choose', async () => {
    await setUp([])
    const picks = screen.getByRole('group', {
      name: 'Choose a die',
      hidden: true,
    })
    expect(picks).toHaveClass('hidden')
    expect(picks.inert).toBe(true)
  })

  it('logs every roll once, the win, and a new game', async () => {
    const faces = raceToWin()
    const user = await setUp(faces, { people: [1] })
    for (let k = 0; k < faces.length; k++) {
      await waitFor(() => expect(rollButton()).toBeEnabled())
      await user.click(rollButton())
    }
    // At once, while the winning token may still be on its way.
    await user.click(await screen.findByRole('button', { name: 'Play Again' }))
    const log = await entries(user)
    expect(log).toHaveLength(faces.length + 3)
    expect(log.at(1)).toMatch(/^Player 1: Rolled \d: the start to \d/)
    expect(log.at(-3)).toMatch(/to 100, finishing 1st$/)
    expect(log.at(-2)).toBe('Player 1 wins')
    expect(log.at(-1)).toBe('New game')
  })
})
