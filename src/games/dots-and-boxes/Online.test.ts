import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../../lib/net/protocol'
import { dotsAndBoxes } from './net'
import Online from './Online.svelte'

const players: PlayerView[] = [
  { name: 'Hana', kind: 'member', connected: true },
  { name: 'Ben', kind: 'member', connected: true },
]

const rng0 = () => 0

function started() {
  const state = dotsAndBoxes.init(2, rng0, { size: '3' })
  return dotsAndBoxes.apply(state, 0, { type: 'mark', mark: 'X' }, rng0)!
}

describe('online Dots and Boxes screen', () => {
  it('asks the toss winner for a mark', async () => {
    const act = vi.fn()
    const view = dotsAndBoxes.init(2, rng0, {})
    render(Online, { props: { view, you: 0, players, act } })
    await userEvent.setup().click(screen.getByRole('button', { name: 'O' }))
    expect(act).toHaveBeenCalledWith({ type: 'mark', mark: 'O' })
  })

  it('draws a line on your turn', async () => {
    const act = vi.fn()
    render(Online, { props: { view: started(), you: 0, players, act } })
    expect(screen.getByText('Your turn (X)')).toBeInTheDocument()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Line A1–B1, open' }))
    expect(act).toHaveBeenCalledWith({ type: 'draw', line: 0 })
  })

  it('locks the board when it is not your turn, and for watchers', async () => {
    for (const you of [1, null]) {
      const act = vi.fn()
      const { unmount } = render(Online, {
        props: { view: started(), you, players, act },
      })
      expect(screen.getByText("Hana's turn (X)")).toBeInTheDocument()
      const line = screen.getByRole('button', { name: 'Line A1–B1, open' })
      expect(line).toHaveAttribute('aria-disabled', 'true')
      await userEvent.setup().click(line)
      expect(act).not.toHaveBeenCalled()
      unmount()
    }
  })
})
