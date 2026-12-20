import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cards } from './fixtures'
import type { Game } from './game'
import { freecell, type Board } from './net'
import Online from './Online.svelte'
import { seededRng } from '../shared/random'

/** Everything up but the King of spades, and the 9 of clubs to park. */
const game: Game = {
  columns: [cards(['KS']), cards(['9C']), [], [], [], [], [], []],
  cells: [null, null, null, null],
  foundations: [12, 13, 13, 13],
  moves: 0,
}

/** A race view of one board, as the host would send it. */
function viewOf(): SoloView<Board> {
  const state = freecell.init(1, seededRng(3), { mode: 'race', cells: '4' })
  const internal = state as unknown as { boards: Board[] }
  internal.boards = [{ game, deal: 7, gaveUp: false }]
  return freecell.view(state, 0) as SoloView<Board>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]

describe('FreeCell online screen', () => {
  it('sends a move once it is chosen, not on the first click', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    const king = screen.getByRole('button', { name: /^King of spades/ })
    await user.click(king)
    expect(act).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /^King of spades/ }))
    expect(act).toHaveBeenCalledWith({
      type: 'move',
      source: { kind: 'column', column: 0, index: 0 },
      target: { kind: 'foundation', suit: 0 },
    })
  })

  it('parks a card in a free cell and gives up on request', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^9 of clubs/ }))
    await user.click(screen.getByRole('button', { name: 'Free cell 2, empty' }))
    await user.click(screen.getByRole('button', { name: 'Give up' }))
    expect(act.mock.calls).toEqual([
      [
        {
          type: 'move',
          source: { kind: 'column', column: 1, index: 0 },
          target: { kind: 'cell', cell: 1 },
        },
      ],
      [{ type: 'give-up' }],
    ])
  })

  it('locks the table for a watcher and shows the standings', () => {
    render(Online, { view: viewOf(), you: null, players, act: vi.fn() })
    expect(
      screen.getByRole('button', { name: /^King of spades/ }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Give up' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Standings' })).toBeVisible()
  })
})
