import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../../lib/net/protocol'
import { chineseCheckers } from './net'
import Online from './Online.svelte'

const players: PlayerView[] = [
  { name: 'Hana', kind: 'member', connected: true },
  { name: 'Ben', kind: 'member', connected: true },
]

const rng0 = () => 0

function started() {
  const state = chineseCheckers.init(2, rng0, {})
  return chineseCheckers.apply(state, 0, { type: 'colour', colour: 'X' }, rng0)!
}

describe('online Chinese Checkers screen', () => {
  it('asks the toss winner for a colour', async () => {
    const act = vi.fn()
    const view = chineseCheckers.init(2, rng0, {})
    render(Online, { props: { view, you: 0, players, act } })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Jade' }))
    expect(act).toHaveBeenCalledWith({ type: 'colour', colour: 'O' })
  })

  it('picks up a peg and asks the host to move it on your turn', async () => {
    const act = vi.fn()
    render(Online, { props: { view: started(), you: 0, players, act } })
    expect(screen.getByText(/^Your turn — Ruby/)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Row 14, hole 1:/ }))
    await user.click(
      screen.getAllByRole('button', { name: /: empty, legal move$/ })[0],
    )
    expect(act).toHaveBeenCalledWith(expect.objectContaining({ type: 'move' }))
  })

  it('offers no moves when it is not your turn', async () => {
    const act = vi.fn()
    render(Online, { props: { view: started(), you: 1, players, act } })
    expect(screen.getByText(/^Hana's turn — Ruby/)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Row 4, hole 1:/ }))
    await user.click(screen.getByRole('button', { name: /^Row 5, hole 5:/ }))
    expect(act).not.toHaveBeenCalled()
  })
})
