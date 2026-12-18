import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../../lib/net/protocol'
import { seededRng } from '../../lib/net/solo'
import { codeBreaker } from './net'
import Online from './Online.svelte'

/**
 * The online screen drives the row being entered on this device and sends
 * only whole guesses. The rules and what views carry are in net.test.ts.
 */

const players: PlayerView[] = [
  { name: 'Ada', kind: 'member', connected: true },
  { name: 'Bo', kind: 'member', connected: true },
]

function setup(you: number | null) {
  const state = codeBreaker.init(2, seededRng(1), { mode: 'race' })
  const act = vi.fn()
  render(Online, { view: codeBreaker.view(state, you), you, players, act })
  return act
}

describe('Code Breaker online screen', () => {
  it('sends a whole guess, entered from the palette and keys', async () => {
    const user = userEvent.setup()
    const act = setup(0)
    await user.click(screen.getByRole('button', { name: 'Colour 3' }))
    await user.keyboard('125')
    expect(act).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(act).toHaveBeenCalledWith({ type: 'guess', guess: [3, 1, 2, 5] })
  })

  it('shows the standings and hides the code', () => {
    setup(0)
    expect(screen.getByRole('region', { name: 'Standings' })).toBeTruthy()
    expect(screen.getByText('Ada (you)')).toBeTruthy()
    expect(screen.getByRole('group', { name: 'The code, hidden' })).toBeTruthy()
  })

  it('takes no input from a watcher', async () => {
    const user = userEvent.setup()
    const act = setup(null)
    await user.keyboard('1234{Enter}')
    expect(act).not.toHaveBeenCalled()
    // Svelte sets `inert` as a DOM property rather than an attribute.
    const input = screen.getByRole('group', { name: 'Colours', hidden: true })
      .parentElement as HTMLElement
    expect(input.inert).toBe(true)
  })
})
