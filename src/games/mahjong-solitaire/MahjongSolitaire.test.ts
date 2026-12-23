import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { arrange, type NamedPair } from './fixtures'
import { gameOf } from './game'
import type { Faces } from './layout'
import MahjongSolitaire from './MahjongSolitaire.svelte'
import { seededRng } from '../shared/random'

/**
 * The rules are covered without rendering in `game.test.ts`, `layout.test.ts`
 * and `deal.test.ts`. What is left for here is the wiring: the two setup
 * screens, that every tile is a control named by its face, layer and whether
 * it is free, that clicks reach the rules, and what the screen says. jsdom has
 * no layout, so sizing stays in the e2e spec.
 */

const status = () => document.querySelector('.status')!.textContent!.trim()
const tilesLeft = () =>
  screen.getByLabelText(/^Tiles left: \d+$/).getAttribute('aria-label')
const tiles = () =>
  Array.from(
    screen
      .getByRole('group', { name: 'Mahjong Solitaire table' })
      .querySelectorAll('button'),
  )

/** Two free Bamboo 5s at the ends of the middle row of Teacup. */
const FIVES: NamedPair = { a: [0, 2, 0], b: [5, 2, 0], fa: 'b5' }

function startWith(
  faces: Faces = arrange('teacup', [FIVES]),
  shufflesLeft = 3,
) {
  const user = userEvent.setup()
  render(MahjongSolitaire, {
    rng: seededRng(1),
    start: gameOf('teacup', 'random', faces, { shufflesLeft }),
  })
  return user
}

/** The two Bamboo 5s, as they are named on the table. */
const fives = () => screen.getAllByRole('button', { name: /^5 of Bamboo,/ })

