import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EightBallPool from './EightBallPool.svelte'

/**
 * The rules and the movement are tested without rendering anything; this
 * covers what only the component knows: the setup flow's break choice, which
 * controls are available when, aiming, and a shot running to its end. jsdom
 * has no layout, so sizing stays in the e2e spec.
 */

/** Makes the coin land on `flip`, so the toss is predictable. */
function coinLands(flip: 'heads' | 'tails') {
  vi.spyOn(Math, 'random').mockReturnValue(flip === 'heads' ? 0.1 : 0.9)
}

/** Walks the setup screens into a hot-seat rack. Player 1 wins the toss. */
async function startHotSeat(choice: 'Break' | 'Let them break' = 'Break') {
  const user = userEvent.setup()
  coinLands('heads')
  render(EightBallPool)
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(
    screen.getByRole('heading', { name: 'Player 1, who breaks?' }),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: choice }))
  return user
}

const status = () => document.querySelector('.status')!.textContent ?? ''
const table = () => screen.getByRole('application')
const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement

describe('EightBallPool', () => {
  beforeEach(() => {
    location.hash = '#/game/8-ball-pool'
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('lets the toss winner break', async () => {
    await startHotSeat('Break')
    expect(status()).toMatch(/^Player 1 to break/)
    // No groups yet, so the tiles count nothing and only mark the turn.
    expect(screen.getByLabelText('Player 1: – open, to play')).toBeTruthy()
    expect(screen.getByLabelText('Player 2: – open')).toBeTruthy()
  })

  it('lets the toss winner hand the break to the other side', async () => {
    await startHotSeat('Let them break')
    expect(status()).toMatch(/^Player 2 to break/)
  })

  it('skips the break choice when the computer wins the toss, and breaks', async () => {
    const user = userEvent.setup()
    coinLands('tails')
    render(EightBallPool)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(status()).toMatch(/^Computer to break/)
    expect(status()).toMatch(/thinking/)
    // During the computer's turn every shot control is unavailable.
    for (const name of [
      'Shoot',
      'Turn aim left',
      'Turn aim right',
      'Place cue ball',
    ]) {
      expect(button(name).disabled).toBe(true)
    }
    expect(
      (screen.getByRole('slider', { name: 'Power' }) as HTMLInputElement)
        .disabled,
    ).toBe(true)
  })

  it('starts the break with the cue ball in hand, behind the head string', async () => {
    await startHotSeat()
    expect(button('Place cue ball')).toHaveAttribute('aria-pressed', 'true')
    expect(button('Move cue ball up').disabled).toBe(false)
    // The pocket buttons wait until someone is on the 8.
    expect(button('Call the top left pocket for the 8').disabled).toBe(true)
  })

  it('refuses a cue ball placed past the head string on the break', async () => {
    await startHotSeat()
    vi.spyOn(table(), 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 57,
      height: 107,
    } as DOMRect)
    // One pixel is one table inch here; the rail is 3.5 wide.
    await fireEvent.pointerDown(table(), { clientX: 28.5, clientY: 40 })
    expect(status()).toMatch(/must go behind the head string/)

    await fireEvent.pointerUp(table())
    await fireEvent.pointerDown(table(), { clientX: 13.5, clientY: 93.5 })
    expect(status()).toMatch(/^Player 1 to break/)
    expect(screen.getByRole('img', { name: 'Cue ball' })).toHaveAttribute(
      'transform',
      'translate(10 90)',
    )
  })

  it('aims, sets the power and shoots from the keyboard', async () => {
    const user = await startHotSeat()
    // Placing is on for the break; switch it off so the arrows aim.
    await user.click(button('Place cue ball'))
    table().focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(table()).toHaveAccessibleName(/Aim 2 degrees, power 50/)
    await user.keyboard('{ArrowUp}')
    expect(table()).toHaveAccessibleName(/power 55/)
    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    expect(table()).toHaveAccessibleName(/Aim 1.9 degrees/)

    await user.keyboard(' ')
    expect(status()).toBe('Balls rolling…')
    expect(button('Shoot').disabled).toBe(true)
  })

  it('turns the aim with the buttons too', async () => {
    const user = await startHotSeat()
    await user.click(button('Turn aim left'))
    expect(table()).toHaveAccessibleName(/Aim 359 degrees/)
  })

  it('aims by dragging on the table, with no hover needed', async () => {
    const user = await startHotSeat()
    await user.click(button('Place cue ball'))
    vi.spyOn(table(), 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 57,
      height: 107,
    } as DOMRect)
    // Straight to the right of the cue ball on the head spot (25, 87.5).
    await fireEvent.pointerDown(table(), { clientX: 40, clientY: 91 })
    expect(table()).toHaveAccessibleName(/Aim 90 degrees/)
    await fireEvent.pointerMove(table(), { clientX: 28.5, clientY: 50 })
    expect(table()).toHaveAccessibleName(/Aim 0 degrees/)
  })

  it('plays a shot to rest and says what happened', async () => {
    await startHotSeat()
    vi.useFakeTimers()
    await fireEvent.click(button('Place cue ball'))
    await fireEvent.click(button('Shoot'))
    expect(status()).toBe('Balls rolling…')
    expect(button('Turn aim left').disabled).toBe(true)

    // Forty seconds of play is the most any shot can take.
    for (let i = 0; i < 50 && status() === 'Balls rolling…'; i++) {
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(status()).not.toBe('Balls rolling…')
    expect(status()).toMatch(/break|shoot|Racked/i)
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
    // Svelte sets `inert` as a property rather than an attribute.
    expect(row.inert).toBe(true)
    const pockets = document.querySelector('.pockets') as HTMLElement
    expect(pockets.inert).toBe(false)
  })

  it('returns through the setup screens with Back', async () => {
    const user = userEvent.setup()
    render(EightBallPool)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('button', { name: 'Player vs Player' }),
    ).toBeInTheDocument()
  })

  it('says plainly that Hard can be beaten', async () => {
    const user = userEvent.setup()
    render(EightBallPool)
    await user.click(screen.getByRole('button', { name: 'Player vs Computer' }))
    expect(button('Hard')).toHaveAccessibleDescription(/beatable/)
  })
})
