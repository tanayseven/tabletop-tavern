import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { dealFrom, type Game, type Passes } from './game'
import { clean, CLEAR_ALL_BUT_TOP, hopeless, oneHope } from './fixtures'
import PyramidSolitaire from './PyramidSolitaire.svelte'

/**
 * The rules and the click handling are covered without rendering in
 * `game.test.ts` and `table.test.ts`. What is left for here is the wiring:
 * that each card is a control with the right name, that clicks reach the
 * right handler, and what the screen says. jsdom has no layout, so sizing
 * stays in the e2e spec.
 */

function startWith(game: Game) {
  const user = userEvent.setup()
  render(PyramidSolitaire, { start: game })
  return user
}

const cleanGame = (passes: Passes = 'standard') => dealFrom(clean(), passes)

const status = () => document.querySelector('.status')!.textContent!.trim()
const card = (name: string | RegExp) => screen.getByRole('button', { name })
const stock = () => card(/^Stock/)
const endgame = () => document.querySelector<HTMLElement>('.endgame')!

/** Clicks pyramid positions by their accessible names' row and card. */
function at(row: number, n: number) {
  return card(new RegExp(`, row ${row} card ${n}, `))
}

describe('PyramidSolitaire', () => {
  beforeEach(() => {
    location.hash = '#/game/pyramid-solitaire'
  })

  it('offers the three pass levels, each named without its blurb', () => {
    render(PyramidSolitaire)
    expect(
      screen.getByRole('heading', { name: 'Choose the passes' }),
    ).toBeInTheDocument()
    expect(card('Relaxed')).toHaveAccessibleDescription(/as often as you like/)
    expect(card('Standard')).toHaveAccessibleDescription(/your last choice/)
    expect(card('Strict')).toHaveAccessibleDescription(/One pass only/)
    expect(card('Back')).toBeVisible()
  })

  it('deals a numbered game of 28 cards with 24 in the stock', async () => {
    const user = userEvent.setup()
    render(PyramidSolitaire, { rng: () => 0.5 })
    await user.click(card('Strict'))

    const table = screen.getByRole('group', { name: 'Pyramid Solitaire table' })
    expect(table.querySelectorAll('.pyramid button')).toHaveLength(28)
    expect(stock()).toHaveAccessibleName('Stock, 24 cards. Turn the top card')
    expect(screen.getByRole('img', { name: 'Waste, empty' })).toBeVisible()
    expect(screen.getByLabelText('Deal: 500000')).toBeVisible()
    expect(screen.getByLabelText('Pass: 1 of 1')).toBeVisible()
    expect(screen.getByLabelText('Cards left: 28')).toBeVisible()
    expect(status()).toBe(
      'Pick two cards that add up to 13, or a King on its own.',
    )
  })

  it('remembers the last passes chosen for next time', async () => {
    const user = userEvent.setup()
    const first = render(PyramidSolitaire)
    await user.click(card('Relaxed'))
    first.unmount()

    render(PyramidSolitaire)
    expect(card('Relaxed')).toHaveAccessibleDescription(/your last choice/)
    expect(card('Standard')).not.toHaveAccessibleDescription(/last choice/)
  })

  it('announces each card with its rank, suit, place and whether it is free', () => {
    startWith(cleanGame())
    expect(at(7, 1)).toHaveAccessibleName(
      'Ace of spades, row 7 card 1, available',
    )
    expect(at(6, 1)).toHaveAccessibleName('4 of hearts, row 6 card 1, covered')
    expect(at(6, 1)).toHaveAttribute('aria-disabled', 'true')
  })

  it('shows every suit as a symbol beside the rank', () => {
    startWith(cleanGame())
    expect(at(7, 1).querySelector('.index')!.textContent).toBe('A♠')
    expect(at(7, 5).querySelector('.index')!.textContent).toBe('3♥')
  })

  it('selects a card, names it on the status line and ticks it', async () => {
    const user = startWith(cleanGame())
    await user.click(at(7, 3)) // 2♠
    expect(status()).toBe(
      '2♠ selected — pick a card that makes 13 with it (a J).',
    )
    expect(at(7, 3)).toHaveAccessibleName(/, selected$/)
    expect(at(7, 3).querySelector('.tick')).not.toBeNull()
  })

  it('removes a pair, leaving a gap where it was', async () => {
    const user = startWith(cleanGame())
    await user.click(at(7, 1))
    await user.click(at(7, 2))
    expect(status()).toBe('Removed the A♠ and the Q♠.')
    expect(screen.queryByRole('button', { name: /^Ace of spades/ })).toBeNull()
    expect(screen.getByLabelText('Cards left: 26')).toBeVisible()
    // The 4♥ above them is free now, and keeps its place in the grid.
    expect(at(6, 1)).toHaveAccessibleName(/, available$/)
    expect(at(6, 1).style.gridColumn).toBe('2 / span 2')
    expect(at(6, 1).style.gridRow).toBe('6 / span 2')
  })

  it('refuses a covered card and keeps the selection', async () => {
    const user = startWith(cleanGame())
    await user.click(at(7, 1))
    await user.click(at(6, 2)) // 9♥, covered
    expect(status()).toBe(
      'The 9♥ is covered — remove both cards on top of it first.',
    )
    expect(at(7, 1)).toHaveAccessibleName(/, selected$/)
  })

  it('turns the stock and pairs the waste card', async () => {
    const user = startWith(cleanGame())
    await user.click(stock())
    expect(status()).toBe('Turned the 10♦ onto the waste.')
    expect(card(/^Waste: 10 of diamonds, available/)).toBeVisible()
    await user.click(card(/^Waste/))
    await user.click(at(7, 5)) // 3♥
    expect(screen.getByRole('img', { name: 'Waste, empty' })).toBeVisible()
    expect(screen.getByLabelText('Cards left: 27')).toBeVisible()
  })

  it('works from the keyboard alone', async () => {
    const user = startWith(cleanGame())
    at(7, 7).focus() // K♣
    await user.keyboard('{Enter}')
    expect(status()).toBe('Removed the K♣ on its own.')
    // The pressed card has gone; focus stays on the table, not the page.
    expect(document.activeElement).toHaveAccessibleName(/, available$/)
    stock().focus()
    await user.keyboard(' ')
    expect(status()).toBe('Turned the 10♦ onto the waste.')
  })

  it('undoes a removal and a turn of the stock', async () => {
    const user = startWith(cleanGame())
    const undoButton = card('Undo')
    expect(undoButton).toBeDisabled()
    await user.click(at(7, 1))
    await user.click(at(7, 2))
    await user.click(stock())
    await user.click(undoButton)
    expect(screen.getByRole('img', { name: 'Waste, empty' })).toBeVisible()
    await user.click(undoButton)
    expect(at(7, 1)).toHaveAccessibleName(/^Ace of spades/)
    expect(screen.getByLabelText('Cards left: 28')).toBeVisible()
    expect(undoButton).toBeDisabled()
  })

  it('hides the end-of-game row during play and shows it on a win', async () => {
    const user = startWith(cleanGame())
    expect(endgame()).toHaveClass('hidden')
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(endgame().inert).toBe(true)

    const positions = [...CLEAR_ALL_BUT_TOP, 0]
    for (const p of positions) {
      const button = document.querySelector<HTMLButtonElement>(
        `[data-position="${p}"]`,
      )!
      await user.click(button)
    }
    expect(status()).toBe(
      'Pyramid cleared — you win! 24 cards left in the stock and waste.',
    )
    expect(endgame()).not.toHaveClass('hidden')
    expect(endgame().inert).toBe(false)
    expect(card('Undo')).toBeDisabled()

    // The table is frozen.
    await user.click(stock())
    expect(stock()).toHaveAccessibleName(/^Stock, 24 cards/)
  })

  it('ends a hopeless deal at once, with Undo greyed out', () => {
    startWith(dealFrom(hopeless(), 'relaxed'))
    expect(status()).toBe(
      "No moves left — 28 pyramid cards can't be removed. You lose.",
    )
    expect(endgame()).not.toHaveClass('hidden')
    expect(card('Undo')).toBeDisabled()
  })

  it('returns a lost game to play on Undo', async () => {
    const user = startWith(dealFrom(oneHope(), 'strict'))
    await user.click(stock())
    await user.click(card(/^Waste: Jack of clubs/))
    await user.click(at(7, 5)) // 2♠
    expect(status()).toMatch(/^No moves left — 27 pyramid cards/)
    expect(endgame()).not.toHaveClass('hidden')

    await user.click(card('Undo'))
    expect(status()).toBe('Undone.')
    expect(endgame()).toHaveClass('hidden')
  })

  it('replays the same deal from the start', async () => {
    const user = startWith(dealFrom(oneHope(), 'strict'))
    await user.click(stock())
    await user.click(card(/^Waste/))
    await user.click(at(7, 5))
    await user.click(card('Replay This Deal'))
    expect(screen.getByLabelText('Cards left: 28')).toBeVisible()
    expect(stock()).toHaveAccessibleName(/^Stock, 24 cards/)
    expect(endgame()).toHaveClass('hidden')
  })

  it('deals a fresh game with the same passes on New Deal', async () => {
    const user = userEvent.setup()
    let n = 0
    render(PyramidSolitaire, { rng: () => [0.1, 0.2][n++ % 2] })
    await user.click(card('Strict'))
    expect(screen.getByLabelText('Deal: 100000')).toBeVisible()
    await user.click(card('New Deal'))
    expect(screen.getByLabelText('Deal: 200000')).toBeVisible()
    expect(screen.getByLabelText('Pass: 1 of 1')).toBeVisible()
  })
})