describe('MahjongSolitaire', () => {
  beforeEach(() => {
    location.hash = '#/game/mahjong-solitaire'
  })

  it('opens on the layout choice, each named with its tile count', () => {
    render(MahjongSolitaire)
    expect(
      screen.getByRole('heading', { name: 'Choose a layout' }),
    ).toBeVisible()
    for (const name of [
      'Teacup, 36 tiles',
      'Lantern, 72 tiles',
      'Pagoda, 144 tiles',
      'Fortress, 144 tiles',
    ]) {
      expect(screen.getByRole('button', { name })).toBeVisible()
    }
    expect(
      screen.getByRole('button', { name: 'Teacup, 36 tiles' }),
    ).toHaveAccessibleDescription(/learning the rules/)
  })

  it('walks layout, then deal type, then deals the table', async () => {
    const user = userEvent.setup()
    render(MahjongSolitaire, { rng: seededRng(4) })
    await user.click(screen.getByRole('button', { name: 'Lantern, 72 tiles' }))
    expect(
      screen.getByRole('button', { name: 'Random' }),
    ).toHaveAccessibleDescription(/cannot be cleared/)
    await user.click(screen.getByRole('button', { name: 'Winnable' }))

    expect(tiles()).toHaveLength(72)
    expect(status()).toBe('Pick a free tile, then its match.')
    expect(tilesLeft()).toBe('Tiles left: 72')
    expect(screen.getByLabelText(/^Free pairs: \d+$/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shuffle, 3 left' }),
    ).toHaveTextContent('Shuffle (3)')
  })

  it('goes back a screen at a time', async () => {
    const user = userEvent.setup()
    render(MahjongSolitaire)
    await user.click(screen.getByRole('button', { name: 'Teacup, 36 tiles' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(
      screen.getByRole('heading', { name: 'Choose a layout' }),
    ).toBeVisible()
  })

  it('names every tile by face, layer and whether it is free', () => {
    startWith()
    expect(tiles()).toHaveLength(36)
    for (const t of tiles()) {
      expect(t.getAttribute('aria-label')).toMatch(
        /^.+, layer [1-3], (free|blocked)$/,
      )
    }
    expect(fives()[0]).toHaveAccessibleName('5 of Bamboo, layer 1, free')
    // The face also says its kind in words, not by colour alone.
    expect(fives()[0]).toHaveTextContent(/^5\s*bamboo$/)
  })

  it('selects, names the selection, and removes a matching pair', async () => {
    const user = startWith()
    await user.click(fives()[0])
    expect(status()).toBe('Selected 5 of Bamboo. Pick its match.')
    expect(fives()[0]).toHaveAttribute('aria-pressed', 'true')

    await user.click(fives()[1])
    expect(status()).toBe('Removed a pair of 5 of Bamboo.')
    expect(tiles()).toHaveLength(34)
    expect(tilesLeft()).toBe('Tiles left: 34')
  })

  it('refuses a blocked tile and keeps the selection', async () => {
    const user = startWith()
    await user.click(fives()[0])
    const blocked = tiles().find((t) =>
      t.getAttribute('aria-label')!.endsWith('blocked'),
    )!
    await user.click(blocked)
    expect(status()).toMatch(/is blocked: .*Still selected: 5 of Bamboo\.$/)
    expect(fives()[0]).toHaveAttribute('aria-pressed', 'true')
  })

  it('hints a pair, then undoes a removal', async () => {
    const user = startWith()
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    expect(status()).toMatch(/^Hint 1 of \d+: /)
    expect(screen.getAllByRole('button', { name: /, hinted$/ })).toHaveLength(2)

    await user.click(fives()[0])
    await user.click(fives()[1])
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(status()).toBe('Undid: 5 of Bamboo and 5 of Bamboo are back.')
    expect(tiles()).toHaveLength(36)
  })

  it('spends a shuffle, and says how many are left', async () => {
    const user = startWith()
    const shuffleButton = screen.getByRole('button', {
      name: 'Shuffle, 3 left',
    })
    expect(shuffleButton).toHaveTextContent('Shuffle (3)')
    await user.click(shuffleButton)
    expect(status()).toBe('Shuffled. Shuffles left: 2.')
    expect(
      screen.getByRole('button', { name: 'Shuffle, 2 left' }),
    ).toBeVisible()
  })

  it('every action can be done from the keyboard', async () => {
    const user = startWith()
    fives()[0].focus()
    await user.keyboard('{Enter}')
    fives()[1].focus()
    await user.keyboard(' ')
    expect(status()).toBe('Removed a pair of 5 of Bamboo.')
    screen.getByRole('button', { name: 'Undo' }).focus()
    await user.keyboard('{Enter}')
    expect(tiles()).toHaveLength(36)
  })

  it('hides the end-of-game buttons during play', () => {
    startWith()
    const row = screen
      .getByText('Deal Again')
      .closest('.endgame') as HTMLElement
    expect(row).toHaveClass('hidden')
    // Svelte sets `inert` as a property rather than an attribute.
    expect(row.inert).toBe(true)
  })

  it('wins on the last pair, then deals again with three shuffles', async () => {
    const faces: Faces = arrange('teacup').map(() => null)
    const both = arrange('teacup', [FIVES])
    const user = startWith(both.map((f, i) => (f === 'b5' ? f : faces[i])))
    await user.click(fives()[0])
    await user.click(fives()[1])
    expect(status()).toBe('Cleared! All 36 tiles removed.')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Deal Again' }))
    expect(tiles()).toHaveLength(36)
    expect(
      screen.getByRole('button', { name: 'Shuffle, 3 left' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Deal Again').closest('.endgame')).toHaveClass(
      'hidden',
    )
  })

  it('ends with no free pairs and no shuffles, and tiles stop answering', async () => {
    const user = startWith(arrange('teacup', [], 'stuck'), 0)
    expect(status()).toBe(
      'No free pairs and no shuffles left. Game over with 36 tiles left.',
    )
    expect(tiles().every((t) => t.hasAttribute('disabled'))).toBe(true)
    expect(screen.getByRole('button', { name: 'Hint' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Shuffle, 0 left' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Back to Menu' })).toBeVisible()

    // Clicking a tile does nothing at all.
    await user.click(tiles()[0])
    expect(status()).toMatch(/^No free pairs and no shuffles left\./)
  })

  it('says there are no free pairs but plays on while a shuffle is left', () => {
    startWith(arrange('teacup', [], 'stuck'), 1)
    expect(status()).toBe('No free pairs left. Shuffle (1 left) or Undo.')
    expect(
      screen.getByRole('button', { name: 'Shuffle, 1 left' }),
    ).toBeEnabled()
    expect(screen.getByText('Deal Again').closest('.endgame')).toHaveClass(
      'hidden',
    )
  })
})
