import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Hangman from './Hangman.svelte'
import { deal } from './game'

/**
 * The rules are covered in game.test.ts; this covers what only the screen can
 * get wrong: the two-player hand-over never showing the word, keys and the
 * physical keyboard reaching the same rules, the tally and the role swap.
 * jsdom has no layout, so sizing stays in the e2e spec.
 */

/** `() => 0` flips heads, so Player 1 wins the toss by calling heads. */
const rng = () => 0

/** Each player's points, from their tiles. */
function points(): number[] {
  return [1, 2].map((n) =>
    Number(
      screen
        .getByLabelText(new RegExp(`^Player ${n}: `))
        .getAttribute('aria-label')!
        .match(/: (\d+) point/)![1],
    ),
  )
}

function status() {
  return screen.getByText(/guess a letter|solved it|out of guesses/i)
}

function key(letter: string) {
  return screen.getByRole('button', { name: new RegExp(`^${letter}(,|$)`) })
}

function word() {
  return screen.getByRole('img', { name: /^Word,/ })
}

/** Walks into a hot-seat game where Player 1 sets the first word. */
async function startHotSeat() {
  const user = userEvent.setup()
  render(Hangman, { rng })
  await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
  await user.click(screen.getByRole('button', { name: 'Heads' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Set the first word' }))
  return user
}

async function setWord(
  user: ReturnType<typeof userEvent.setup>,
  text: string,
  category?: string,
) {
  const input = screen.getByLabelText('Secret word')
  await user.clear(input)
  await user.type(input, text)
  if (category) {
    await user.selectOptions(screen.getByLabelText('Category'), category)
  }
  await user.click(screen.getByRole('button', { name: 'Set Word' }))
}

/** Sets `text` and hands over, landing on the guesser's first turn. */
async function startRound(
  user: ReturnType<typeof userEvent.setup>,
  text: string,
  category?: string,
) {
  await setWord(user, text, category)
  await user.click(screen.getByRole('button', { name: 'Ready' }))
}

/** Opens the History section and reads its entries. */
async function entries(
  user: ReturnType<typeof userEvent.setup>,
): Promise<string[]> {
  await user.click(screen.getByRole('button', { name: 'History' }))
  const items = screen.getByRole('log').querySelectorAll('li')
  return [...items].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
}

describe('Hangman', () => {
  beforeEach(() => {
    location.hash = '#/game/hangman'
  })

  describe('two-player setup', () => {
    it('lets the toss winner choose to set or guess', async () => {
      const user = userEvent.setup()
      render(Hangman, { rng })
      await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
      await user.click(screen.getByRole('button', { name: 'Heads' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      expect(
        screen.getByRole('heading', { name: /^Player 1, set the first word/ }),
      ).toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Guess the first word' }),
      )
      // Guessing first makes Player 2 the setter.
      expect(
        screen.getByRole('heading', {
          name: 'Player 2, choose a secret word for Player 1',
        }),
      ).toBeInTheDocument()
    })

    it('names the setter and tells the guesser to look away', async () => {
      await startHotSeat()
      expect(
        screen.getByRole('heading', {
          name: 'Player 1, choose a secret word for Player 2',
        }),
      ).toBeInTheDocument()
      expect(screen.getByText('Player 2, look away!')).toBeInTheDocument()
    })

    it.each([
      ['ox', /3 to 12 letters/],
      ['rhinocerosess', /3 to 12 letters|word list/],
      ['ice cream', /Letters only/],
      ['bananna', /isn't in the word list/],
    ])('refuses %s', async (text, message) => {
      const user = await startHotSeat()
      await setWord(user, text)
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(screen.queryByRole('button', { name: 'Ready' })).toBeNull()
    })

    it('never shows the accepted word on the pass screen', async () => {
      const user = await startHotSeat()
      await setWord(user, 'giraffe', 'Animals')
      expect(
        screen.getByRole('heading', { name: 'Hand the device to Player 2' }),
      ).toBeInTheDocument()
      expect(document.body.textContent).not.toMatch(/giraffe/i)
    })

    it('returns to an empty word entry from the pass screen', async () => {
      const user = await startHotSeat()
      await setWord(user, 'giraffe')
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByLabelText('Secret word')).toHaveValue('')
    })

    it('shows the guesser only blanks and the chosen category', async () => {
      const user = await startHotSeat()
      await startRound(user, 'giraffe', 'Animals')
      expect(screen.getByText('Category: Animals')).toBeInTheDocument()
      expect(word()).toHaveAccessibleName(
        'Word, 7 letters: blank, blank, blank, blank, blank, blank, blank',
      )
      expect(document.body.textContent).not.toMatch(/giraffe/i)
    })

    it('says "No category" when the setter picks none', async () => {
      const user = await startHotSeat()
      await startRound(user, 'cat')
      expect(screen.getByText('No category')).toBeInTheDocument()
    })
  })

  describe('guessing', () => {
    it('fills every blank holding a right letter', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      await user.click(key('A'))
      expect(word()).toHaveAccessibleName(
        'Word, 6 letters: blank, A, blank, A, blank, A',
      )
      expect(status()).toHaveTextContent('6 wrong guesses left')
    })

    it('draws one part and counts one miss per wrong letter', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      await user.click(key('E'))
      expect(
        screen.getByRole('img', { name: 'Drawing: 1 of 6 parts' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Wrong guesses: E')).toBeInTheDocument()
      expect(screen.getByLabelText('Wrong: 1 of 6')).toBeInTheDocument()
      expect(status()).toHaveTextContent(
        'Player 2, guess a letter — 5 wrong guesses left.',
      )
    })

    it('ignores a used letter', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      await user.click(key('E'))
      await user.click(key('E'))
      expect(status()).toHaveTextContent('5 wrong guesses left')
      expect(key('E')).toHaveAttribute('aria-disabled', 'true')
    })

    it('guesses from the physical keyboard, either case, ignoring non-letters', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      // Not Space or Enter: those press whichever key has focus.
      await user.keyboard('b1-.N')
      expect(word()).toHaveAccessibleName(
        'Word, 6 letters: B, blank, N, blank, N, blank',
      )
      expect(status()).toHaveTextContent('6 wrong guesses left')
    })

    it('says whether each used key is in the word', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      await user.keyboard('ae')
      expect(key('A')).toHaveAccessibleName('A, in the word')
      expect(key('E')).toHaveAccessibleName('E, not in the word')
      expect(key('B')).toHaveAccessibleName('B')
      expect(
        screen.getAllByRole('button', { name: /^[A-Z](,|$)/ }),
      ).toHaveLength(26)
    })

    it('uses the singular with one wrong guess left', async () => {
      const user = await startHotSeat()
      await startRound(user, 'banana')
      await user.keyboard('qxzjk')
      expect(status()).toHaveTextContent('— 1 wrong guess left.')
    })
  })

  describe('round end', () => {
    it('gives the guesser the point for a solved word', async () => {
      const user = await startHotSeat()
      await startRound(user, 'cat')
      await user.keyboard('qxzjkcat')
      expect(status()).toHaveTextContent(
        'Player 2 solved it! The word was CAT. Point to Player 2.',
      )
      expect(points()).toEqual([0, 1])
    })

    it('gives the setter the point and shows the missed letters on a loss', async () => {
      const user = await startHotSeat()
      await startRound(user, 'cat')
      await user.keyboard('aqxzjkw')
      expect(status()).toHaveTextContent(
        'Player 2 is out of guesses. The word was CAT. Point to Player 1.',
      )
      expect(word()).toHaveAccessibleName(
        'Word, 3 letters: C, missed, A, T, missed',
      )
      expect(
        screen.getByRole('img', { name: 'Drawing: 6 of 6 parts' }),
      ).toBeInTheDocument()
      expect(points()).toEqual([1, 0])

      // Nothing more is accepted once the round is over.
      await user.keyboard('ct')
      expect(word()).toHaveAccessibleName(
        'Word, 3 letters: C, missed, A, T, missed',
      )
      expect(points()).toEqual([1, 0])
    })

    it('swaps who sets on Play Again, keeping the tally', async () => {
      const user = await startHotSeat()
      await startRound(user, 'cat')
      await user.keyboard('cat')
      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      expect(
        screen.getByRole('heading', {
          name: 'Player 2, choose a secret word for Player 1',
        }),
      ).toBeInTheDocument()
      await startRound(user, 'dog')
      expect(points()).toEqual([0, 1])
      expect(status()).toHaveTextContent('Player 1, guess a letter')
    })

    it('keeps the endgame buttons mounted but inert while playing', async () => {
      const user = await startHotSeat()
      await startRound(user, 'cat')
      const playAgain = screen.getByRole('button', {
        name: 'Play Again',
        hidden: true,
      })
      const row = playAgain.closest('.endgame') as HTMLElement
      expect(row).toHaveClass('hidden')
      // Svelte sets `inert` as a DOM property rather than an attribute.
      expect(row.inert).toBe(true)

      await user.keyboard('cat')
      expect(row).not.toHaveClass('hidden')
      expect(row.inert).toBe(false)
    })
  })

  describe('playing alone', () => {
    async function startSolo(level: string) {
      const user = userEvent.setup()
      render(Hangman, { rng })
      await user.click(
        screen.getByRole('button', { name: 'Player vs Computer' }),
      )
      await user.click(screen.getByRole('button', { name: level }))
      return user
    }

    it('skips the toss and deals a word at the chosen level', async () => {
      await startSolo('Hard')
      const expected = deal([], 'hard', rng).entry
      expect(word()).toHaveAccessibleName(
        new RegExp(`^Word, ${expected.word.length} letters:`),
      )
      expect(
        screen.getByText(`Category: ${expected.category}`),
      ).toBeInTheDocument()
      expect(status()).toHaveTextContent(
        'Guess a letter — 6 wrong guesses left.',
      )
      expect(screen.getByLabelText('Solved: 0 of 0')).toBeInTheDocument()
    })

    it('counts the round, then deals a fresh word on Play Again', async () => {
      const user = await startSolo('Medium')
      const first = deal([], 'medium', rng)
      await user.keyboard(first.entry.word)
      expect(status()).toHaveTextContent(
        `You solved it! The word was ${first.entry.word}.`,
      )
      expect(screen.getByLabelText('Solved: 1 of 1')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Play Again' }))
      const second = deal(first.bag, 'medium', rng).entry
      expect(word()).toHaveAccessibleName(
        new RegExp(`^Word, ${second.word.length} letters: blank`),
      )
      expect(
        screen.getByRole('img', { name: 'Drawing: 0 of 6 parts' }),
      ).toBeInTheDocument()
      expect(key('A')).toHaveAccessibleName('A')
      expect(screen.getByLabelText('Solved: 1 of 1')).toBeInTheDocument()
    })
  })

  it('logs guesses, and the word only once the round is over', async () => {
    const user = await startHotSeat()
    await startRound(user, 'cat')
    await user.keyboard('zzca')
    const log = await entries(user)
    expect(log).toEqual([
      'New game',
      'Player 1 set the word',
      'Player 2: Z: not in the word',
      'Player 2: C: 1 letter filled in',
      'Player 2: A: 1 letter filled in',
    ])
    await user.keyboard('t')
    const results = screen.getByRole('log').querySelectorAll('.result')
    expect(results).toHaveLength(1)
    expect(results[0]).toHaveTextContent('The word was CAT')
  })
})
