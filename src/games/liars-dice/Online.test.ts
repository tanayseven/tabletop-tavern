import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../../lib/net/protocol'
import { withHands } from './game'
import { liarsDice, type OnlineState } from './net'
import Online from './Online.svelte'

const players: PlayerView[] = [
  { name: 'Hana', kind: 'member', connected: true },
  { name: 'Ben', kind: 'member', connected: true },
]

function state(): OnlineState {
  return {
    game: withHands(
      2,
      0,
      [
        [2, 3, 4, 5, 6],
        [6, 6, 6, 6, 6],
      ],
      null,
    ),
    opening: { first: 0, rounds: [[{ seat: 0, roll: 6 }]] },
    last: null,
    wins: [0, 0],
  }
}

function show(you: number | null, s = state()) {
  const act = vi.fn()
  render(Online, {
    props: { view: liarsDice.view(s, you), you, players, act },
  })
  return act
}

const dice = (name: string) =>
  within(screen.getByRole('group', { name }))
    .getAllByRole('img')
    .map((die) => die.getAttribute('aria-label'))

describe('online Liar’s Dice screen', () => {
  it('shows your own cup and hides the others', () => {
    show(0)
    expect(dice('Your dice')).toEqual(['2', '3', '4', '5', '6'])
    expect(dice("Ben's dice")).toEqual(Array(5).fill('hidden die'))
    expect(screen.getByText(/Your turn — open the bidding/)).toBeVisible()
  })

  it('sends a bid on your turn', async () => {
    const act = show(0)
    await userEvent.click(screen.getByRole('button', { name: /^Bid / }))
    expect(act).toHaveBeenCalledWith({ type: 'bid', quantity: 1, face: 2 })
  })

  it('locks the controls when it is not your turn', () => {
    show(1)
    expect(screen.getByRole('button', { name: /^Bid / })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Liar!' })).toBeDisabled()
    expect(screen.getByText(/Hana opens the bidding/)).toBeVisible()
  })

  it('shows a watcher no cups and no controls', () => {
    show(null)
    expect(dice("Hana's dice")).toEqual(Array(5).fill('hidden die'))
    expect(screen.queryByRole('button', { name: /^Bid / })).toBeNull()
  })
})
