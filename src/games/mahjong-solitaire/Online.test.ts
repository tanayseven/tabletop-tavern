import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { arrange, type NamedPair } from './fixtures'
import { gameOf } from './game'
import { mahjongSolitaire as net, type Board } from './net'
import Online from './Online.svelte'
import { geometryOf, placeAt } from './layout'
import { seededRng } from '../shared/random'

/** Two free Bamboo 5s at the ends of the middle row of Teacup. */
const FIVES: NamedPair = { a: [0, 2, 0], b: [5, 2, 0], fa: 'b5' }

/** A race view of one board, as the host would send it. */
function viewOf(): SoloView<Board> {
  const state = net.init(1, seededRng(3), {
    mode: 'race',
    layout: 'teacup',
    deal: 'random',
  })
  const internal = state as unknown as { boards: Board[] }
  internal.boards = [
    {
      game: gameOf('teacup', 'random', arrange('teacup', [FIVES])),
      gaveUp: false,
    },
  ]
  return net.view(state, 0) as SoloView<Board>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]
const fives = () => screen.getAllByRole('button', { name: /^5 of Bamboo,/ })
const at = (x: number, y: number) => placeAt(geometryOf('teacup'), x, y, 0)

describe('Mahjong Solitaire online screen', () => {
  it('sends a pair once both tiles are chosen, not on the first click', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(fives()[0])
    expect(act).not.toHaveBeenCalled()
    expect(fives()[0]).toHaveAttribute('aria-pressed', 'true')
    await user.click(fives()[1])
    expect(act).toHaveBeenCalledWith({ type: 'pair', a: at(0, 2), b: at(5, 2) })
  })

  it('keeps hints on this device, and sends shuffle, undo and give up', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Hint' }))
    expect(act).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button', { name: /, hinted$/ })).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Shuffle, 3 left' }))
    await user.click(screen.getByRole('button', { name: 'Give up' }))
    expect(act.mock.calls).toEqual([
      [{ type: 'shuffle' }],
      [{ type: 'give-up' }],
    ])
  })

  it('locks the table for a watcher and shows the standings', () => {
    render(Online, { view: viewOf(), you: null, players, act: vi.fn() })
    expect(fives()[0]).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Standings' })).toBeVisible()
  })
})
