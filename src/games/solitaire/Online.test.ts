import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cardFromCode } from './cards'
import { gameOf } from './game'
import { solitaire, type Board } from './net'
import Online from './Online.svelte'
import { seededRng } from '../shared/random'

/** A race view of one board, as the host would send it. */
function viewOf(
  game = gameOf({ stock: [cardFromCode('2C'), cardFromCode('3D')] }),
): SoloView<Board> {
  const state = solitaire.init(1, seededRng(3), { mode: 'race', draw: '1' })
  const internal = state as unknown as { boards: Board[] }
  internal.boards = [{ game, gaveUp: false }]
  return solitaire.view(state, 0) as SoloView<Board>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]

describe('Solitaire online screen', () => {
  it('sends a move once it is chosen, not on the first click', async () => {
    const act = vi.fn()
    const view = viewOf(
      gameOf({
        waste: [cardFromCode('KS')],
        foundations: { 0: 12, 1: 13, 2: 13, 3: 13 },
      }),
    )
    render(Online, { view, you: 0, players, act })
    const user = userEvent.setup()
    const waste = screen.getByRole('button', { name: /^Waste, King of spades/ })
    await user.click(waste)
    expect(act).not.toHaveBeenCalled()
    await user.click(waste)
    expect(act).toHaveBeenCalledWith({
      type: 'move',
      source: { kind: 'waste' },
      target: { kind: 'foundation', suit: 0 },
    })
  })

  it('turns the stock and gives up on request', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Stock, \d+ cards/ }))
    await user.click(screen.getByRole('button', { name: 'Give up' }))
    expect(act.mock.calls).toEqual([[{ type: 'stock' }], [{ type: 'give-up' }]])
  })

  it('locks the table for a watcher and shows the standings', () => {
    render(Online, { view: viewOf(), you: null, players, act: vi.fn() })
    expect(screen.getByRole('button', { name: /^Stock/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Standings' })).toBeVisible()
  })
})
