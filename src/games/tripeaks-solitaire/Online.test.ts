import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { gameFor } from './fixtures'
import type { Game } from './game'
import { tripeaks } from './net'
import Online from './Online.svelte'
import { seededRng } from '../shared/random'

/** A race view of one board, as the host would send it. */
function viewOf(
  game = gameFor({ tableau: { 18: '5S', 19: '9C' }, pile: '4H' }),
): SoloView<Game> {
  const state = tripeaks.init(1, seededRng(3), {
    mode: 'race',
    connect: 'yes',
  })
  const internal = state as unknown as { boards: Game[] }
  internal.boards = [game]
  return tripeaks.view(state, 0) as SoloView<Game>
}

const players = [{ name: 'Hana', kind: 'member' as const, connected: true }]

describe('TriPeaks online screen', () => {
  it('sends a card that fits, and turns the stock', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '5 of spades' }))
    await user.click(screen.getByRole('button', { name: /^Stock, \d+ cards/ }))
    expect(act.mock.calls).toEqual([
      [{ type: 'play', place: 18 }],
      [{ type: 'turn' }],
    ])
  })

  it('explains a card that does not fit without sending it', async () => {
    const act = vi.fn()
    render(Online, { view: viewOf(), you: 0, players, act })
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '9 of clubs' }))
    expect(act).not.toHaveBeenCalled()
    expect(document.querySelector('.status')?.textContent).toMatch(
      /can't go on the 4 of hearts/,
    )
  })

  it('locks the table for a watcher and shows the standings', () => {
    render(Online, { view: viewOf(), you: null, players, act: vi.fn() })
    expect(screen.getByRole('button', { name: /^Stock/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: '5 of spades' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Standings' })).toBeVisible()
  })
})
