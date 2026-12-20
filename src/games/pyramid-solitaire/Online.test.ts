import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { dealFrom, type Game } from './game'
import { fixedPack } from './fixtures'
import { pyramidSolitaire, type Board, type BoardView } from './net'
import Online from './Online.svelte'
import { seededRng } from '../shared/random'

/** A race view of one board, as the host would send it. */
function viewOf(
  game: Game = dealFrom(fixedPack({ 21: '5S', 22: '8S' }), 'standard'),
): SoloView<BoardView> {
  const state = pyramidSolitaire.init(1, seededRng(3), {
    mode: 'race',
    passes: 'standard',
  })
  const internal = state as unknown as { boards: Board[] }
  internal.boards = [{ game, gaveUp: false }]
  return pyramidSolitaire.view(state, 0) as SoloView<BoardView>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]

describe('Pyramid Solitaire online screen', () => {
  it('sends a pair once both cards are chosen', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^5 of spades/ }))
    expect(act).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /^8 of spades/ }))
    expect(act).toHaveBeenCalledWith({ type: 'remove', refs: [21, 22] })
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
