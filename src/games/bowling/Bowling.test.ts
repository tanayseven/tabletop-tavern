import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import Bowling from './Bowling.svelte'

/**
 * The setup screens, the controls' locking and the real-time loop all live in
 * the component, so it gets a test of its own. The physics and scoring are
 * covered by the rules tests; jsdom has no layout, so sizing stays in e2e.
 */

/** No release wobble, so a fixed line always gives the same pins. */
const still: Rng = () => 0.5

/** A solo game, one person, through to the lane in the given aiming style. */
async function startSolo(style: 'Sweeping' | 'Step by step' = 'Step by step') {
  const user = userEvent.setup()
  render(Bowling, { props: { rng: still } })
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: style }))
  return user
}

const status = () => document.querySelector('.status')!.textContent!.trim()
const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement

async function press(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  times = 1,
) {
  for (let i = 0; i < times; i++) await user.click(button(name))
}

describe('Bowling', () => {
  beforeEach(() => {
    location.hash = '#/game/bowling'
  })

  it('starts with one person, and skips difficulty with no computer', async () => {
    const user = userEvent.setup()
    render(Bowling)
    expect(button('1 bowler')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('group', { name: /^Seat/ })).toHaveLength(1)
    await user.click(button('Continue'))
    expect(screen.getByText('Choose an aiming style')).toBeInTheDocument()
  })

  it('starts extra seats as computers and asks each one its level', async () => {
    const user = userEvent.setup()
    render(Bowling)
    await user.click(button('3 bowlers'))
    const seat2 = screen.getByRole('group', { name: 'Seat 2' })
    expect(
      within(seat2).getByRole('button', { name: 'Computer' }),
    ).toHaveAttribute('aria-pressed', 'true')
    // Make seat 3 a person: only Computer 2 is then asked for a level.
    const seat3 = screen.getByRole('group', { name: 'Seat 3' })
    await user.click(within(seat3).getByRole('button', { name: 'Person' }))
    await user.click(button('Continue'))

    expect(screen.getByText('Choose a difficulty')).toBeInTheDocument()
    const c2 = screen.getByRole('group', { name: 'Computer 2' })
    await user.click(within(c2).getByRole('button', { name: 'Hard' }))
    expect(within(c2).getByRole('button', { name: 'Hard' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('group', { name: 'Computer 3' })).toBeNull()

    await user.click(button('Continue'))
    await user.click(button('Step by step'))
    const sheet = screen.getByRole('group', { name: 'Score sheet' })
    for (const name of ['Bowler 1', 'Computer 2', 'Bowler 3']) {
      expect(within(sheet).getByRole('group', { name })).toBeInTheDocument()
    }
  })

  it('goes back a screen at a time, then to the menu', async () => {
    const user = userEvent.setup()
    render(Bowling)
    await user.click(button('Continue'))
    await user.click(button('Back'))
    expect(screen.getByText("Who's bowling?")).toBeInTheDocument()
    await user.click(button('Back'))
    expect(location.hash).toBe('#/menu')
  })

  it('lines up one board at a time and aims half a degree at a time', async () => {
    const user = await startSolo()
    expect(status()).toBe('Bowler 1: frame 1, ball 1. Line up, aim, then Roll.')
    await press(user, 'Move right', 3)
    await press(user, 'Aim right')
    expect(
      screen.getByText('Start: 3 boards right · Aim: 0.5° right'),
    ).toBeInTheDocument()
  })

  it('takes the keyboard: arrows move, Z and X aim', async () => {
    const user = await startSolo()
    await user.keyboard('{ArrowRight}{ArrowRight}x')
    expect(
      screen.getByText('Start: 2 boards right · Aim: 0.5° right'),
    ).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}zz')
    expect(
      screen.getByText('Start: 1 board right · Aim: 0.5° left'),
    ).toBeInTheDocument()
  })

  it('rolls a gutter ball, locks the controls, and scores a dash', async () => {
    const user = await startSolo()
    await press(user, 'Move left', 15)
    await press(user, 'Aim left', 12)
    await press(user, 'Roll')

    expect(status()).toBe('Bowler 1: rolling.')
    expect(button('Roll')).toBeDisabled()
    expect(button('Move left')).toBeDisabled()
    expect(button('Aim right')).toBeDisabled()

    await waitFor(
      () => expect(status()).toBe('Bowler 1: Gutter ball. No pins.'),
      {
        timeout: 4000,
      },
    )
    expect(
      screen.getByRole('group', { name: 'Frame 1: -' }),
    ).toBeInTheDocument()

    // Then the second ball, back at the centre, with every pin still up.
    await waitFor(() => expect(status()).toMatch(/frame 1, ball 2/), {
      timeout: 4000,
    })
    expect(
      screen.getByText('Start: centre · Aim: straight'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Ball: 2')).toBeInTheDocument()
    expect(
      screen.getByText('Standing: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Pins standing: 10')).toBeInTheDocument()
    expect(screen.getByLabelText('Frame: 1/10')).toBeInTheDocument()
  })

  it('sweeps the aim on Roll and releases on the second press', async () => {
    const user = await startSolo('Sweeping')
    expect(status()).toMatch(/press Roll to start aiming/)
    // Step aiming is off in this style.
    expect(button('Aim left')).toBeDisabled()

    await press(user, 'Roll')
    expect(status()).toBe('Bowler 1: aiming. Press Release to let go.')
    expect(button('Move right')).toBeDisabled()
    await press(user, 'Release')
    expect(status()).toBe('Bowler 1: rolling.')
  })

  it('pauses with a slow-motion switch and a way back to the menu', async () => {
    const user = await startSolo()
    await press(user, 'Pause')
    const dialog = screen.getByRole('dialog', { name: 'Paused' })
    const slow = within(dialog).getByRole('button', { name: /Slow motion/ })
    expect(slow).toHaveAttribute('aria-pressed', 'false')
    await user.click(slow)
    expect(slow).toHaveAttribute('aria-pressed', 'true')
    // The controls lock while paused.
    expect(button('Move right')).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Resume' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button('Move right')).not.toBeDisabled()
  })

  it('lets a computer bowl its own turn with the controls locked', async () => {
    const user = userEvent.setup()
    render(Bowling, { props: { rng: still } })
    const seat1 = screen.getByRole('group', { name: 'Seat 1' })
    await user.click(within(seat1).getByRole('button', { name: 'Computer' }))
    await user.click(button('Continue'))
    await user.click(button('Continue'))
    await user.click(button('Step by step'))

    expect(status()).toBe('Computer 1 is lining up (frame 1, ball 1).')
    expect(button('Roll')).toBeDisabled()
    expect(button('Move left')).toBeDisabled()
    // Medium plays the pocket line.
    await waitFor(() =>
      expect(screen.getByText(/^Start: 10 boards right/)).toBeInTheDocument(),
    )
    await waitFor(() => expect(status()).toBe('Computer 1: rolling.'), {
      timeout: 3000,
    })
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await startSolo()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    expect((row as HTMLElement & { inert: boolean }).inert).toBe(true)
  })

  it('shows the pin indicator and the standing line', async () => {
    await startSolo()
    expect(
      screen.getByRole('img', { name: 'Bowling lane' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Standing: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Pins standing: 10')).toBeInTheDocument()
    expect(screen.getByLabelText('Frame: 1/10')).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: 'Frame 1: not bowled' }),
    ).toBeInTheDocument()
  })
})
