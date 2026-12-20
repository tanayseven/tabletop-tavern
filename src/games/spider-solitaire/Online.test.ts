import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import type { Game } from './game'
import { fillerRow, layout } from './fixtures'
import { spider, type Board } from './net'
import Online from './Online.svelte'
import { seededRng } from '../shared/random'

/** A race view of one board, as the host would send it. */
function viewOf(
  game: Game = layout({
    cols: [
      ['-KH', '9S'],
      ['8S'],
      ...fillerRow()
        .slice(2)
        .map((c) => [c]),
    ],
    stock: fillerRow('4C'),
  }),
): SoloView<Board> {
  const state = spider.init(1, seededRng(3), { mode: 'race', suits: '1' })
  const internal = state as unknown as { boards: Board[] }
  internal.boards = [{ game, gaveUp: false }]
  return spider.view(state, 0) as SoloView<Board>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]

describe('Spider online screen', () => {
  it('sends a move once it is chosen, not on the first click', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: '8 of spades, column 2' }),
    )
    expect(act).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', { name: '9 of spades, column 1' }),
    )
    expect(act).toHaveBeenCalledWith({
      type: 'move',
      from: 1,
      index: 0,
      to: 0,
    })
  })

  it('deals and gives up on request, and hides face-down cards', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    expect(
      screen.getByRole('button', { name: 'Face-down card, column 1' }),
    ).toBeVisible()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Stock, 1 deal/ }))
    await user.click(screen.getByRole('button', { name: 'Give up' }))
    expect(act.mock.calls).toEqual([[{ type: 'deal' }], [{ type: 'give-up' }]])
  })

  it('locks the table for a watcher and shows the standings', () => {
    render(Online, { view: viewOf(), you: null, players, act: vi.fn() })
    expect(screen.getByRole('button', { name: /^Stock/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: '9 of spades, column 1' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Standings' })).toBeVisible()
  })
})
