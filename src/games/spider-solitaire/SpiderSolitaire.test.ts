import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fillerRow, fullRun, layout } from './fixtures'
import { seededLcg } from '../shared/testing'
import type { Game } from './game'
import { forgetSuits } from './session'
import SpiderSolitaire from './SpiderSolitaire.svelte'

/**
 * The rules and the click handling are covered without rendering in
 * `game.test.ts` and `table.test.ts`. What is left for here is the wiring:
 * that each thing on the table is a control with the right name, that clicks
 * reach the right handler, and what the screen says. jsdom has no layout, so
 * sizing stays in the e2e spec.
 */

function startWith(game: Game) {
  const user = userEvent.setup()
  render(SpiderSolitaire, { start: game })
  return user
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const status = () => document.querySelector('.status')!.textContent!.trim()
const moves = () =>
  screen.getByLabelText(/^Moves: \d+$/).getAttribute('aria-label')
const runs = () =>
  screen.getByLabelText(/^Runs: \d+ of 8$/).getAttribute('aria-label')

function column(n: number) {
  return screen.getByRole('group', { name: `Column ${n}` })
}

function cardsIn(n: number): HTMLButtonElement[] {
  return within(column(n)).getAllByRole('button')
}

function endgame(): HTMLElement {
  return screen.getByRole('button', { name: 'Deal Again', hidden: true })
    .parentElement!
}

describe('SpiderSolitaire', () => {
  beforeEach(() => {
    location.hash = '#/game/spider-solitaire'
    forgetSuits()
  })

  it('offers the three suit choices, each named without its blurb', () => {
    render(SpiderSolitaire)
    expect(
      screen.getByRole('heading', { name: 'Choose the suits' }),
    ).toBeInTheDocument()
    expect(button('One suit')).toHaveAccessibleDescription(/All spades/)
    expect(button('Two suits')).toBeVisible()
    expect(button('Four suits')).toBeVisible()
    expect(button('Back')).toBeVisible()
  })

  it('defaults to One suit, and remembers the last choice for the session', async () => {
    const user = userEvent.setup()
    const first = render(SpiderSolitaire, { rng: seededLcg(1) })
    expect(button('One suit')).toHaveFocus()
    await user.click(button('Four suits'))
    first.unmount()

    render(SpiderSolitaire, { rng: seededLcg(1) })
    expect(button('Four suits')).toHaveFocus()
  })

  it('deals 54 cards into ten columns, only the last of each face up', async () => {
    const user = userEvent.setup()
    render(SpiderSolitaire, { rng: seededLcg(3) })
    await user.click(button('Two suits'))

    for (let n = 1; n <= 10; n++) {
      const cards = cardsIn(n)
      expect(cards).toHaveLength(n <= 4 ? 6 : 5)
      cards.slice(0, -1).forEach((card) => {
        expect(card).toHaveAccessibleName(`Face-down card, column ${n}`)
      })
      expect(cards.at(-1)).toHaveAccessibleName(
        new RegExp(`^\\w+ of (spades|hearts), column ${n}$`),
      )
    }
    expect(button('Stock, 5 deals left')).toBeVisible()
    expect(moves()).toBe('Moves: 0')
    expect(runs()).toBe('Runs: 0 of 8')
    expect(button('Undo')).toBeDisabled()
  })

  it('deals only spades with one suit', async () => {
    const user = userEvent.setup()
    render(SpiderSolitaire, { rng: seededLcg(4) })
    await user.click(button('One suit'))
    const table = screen.getByRole('group', { name: 'Spider Solitaire table' })
    const faces = within(table)
      .getAllByRole('button', { name: / of / })
      .map((card) => card.getAttribute('aria-label'))
    expect(faces.length).toBeGreaterThan(0)
    expect(faces.every((name) => name!.includes('of spades'))).toBe(true)
  })

  it('deals a fresh game with New Deal, keeping the suits', async () => {
    const user = userEvent.setup()
    render(SpiderSolitaire, { rng: seededLcg(5) })
    await user.click(button('One suit'))
    await user.click(button('Stock, 5 deals left'))
    expect(moves()).toBe('Moves: 1')

    await user.click(button('New Deal'))
    expect(moves()).toBe('Moves: 0')
    expect(button('Stock, 5 deals left')).toBeVisible()
    expect(cardsIn(1)).toHaveLength(6)
  })

  it('selects, moves and turns over a card', async () => {
    const user = startWith(
      layout({
        cols: [
          ['-2S', '8S'],
          ['-4H', '7H'],
        ],
        suits: 2,
      }),
    )
    await user.click(button('7 of hearts, column 2'))
    expect(status()).toBe(
      'Selected the 7 of hearts. Choose a column to move to.',
    )
    expect(button('7 of hearts, column 2, selected')).toBeVisible()

    await user.click(button('8 of spades, column 1'))
    expect(moves()).toBe('Moves: 1')
    expect(button('7 of hearts, column 1')).toBeVisible()
    expect(button('4 of hearts, column 2')).toBeVisible()
    expect(status()).toMatch(/A face-down card in column 2 turned over\.$/)
  })

  it('deselects when the selected card is clicked again', async () => {
    const user = startWith(layout({ cols: [['8S']] }))
    await user.click(button('8 of spades, column 1'))
    await user.click(button('8 of spades, column 1, selected'))
    expect(status()).toBe('Selection cleared.')
  })

  it('refuses a bad move on the status line', async () => {
    const user = startWith(layout({ cols: [['8S'], ['5H']], suits: 2 }))
    await user.click(button('5 of hearts, column 2'))
    await user.click(button('8 of spades, column 1'))
    expect(status()).toBe(
      'A 5 can only go on a 6, of any suit, or into an empty column.',
    )
    expect(moves()).toBe('Moves: 0')
  })

  it('moves a card into an empty column', async () => {
    const user = startWith(layout({ cols: [['8S'], []] }))
    await user.click(button('8 of spades, column 1'))
    await user.click(button('Column 2, empty'))
    expect(button('8 of spades, column 2')).toBeVisible()
    expect(button('Column 1, empty')).toBeVisible()
  })

  it('refuses to deal while a column is empty', async () => {
    const user = startWith(
      layout({ cols: [['8S'], []], stock: fillerRow('2S') }),
    )
    await user.click(button('Stock, 1 deal left'))
    expect(status()).toBe(
      'Every column needs at least one card before you can deal.',
    )
    expect(moves()).toBe('Moves: 0')
  })

  it('deals a row, then undoes it', async () => {
    const user = startWith(
      layout({
        cols: fillerRow('9S').map((code) => [code]),
        stock: fillerRow('2S'),
      }),
    )
    await user.click(button('Stock, 1 deal left'))
    expect(moves()).toBe('Moves: 1')
    expect(cardsIn(10)).toHaveLength(2)
    expect(button('Stock, no deals left')).toBeVisible()

    await user.click(button('Stock, no deals left'))
    expect(status()).toBe('No deals are left in the stock.')

    await user.click(button('Undo'))
    expect(moves()).toBe('Moves: 0')
    expect(cardsIn(10)).toHaveLength(1)
    expect(button('Undo')).toBeDisabled()
  })

  it('takes a completed run off the table and counts it', async () => {
    const user = startWith(
      layout({ cols: [['-5H', ...fullRun('S').slice(0, -1)], ['AS']] }),
    )
    await user.click(button('Ace of spades, column 2'))
    await user.click(button('2 of spades, column 1'))
    expect(runs()).toBe('Runs: 1 of 8')
    expect(status()).toMatch(/A run of spades is complete/)
    expect(
      screen.getByRole('img', { name: 'Completed run 1: spades' }),
    ).toBeInTheDocument()
    expect(cardsIn(1)).toHaveLength(1)
    expect(button('5 of hearts, column 1')).toBeVisible()
  })

  it('wins on the eighth run, showing the end-of-game buttons', async () => {
    const user = startWith(
      layout({
        cols: [fullRun('S').slice(0, -1), ['AS']],
        completed: [0, 0, 0, 0, 0, 0, 0],
      }),
    )
    // Svelte sets `inert` as a DOM property rather than an attribute.
    expect(endgame().inert).toBe(true)

    await user.click(button('Ace of spades, column 2'))
    await user.click(button('2 of spades, column 1'))
    expect(status()).toBe('All eight runs are complete. You won in 1 move.')
    expect(endgame().inert).toBe(false)
    expect(button('Deal Again')).toBeVisible()
    expect(button('Back to Menu')).toBeVisible()
    expect(button('Undo')).toBeDisabled()
  })

  it('plays a move with the keyboard alone', async () => {
    const user = startWith(layout({ cols: [['8S'], ['7S']] }))
    button('7 of spades, column 2').focus()
    await user.keyboard('{Enter}')
    expect(status()).toMatch(/^Selected the 7 of spades/)
    button('8 of spades, column 1').focus()
    await user.keyboard('{Enter}')
    expect(moves()).toBe('Moves: 1')
    expect(cardsIn(1)).toHaveLength(2)
  })

  it('keeps focus on the stock when its last deal turns it into a slot', async () => {
    const user = startWith(
      layout({
        cols: fillerRow('9S').map((code) => [code]),
        stock: fillerRow('2S'),
      }),
    )
    button('Stock, 1 deal left').focus()
    await user.keyboard('{Enter}')
    expect(button('Stock, no deals left')).toHaveFocus()
  })
})
