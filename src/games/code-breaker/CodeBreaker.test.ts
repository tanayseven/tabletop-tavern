import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { PRESETS, randomCode, type Code } from './code'
import CodeBreaker from './CodeBreaker.svelte'
import { seededLcg } from '../shared/testing'

/**
 * The rules are covered in code.test.ts and game.test.ts. This covers what
 * only the screen can get wrong: the palette, slots and keys driving the row
 * being entered, the labels each row carries, the code staying hidden until
 * the end, and the input rows giving way to the end-of-game buttons. jsdom
 * has no layout, so sizing stays in the e2e spec.
 */

const SEED = 2024

/** The codes the component will deal from `seededLcg(SEED)`, in order. */
function expectedCodes(level: keyof typeof PRESETS, n: number): Code[] {
  const rng = seededLcg(SEED)
  return Array.from({ length: n }, () => randomCode(PRESETS[level], rng))
}

async function start(level: 'Easy' | 'Medium' | 'Hard' = 'Medium') {
  const user = userEvent.setup()
  render(CodeBreaker, { rng: seededLcg(SEED) })
  await user.click(screen.getByRole('button', { name: level }))
  return user
}

function board() {
  return screen.getByRole('group', { name: 'Code Breaker board' })
}

function status() {
  return document.querySelector('.status')?.textContent ?? ''
}

function palette() {
  return screen.getByRole('group', { name: 'Colours' })
}

function current() {
  return screen.getByRole('group', { name: /being entered$/ })
}

function slots(): HTMLButtonElement[] {
  return within(current()).getAllByRole('button') as HTMLButtonElement[]
}

function slotValues(): (number | null)[] {
  return slots().map((s) =>
    s.textContent?.trim() ? Number(s.textContent) : null,
  )
}

function submitButton() {
  return screen.getByRole('button', { name: 'Submit' })
}

async function enter(user: ReturnType<typeof userEvent.setup>, code: Code) {
  for (const c of code) {
    await user.click(
      within(palette()).getByRole('button', { name: `Colour ${c}` }),
    )
  }
}

