import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { cardFromCode, type Card } from './cards'
import { gameOf, type Draw, type Game } from './game'
import Solitaire from './Solitaire.svelte'

/**
 * The rules and the click handling are covered without rendering in
 * `game.test.ts` and `table.test.ts`. What is left for here is the wiring:
 * that each thing on the table is a control with the right name, that clicks
 * reach the right handler, and what the screen says. jsdom has no layout, so
 * sizing stays in the e2e spec.
 */

const cards = (codes: readonly string[]): Card[] => codes.map(cardFromCode)

function layout(spec: {
  stock?: string[]
  waste?: string[]
  found?: Partial<Record<'S' | 'H' | 'D' | 'C', number>>
  cols?: string[][]
  draw?: Draw
}): Game {
  const found = spec.found ?? {}
  return gameOf({
    stock: cards(spec.stock ?? []),
    waste: cards(spec.waste ?? []),
    foundations: { 0: found.S, 1: found.H, 2: found.D, 3: found.C },
    tableau: (spec.cols ?? []).map(cards),
    draw: spec.draw,
  })
}

/** A small seeded generator, so a deal is reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function startWith(game: Game) {
  const user = userEvent.setup()
  render(Solitaire, { start: game })
  return user
}

const card = (name: string | RegExp) => screen.getByRole('button', { name })
const status = () => document.querySelector('.status')!.textContent!.trim()
const moves = () => screen.getByText(/^Moves: \d+$/).textContent

function column(n: number) {
  return screen.getByRole('group', { name: `Column ${n}` })
}

describe('Solitaire', () => {
  beforeEach(() => {
    location.hash = '#/game/solitaire'
  })

  it('offers the two draws, each named without its blurb', async () => {
    render(Solitaire)
    expect(
      screen.getByRole('heading', { name: 'Choose the draw' }),
    ).toBeInTheDocument()
    const one = screen.getByRole('button', { name: 'Draw One' })
    expect(one).toHaveAccessibleDescription(/one card at a time/)
    expect(screen.getByRole('button', { name: 'Draw Three' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
  })

  it('deals 28 cards into seven columns and 24 into the stock', async () => {
    const user = userEvent.setup()
    render(Solitaire, { rng: seeded(3) })
    await user.click(screen.getByRole('button', { name: 'Draw Three' }))

    for (let n = 1; n <= 7; n++) {
      const inColumn = within(column(n)).getAllByRole('button')
      expect(inColumn).toHaveLength(n)
      // Only the last card is face up; the rest announce only that.
      inColumn
        .slice(0, -1)
        .forEach((c) => expect(c).toHaveAccessibleName('Face-down card'))
      expect(inColumn[n - 1]).toHaveAccessibleName(/ of .*, face up$/)
    }
    expect(card('Stock, 24 cards. Draw three')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 0')
  })

  it('selects a card, then places it, counting a move', async () => {
    const user = startWith(
      layout({
        cols: [
          ['-4D', '8C'],
          ['-9S', '7H'],
        ],
      }),
    )
    await user.click(card('7 of hearts, face up'))
    expect(card('7 of hearts, face up, selected')).toBeInTheDocument()
    expect(status()).toMatch(/^Selected 7♥/)

    await user.click(card('8 of clubs, face up'))
    expect(within(column(1)).getAllByRole('button')).toHaveLength(3)
    // The 9♠ it uncovered turned face up.
    expect(card('9 of spades, face up')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 1')
  })

  it('refuses an illegal move and says why on a live status line', async () => {
    const user = startWith(
      layout({
        cols: [
          ['-4D', '8C'],
          ['-JD', '7S'],
        ],
      }),
    )
    await user.click(card('7 of spades, face up'))
    await user.click(card('8 of clubs, face up'))

    expect(status()).toBe("7♠ can't go on 8♣: it needs the opposite colour.")
    expect(document.querySelector('.status')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(moves()).toBe('Moves: 0')
  })

  it('says a face-down card is face down rather than selecting it', async () => {
    const user = startWith(layout({ cols: [['-JH', '-2S', '4C']] }))
    await user.click(within(column(1)).getAllByRole('button')[1])
    expect(status()).toBe('That card is face down.')
  })

  it('sends a card to its foundation on a double-click', async () => {
    const user = startWith(
      layout({ stock: ['5C', '9D'], waste: ['AH'], cols: [['QC']] }),
    )
    await user.dblClick(card('Waste, Ace of hearts, face up'))
    expect(
      card('hearts foundation, Ace of hearts, face up'),
    ).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Waste, empty' })).toBeVisible()
  })

  it('moves a King into an empty column', async () => {
    const user = startWith(layout({ cols: [[], ['-3D', '-6C', 'KD']] }))
    await user.click(card('King of diamonds, face up'))
    await user.click(card('Column 1, empty'))
    expect(within(column(1)).getByRole('button')).toHaveAccessibleName(
      'King of diamonds, face up',
    )
  })

  it('draws from the stock and turns the waste back over', async () => {
    const user = startWith(layout({ stock: ['KD', '3C'], cols: [['10H']] }))
    await user.click(card('Stock, 2 cards. Draw one'))
    expect(card('Waste, 3 of clubs, face up')).toBeInTheDocument()
    await user.click(card('Stock, 1 card. Draw one'))
    await user.click(card('Stock empty. Turn the waste back over'))
    expect(card('Stock, 2 cards. Draw one')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 3')
  })

  it('shows Draw Three as a fan with only the top card playable', async () => {
    const user = startWith(
      layout({ draw: 3, stock: ['QS', '5H', 'QD', '7C', '4H'] }),
    )
    await user.click(card('Stock, 5 cards. Draw three'))
    expect(card('Waste, Queen of diamonds, face up')).toBeInTheDocument()
    // The two beneath it are pictures, not buttons.
    expect(
      screen.getByRole('img', { name: '4 of hearts, face up' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /4 of hearts/ }),
    ).not.toBeInTheDocument()
  })

  it('undoes back to the deal, then disables Undo', async () => {
    const user = startWith(layout({ cols: [['-JH', '-2S', '4C'], ['5D']] }))
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo).toBeDisabled()

    await user.click(card('4 of clubs, face up'))
    await user.click(card('5 of diamonds, face up'))
    expect(card('2 of spades, face up')).toBeInTheDocument()

    await user.click(undo)
    expect(within(column(1)).getAllByRole('button')[2]).toHaveAccessibleName(
      '4 of clubs, face up',
    )
    expect(screen.queryByRole('button', { name: /2 of spades/ })).toBeNull()
    expect(moves()).toBe('Moves: 0')
    expect(undo).toBeDisabled()
    expect(status()).toBe('Undone.')
  })

  it('can be played from the keyboard alone', async () => {
    const user = startWith(
      layout({
        cols: [
          ['-4D', '8C'],
          ['-9S', '7H'],
        ],
      }),
    )
    card('7 of hearts, face up').focus()
    await user.keyboard('{Enter}')
    card('8 of clubs, face up').focus()
    await user.keyboard('{Enter}')
    expect(moves()).toBe('Moves: 1')
  })

  it("keeps the keyboard's place when the pressed card moves away", async () => {
    const user = startWith(
      layout({ stock: ['5H'], cols: [['-4D', 'AS'], ['KC']] }),
    )
    // Select, then select again: the Ace goes up and its button goes with it.
    card('Ace of spades, face up').focus()
    await user.keyboard('{Enter}{Enter}')
    expect(moves()).toBe('Moves: 1')
    expect(document.activeElement).toBe(card('4 of diamonds, face up'))

    // The last stock card turns the stock into an empty slot.
    card(/^Stock, 1 card/).focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(card(/^Stock empty/))
  })

  it('keeps the endgame buttons mounted but inert while playing', async () => {
    startWith(layout({ stock: ['KD'], cols: [['10H']] }))
    const dealAgain = screen.getByRole('button', {
      name: 'Deal Again',
      hidden: true,
    })
    expect(dealAgain).toBeInTheDocument()
    const row = dealAgain.closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a property, not an attribute.
    expect(row.inert).toBe(true)
  })

  it('announces the win and shows the endgame buttons', async () => {
    const user = startWith(
      layout({ stock: ['KC'], found: { S: 13, H: 13, D: 13, C: 12 } }),
    )
    await user.click(card('Stock, 1 card. Draw one'))
    await user.dblClick(card('Waste, King of clubs, face up'))

    expect(status()).toBe('You won in 2 moves!')
    const row = screen
      .getByRole('button', { name: 'Deal Again' })
      .closest('.endgame') as HTMLElement
    expect(row).not.toHaveClass('hidden')
    expect(row.inert).toBe(false)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('deals again with the same draw', async () => {
    const user = startWith(
      layout({ draw: 3, stock: ['KC'], found: { S: 13, H: 13, D: 13, C: 12 } }),
    )
    await user.click(card('Stock, 1 card. Draw three'))
    await user.click(screen.getByRole('button', { name: 'New Deal' }))
    expect(card('Stock, 24 cards. Draw three')).toBeInTheDocument()
    expect(moves()).toBe('Moves: 0')
  })

  describe('auto-complete', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    const nearlyDone = () =>
      layout({
        found: { S: 10, H: 10, D: 9, C: 11 },
        cols: [
          ['KH', 'QS', 'JD'],
          ['KS', 'QD'],
          ['KD', 'QC', 'JH'],
          ['KC', 'QH'],
          ['-JS', '10D'],
        ],
      })

    it('waits while a card is face down, then finishes by itself', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      render(Solitaire, { start: nearlyDone() })

      await vi.advanceTimersByTimeAsync(2_000)
      expect(card('King of hearts, face up')).toBeInTheDocument()

      await user.dblClick(card('10 of diamonds, face up'))
      expect(status()).toMatch(/finishing the game/)

      // One card at a time, not all at once.
      await vi.advanceTimersByTimeAsync(150)
      expect(status()).toMatch(/finishing the game/)
      expect(card('King of hearts, face up')).toBeInTheDocument()

      await vi.advanceTimersByTimeAsync(5_000)
      expect(status()).toMatch(/^You won in \d+ moves!$/)
      expect(screen.queryByRole('group', { name: 'Column 1' })).toBeTruthy()
      expect(within(column(1)).getByRole('button')).toHaveAccessibleName(
        'Column 1, empty',
      )
    })
  })
})
