import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MiniGolf from './MiniGolf.svelte'

/**
 * The rules are covered without a screen in the other test files; this one
 * checks the layer over them: the setup screens, the controls, the status
 * line and the real-time loop. jsdom has no layout, so sizing stays in the
 * e2e spec. Fake timers drive the animation frames, so a putt plays out in
 * a few lines.
 */

type User = ReturnType<typeof userEvent.setup>

function setupUser(): User {
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

/** One player, quick round: straight onto hole 1 with Player 1 to play. */
async function startSolo(rng: () => number = () => 0.5) {
  const user = setupUser()
  render(MiniGolf, { rng })
  await user.click(screen.getByRole('button', { name: '1 player' }))
  await user.click(screen.getByRole('button', { name: 'Quick round' }))
  await user.click(screen.getByRole('button', { name: 'Tee off' }))
  return user
}

const status = () => document.querySelector('.status')!
/** The stat tiles as they read out, in order. */
const tiles = () =>
  [...document.querySelectorAll('.tile')].map((el) =>
    el.getAttribute('aria-label'),
  )
const ball = () => document.querySelector('circle.ball')!
const course = () => screen.getByRole('application')

/**
 * Lets `seconds` of real time pass through the animation loop, then lets
 * Svelte flush what changed to the page.
 */
async function wait(seconds: number) {
  await vi.advanceTimersByTimeAsync(seconds * 1000)
  await tick()
}

describe('MiniGolf', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    location.hash = '#/game/mini-golf'
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('setup', () => {
    it('walks players, seats, difficulty, course and order', async () => {
      const user = setupUser()
      // 0 draws the order [2, 1] for two seats: Player 2 tees off first.
      render(MiniGolf, { rng: () => 0 })

      await user.click(screen.getByRole('button', { name: '2 players' }))
      expect(screen.getByText('Who plays each seat?')).toBeInTheDocument()
      const seat2 = screen.getByRole('group', { name: 'Player 2' })
      expect(
        seat2.querySelector('[aria-pressed="true"]')?.textContent?.trim(),
      ).toBe('Computer')
      await user.click(screen.getByRole('button', { name: 'Continue' }))

      await user.click(screen.getByRole('button', { name: 'Easy' }))
      await user.click(screen.getByRole('button', { name: 'Full course' }))

      const order = screen.getByRole('list', { name: /Order of play/ })
      expect(order.textContent).toMatch(/Player 2 \(computer\)[\s\S]*Player 1/)

      await user.click(screen.getByRole('button', { name: 'Tee off' }))
      expect(status().textContent).toMatch(
        /Hole 1 of 9, Straight Lane \(par 2\)\. Player 2 \(computer\) to play, stroke 1\./,
      )
    })

    it('skips seats and difficulty for one player', async () => {
      const user = setupUser()
      render(MiniGolf)
      await user.click(screen.getByRole('button', { name: '1 player' }))
      expect(screen.getByText('Choose the course')).toBeInTheDocument()
    })

    it('skips the difficulty when every seat is a person', async () => {
      const user = setupUser()
      render(MiniGolf)
      await user.click(screen.getByRole('button', { name: '2 players' }))
      const seat2 = screen.getByRole('group', { name: 'Player 2' })
      await user.click(
        seat2.querySelector('button:first-child') as HTMLButtonElement,
      )
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      expect(screen.getByText('Choose the course')).toBeInTheDocument()
    })

    it('draws the order afresh after stepping back', async () => {
      const user = setupUser()
      const draws = [0, 0.99]
      render(MiniGolf, { rng: () => draws.shift() ?? 0.5 })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Medium' }))

      await user.click(screen.getByRole('button', { name: 'Quick round' }))
      const first = screen.getByRole('list').textContent
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await user.click(screen.getByRole('button', { name: 'Quick round' }))
      expect(screen.getByRole('list').textContent).not.toBe(first)
    })
  })

  describe('aiming and putting', () => {
    it('turns the aim and changes the power without striking', async () => {
      const user = await startSolo()
      expect(tiles()).toEqual([
        'Hole: 1/3',
        'Stroke: 1, par 2',
        'Aim: 0°',
        'Power: 40%',
      ])

      course().focus()
      await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}')
      await user.keyboard('{ArrowUp}{ArrowUp}')
      expect(tiles().slice(1)).toEqual([
        'Stroke: 1, par 2',
        'Aim: 345°',
        'Power: 50%',
      ])

      await user.click(screen.getByRole('button', { name: 'Aim right' }))
      await user.click(screen.getByRole('button', { name: 'Power down' }))
      expect(tiles().slice(1)).toEqual([
        'Stroke: 1, par 2',
        'Aim: 350°',
        'Power: 45%',
      ])
    })

    it('putts, ignores input while rolling, then offers the next stroke', async () => {
      const user = await startSolo()
      course().focus()
      await user.keyboard(
        '{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}',
      )
      await user.click(screen.getByRole('button', { name: 'Putt' }))
      expect(status().textContent).toBe('Player 1 putts (stroke 1).')

      await wait(0.1)
      // Rolling: the controls are out of reach.
      expect(screen.getByRole('button', { name: 'Putt' })).toBeDisabled()

      await wait(3)
      expect(status().textContent).toMatch(/Player 1 to play, stroke 2\./)
      expect(Number(ball().getAttribute('cy'))).toBeLessThan(82)
    })

    it('cancels a drag shorter than a ball', async () => {
      await startSolo()
      await fireEvent.pointerDown(course(), { clientX: 0, clientY: 0 })
      await fireEvent.pointerUp(course(), { clientX: 0, clientY: 0 })
      expect(status().textContent).toMatch(/^Putt cancelled\./)
      expect(tiles()).toEqual([
        'Hole: 1/3',
        'Stroke: 1, par 2',
        'Aim: 0°',
        'Power: 40%',
      ])
    })

    it('plays a whole hole from the keyboard, announcing a hole in one', async () => {
      const user = await startSolo()
      course().focus()
      // Straight at the cup at 40% drops in from the tee.
      await user.keyboard(' ')
      await wait(3)
      expect(status().textContent).toMatch(
        /^Hole in one! Player 1 holes out in 1, 1 under par\./,
      )
      expect(status().textContent).toMatch(/Hole 2 of 3, Dog-leg/)
      const card = screen.getByRole('table', { name: 'Scorecard' })
      expect(card.textContent).toMatch(/Player 1\s*P1\s*1\s*1/)
    })
  })

  describe('turns and the clock', () => {
    it("ignores a person's controls on a computer's turn", async () => {
      const user = setupUser()
      // Order [2, 1]: the computer, Player 2, tees off first.
      render(MiniGolf, { rng: () => 0 })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Very Easy' }))
      await user.click(screen.getByRole('button', { name: 'Quick round' }))
      await user.click(screen.getByRole('button', { name: 'Tee off' }))

      expect(screen.getByRole('button', { name: 'Putt' })).toBeDisabled()
      const before = tiles()
      course().focus()
      await user.keyboard('{ArrowLeft}{ArrowUp} ')
      expect(tiles()).toEqual(before)
      expect(status().textContent).not.toMatch(/putts/)

      // After its pause, the computer putts on its own.
      await wait(1)
      expect(status().textContent).toMatch(
        /Player 2 \(computer\) putts \(stroke 1\)\./,
      )
    })

    it('freezes everything while paused', async () => {
      const user = await startSolo()
      await user.click(screen.getByRole('button', { name: 'Putt' }))
      await wait(0.1)
      await user.click(screen.getByRole('button', { name: 'Pause' }))
      const at = ball().getAttribute('cy')
      await wait(2)
      expect(ball().getAttribute('cy')).toBe(at)

      await user.click(screen.getByRole('button', { name: 'Resume' }))
      await wait(0.1)
      expect(ball().getAttribute('cy')).not.toBe(at)
    })

    it('pauses itself when the window loses focus', async () => {
      await startSolo()
      window.dispatchEvent(new Event('blur'))
      await vi.waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Resume' }),
        ).toBeInTheDocument(),
      )
    })

    it('plays a round between computers to the end, then again', async () => {
      const user = setupUser()
      render(MiniGolf, { rng: () => 0.3 })
      await user.click(screen.getByRole('button', { name: '2 players' }))
      const seat1 = screen.getByRole('group', { name: 'Player 1' })
      await user.click(
        seat1.querySelector('button:last-child') as HTMLButtonElement,
      )
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.click(screen.getByRole('button', { name: 'Medium' }))
      await user.click(screen.getByRole('button', { name: 'Quick round' }))
      await user.click(screen.getByRole('button', { name: 'Tee off' }))

      // Three holes, two players, at most six strokes each of a few seconds.
      for (let s = 0; s < 120 && !/win/.test(status().textContent ?? ''); s++) {
        await wait(1)
      }
      expect(status().textContent).toMatch(/wins with|share the win/)
      const row = document.querySelector('.endgame') as HTMLElement
      expect(row.inert).toBe(false)
      expect(row).not.toHaveClass('hidden')

      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(status().textContent).toMatch(/^Hole 1 of 3, Straight Lane/)
      expect(row.inert).toBe(true)
      const card = screen.getByRole('table', { name: 'Scorecard' })
      expect(
        [...card.querySelectorAll('tbody tr:not(:first-child) td')].map(
          (td) => td.textContent,
        ),
      ).toEqual(['', '', '', '0', '', '', '', '0'])
    })

    it('keeps the end-of-round buttons mounted but inert while playing', async () => {
      await startSolo()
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
  })
})