/** A guess that is certainly not `code`: shift every peg by one colour. */
function wrongGuess(code: Code, colours: number): Code {
  return code.map((c) => (c % colours) + 1)
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('CodeBreaker', () => {
  beforeEach(() => {
    location.hash = '#/game/code-breaker'
  })

  it('starts at the difficulty choice, each with its description', () => {
    render(CodeBreaker)
    const easy = screen.getByRole('button', { name: 'Easy' })
    expect(easy).toHaveAccessibleDescription(/4 pegs, 6 colours, no repeats/)
    expect(screen.getByRole('button', { name: 'Hard' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  it('starts a game with the code hidden and every row empty', async () => {
    await start()
    expect(status()).toBe('Guess 1 of 10 — 4 slots to fill')
    expect(screen.getByLabelText('Guess: 1 of 10')).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: 'The code, hidden' }).textContent,
    ).not.toMatch(/\d/)
    expect(
      screen.getAllByRole('group', { name: /^Guess \d+: not used$/ }),
    ).toHaveLength(9)
    expect(slotValues()).toEqual([null, null, null, null])
    expect(within(palette()).getAllByRole('button')).toHaveLength(6)
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true')
  })

  it('draws five slots, eight colours and twelve rows on Hard', async () => {
    await start('Hard')
    expect(status()).toBe('Guess 1 of 12 — 5 slots to fill')
    expect(slots()).toHaveLength(5)
    expect(within(palette()).getAllByRole('button')).toHaveLength(8)
    expect(
      screen.getAllByRole('group', { name: /^Guess \d+: not used$/ }),
    ).toHaveLength(11)
  })

  it('fills the leftmost empty slot, and empties a pressed slot', async () => {
    const user = await start()
    await enter(user, [3, 4, 6, 1])
    expect(slotValues()).toEqual([3, 4, 6, 1])
    expect(status()).toBe('Guess 1 of 10 — ready to submit')

    await user.click(slots()[1])
    expect(slotValues()).toEqual([3, null, 6, 1])
    expect(status()).toBe('Guess 1 of 10 — 1 slot to fill')
    expect(submitButton()).toHaveAttribute('aria-disabled', 'true')

    await enter(user, [5])
    expect(slotValues()).toEqual([3, 5, 6, 1])
  })

  it('ignores colours once the row is full', async () => {
    const user = await start()
    await enter(user, [6, 5, 6, 5, 1])
    expect(slotValues()).toEqual([6, 5, 6, 5])
  })

  it('deletes the rightmost filled slot, then does nothing', async () => {
    const user = await start()
    await enter(user, [3, 6])
    const del = screen.getByRole('button', { name: 'Delete' })
    await user.click(del)
    expect(slotValues()).toEqual([3, null, null, null])
    await user.click(del)
    await user.click(del)
    expect(slotValues()).toEqual([null, null, null, null])
    expect(status()).toBe('Guess 1 of 10 — 4 slots to fill')
  })

  it('does nothing on Submit until the row is full', async () => {
    const user = await start()
    await enter(user, [1, 2, 3])
    await user.click(submitButton())
    expect(status()).toBe('Guess 1 of 10 — 1 slot to fill')

    await enter(user, [6])
    expect(submitButton()).toHaveAttribute('aria-disabled', 'false')
    await user.click(submitButton())
    expect(status()).toMatch(/^Guess 2 of 10/)
    expect(screen.getByLabelText('Guess: 2 of 10')).toBeInTheDocument()
  })

  it('fixes a submitted guess with its feedback, read as text', async () => {
    const user = await start()
    const [code] = expectedCodes('medium', 1)
    const guess = wrongGuess(code, 6)
    await enter(user, guess)
    await user.click(submitButton())

    const row = screen.getByRole('group', {
      name: new RegExp(`^Guess 1: ${guess.join(' ')} — \\d right place`),
    })
    // Submitted rows hold no buttons, so nothing in them can be changed.
    expect(within(row).queryAllByRole('button')).toHaveLength(0)
    // Every peg shows its number, and feedback is drawn as marks by shape.
    expect(row.textContent?.replace(/\s/g, '')).toContain(guess.join(''))
    expect(row.querySelectorAll('.mark')).toHaveLength(4)
    expect(current()).toHaveAccessibleName('Guess 2, being entered')
  })

  it('plays from the keyboard: number keys, Backspace and Enter', async () => {
    const user = await start()
    await user.keyboard('1235')
    expect(slotValues()).toEqual([1, 2, 3, 5])
    await user.keyboard('{Backspace}')
    expect(slotValues()).toEqual([1, 2, 3, null])
    // Keys for colours this preset doesn't have press nothing.
    await user.keyboard('7')
    expect(slotValues()).toEqual([1, 2, 3, null])
    await user.keyboard('6')
    board().focus()
    await user.keyboard('{Enter}')
    expect(status()).toMatch(/^Guess 2 of 10/)
  })

  it('wins by cracking the code, and reveals it', async () => {
    const user = await start()
    const [code] = expectedCodes('medium', 1)
    await enter(user, code)
    await user.click(submitButton())

    expect(status()).toBe('Code cracked in 1 guess!')
    expect(screen.getByLabelText('Guess: 1 of 10')).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: `The code: ${code.join(' ')}` }),
    ).toBeInTheDocument()
  })

  it('loses on a wrong last guess and reveals the code', async () => {
    const user = await start()
    const [code] = expectedCodes('medium', 1)
    for (let n = 0; n < 10; n++) {
      await enter(user, wrongGuess(code, 6))
      await user.click(submitButton())
    }
    expect(status()).toBe(`Out of guesses — the code was ${code.join(' ')}.`)
    expect(
      screen.getByRole('group', { name: `The code: ${code.join(' ')}` }),
    ).toBeInTheDocument()
    // Nothing more can be entered.
    expect(screen.queryByRole('group', { name: /being entered$/ })).toBeNull()
  })

  it('swaps the input rows for the end-of-game buttons, both always mounted', async () => {
    const user = await start()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    const endgame = playAgain.closest('.endgame') as HTMLElement
    const input = palette().closest('.input') as HTMLElement
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(endgame.inert).toBe(true)
    expect(endgame).toHaveClass('hidden')
    expect(input.inert).toBe(false)

    const [code] = expectedCodes('medium', 1)
    await enter(user, code)
    await user.click(submitButton())

    expect(endgame.inert).toBe(false)
    expect(endgame).not.toHaveClass('hidden')
    expect(input.inert).toBe(true)
    expect(input).toHaveClass('hidden')
  })

  it('ignores keys once the game ends', async () => {
    const user = await start()
    const [code] = expectedCodes('medium', 1)
    await enter(user, code)
    await user.click(submitButton())
    await user.keyboard('1')
    expect(status()).toBe('Code cracked in 1 guess!')
  })

  it('deals a new code at the same difficulty on Play Again', async () => {
    const user = await start('Hard')
    const [first, second] = expectedCodes('hard', 2)
    await enter(user, first)
    await user.click(submitButton())
    await user.click(screen.getByRole('button', { name: 'Play Again' }))

    expect(status()).toBe('Guess 1 of 12 — 5 slots to fill')
    await enter(user, second)
    await user.click(submitButton())
    expect(status()).toBe('Code cracked in 1 guess!')

    const line = (code: Code) =>
      `${code.join(' ')}: 5 right place, 0 wrong place`
    expect(await history(user)).toEqual([
      'New game',
      line(first),
      'Code cracked in 1 guess!',
      'New game',
      line(second),
      'Code cracked in 1 guess!',
    ])
  })
})
