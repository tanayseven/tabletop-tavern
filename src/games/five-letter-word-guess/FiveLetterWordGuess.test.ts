import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import FiveLetterWordGuess from './FiveLetterWordGuess.svelte'
import { ANSWERS } from './words'

/**
 * The rules are covered by game.test.ts; this covers what only the screen can
 * get wrong -- both keyboards feeding the same row, the status line, the
 * labels and the end-of-puzzle buttons. jsdom has no layout, so everything
 * about sizing stays in the e2e spec.
 *
 * `() => 0` always picks the first answer, and the first one that isn't the
 * last answer on Play Again.
 */
const FIRST = ANSWERS[0]
const SECOND = ANSWERS[1]

async function startPuzzle(rules: 'Standard' | 'Strict' = 'Standard') {
  const user = userEvent.setup()
  render(FiveLetterWordGuess, { rng: () => 0 })
  await user.click(screen.getByRole('button', { name: rules }))
  return user
}

function status() {
  return document.querySelector('.status') as HTMLElement
}

function tiles(): HTMLElement[] {
  const grid = screen.getByRole('group', { name: 'Guesses' })
  return within(grid).getAllByRole('img')
}

function key(name: string | RegExp) {
  return within(screen.getByRole('group', { name: 'Keyboard' })).getByRole(
    'button',
    { name },
  )
}

/** The history so far; every line once, whatever was pressed after the end. */
async function history(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'History' }))
  return [...screen.getByRole('log').querySelectorAll('li')].map((li) =>
    li.textContent?.trim(),
  )
}

describe('FiveLetterWordGuess', () => {
  beforeEach(() => {
    location.hash = '#/game/five-letter-word-guess'
  })

  it('starts at the rules choice, with a way back to the menu', () => {
    render(FiveLetterWordGuess, { rng: () => 0 })
    expect(screen.getByRole('button', { name: 'Standard' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Strict' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Guesses' })).toBeNull()
  })

  it('lays out six rows of five tiles and a full keyboard', async () => {
    await startPuzzle()
    expect(tiles()).toHaveLength(30)
    const keys = within(
      screen.getByRole('group', { name: 'Keyboard' }),
    ).getAllByRole('button')
    expect(keys).toHaveLength(28)
    expect(status()).toHaveTextContent('Guess 1 of 6. Type a five-letter word.')
    expect(screen.getByLabelText('Guess: 1 of 6')).toBeInTheDocument()
  })

  it('types the same from the physical and on-screen keyboards', async () => {
    const user = await startPuzzle()
    await user.keyboard('ab')
    await user.click(key('O'))
    await user.keyboard('1 -')
    expect(tiles()[0]).toHaveAccessibleName(
      'Row 1, letter 1: A, not yet checked',
    )
    expect(tiles()[2]).toHaveAccessibleName(
      'Row 1, letter 3: O, not yet checked',
    )
    expect(tiles()[3]).toHaveAccessibleName('Row 1, letter 4: empty')

    await user.click(key('Back'))
    expect(tiles()[2]).toHaveAccessibleName('Row 1, letter 3: empty')
    await user.keyboard('{Backspace}')
    expect(tiles()[1]).toHaveAccessibleName('Row 1, letter 2: empty')
  })

  it('submits with a physical Enter after clicking an on-screen key', async () => {
    const user = await startPuzzle()
    await user.keyboard('plan')
    await user.click(key('T'))
    await user.keyboard('{Enter}')
    expect(status()).toHaveTextContent(/^PLANT: P not in the word/)
    expect(status()).toHaveTextContent(/Guess 2 of 6\.$/)
    expect(screen.getByLabelText('Guess: 2 of 6')).toBeInTheDocument()
  })

  it('refuses a short row and an unknown word without using a guess', async () => {
    const user = await startPuzzle()
    await user.keyboard('pla{Enter}')
    expect(status()).toHaveTextContent(
      'Not enough letters. Still guess 1 of 6.',
    )

    await user.keyboard('zz')
    await user.click(key('Enter'))
    expect(status()).toHaveTextContent(
      'PLAZZ is not in the word list. Still guess 1 of 6.',
    )
    // The row keeps its letters so the player can correct them.
    expect(tiles()[4]).toHaveAccessibleName(
      'Row 1, letter 5: Z, not yet checked',
    )
  })

  it('announces the same refusal again on a second Enter', async () => {
    const user = await startPuzzle()
    await user.keyboard('pla{Enter}')
    const refusal = 'Not enough letters. Still guess 1 of 6.'
    expect(status()).toHaveTextContent(refusal)

    // Blanked for a moment, so the live region changes and is read again.
    await user.keyboard('{Enter}')
    expect(status()).toHaveTextContent(/^$/)
    await waitFor(() => expect(status()).toHaveTextContent(refusal))
  })

  it('marks tiles and keys with a result and a symbol', async () => {
    const user = await startPuzzle()
    // Against ABOUT: S, H absent; O, U, T right.
    await user.keyboard('shout{Enter}')
    expect(tiles()[0]).toHaveAccessibleName(
      'Row 1, letter 1: S, not in the word',
    )
    expect(tiles()[2]).toHaveAccessibleName('Row 1, letter 3: O, right place')
    expect(tiles()[2]).toHaveTextContent('✓')
    expect(tiles()[0]).toHaveTextContent('×')
    expect(key('O, right place')).toHaveTextContent('✓')
    expect(key('S, not in the word')).toBeEnabled()
  })

  it('refuses a guess that ignores a finding under Strict rules', async () => {
    const user = await startPuzzle('Strict')
    await user.keyboard('shout{Enter}')
    await user.keyboard('blast{Enter}')
    expect(status()).toHaveTextContent(
      'Strict rules: the third letter must be O. Still guess 2 of 6.',
    )
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    await startPuzzle()
    const playAgain = screen.getByRole('button', {
      name: 'Play Again',
      hidden: true,
    })
    const row = playAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('ends on a solve, ignores typing, and Play Again keeps the rules', async () => {
    const user = await startPuzzle('Strict')
    await user.keyboard(`${FIRST}{Enter}`)
    expect(status()).toHaveTextContent(
      `Solved in 1 of 6! The word was ${FIRST.toUpperCase()}.`,
    )
    const row = document.querySelector('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)

    // Typing after the end does nothing.
    await user.click(key(/^Q/))
    expect(tiles()[5]).toHaveAccessibleName('Row 2, letter 1: empty')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(tiles()[0]).toHaveAccessibleName('Row 1, letter 1: empty')
    expect(key('A')).toBeInTheDocument()
    expect(status()).toHaveTextContent('Guess 1 of 6.')

    // Still Strict, and a new answer: the old one is now just a wrong guess
    // whose found letters Strict then insists on.
    await user.keyboard(`${FIRST}{Enter}`)
    expect(status()).not.toHaveTextContent(/Solved/)
    await user.keyboard(`${SECOND}{Enter}`)
    expect(status()).toHaveTextContent(
      `Solved in 2 of 6! The word was ${SECOND.toUpperCase()}.`,
    )
  })

  it('shows the answer after six wrong guesses', async () => {
    const user = await startPuzzle()
    for (let i = 0; i < 6; i++) await user.keyboard('choir{Enter}')
    expect(status()).toHaveTextContent(
      `Out of guesses. The word was ${FIRST.toUpperCase()}.`,
    )

    const lines = await history(user)
    expect(lines).toHaveLength(8)
    expect(lines[6]).toMatch(/^CHOIR: /)
    expect(lines[7]).toBe(status().textContent?.trim())
  })
})
