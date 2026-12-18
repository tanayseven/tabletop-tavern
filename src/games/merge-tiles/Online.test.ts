import { fireEvent, render, screen } from '@testing-library/svelte'
import type { PlayerView } from '../../lib/net/protocol'
import { describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { mergeTiles as net } from './net'
import Online from './Online.svelte'

const players: PlayerView[] = [
  { name: 'Ada', kind: 'member', connected: true },
  { name: 'Bo', kind: 'member', connected: true },
]

function show(you: number | null, mode = 'race') {
  const state = net.init(2, seededRng(3), { mode })
  const view = net.view(state, you)
  const act = vi.fn()
  render(Online, { props: { view, you, players, act } })
  return act
}

describe('Merge Tiles online screen', () => {
  it('sends slides from the keys and the buttons', async () => {
    const act = show(1, 'coop')
    await fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(act).toHaveBeenCalledWith({ type: 'slide', direction: 'left' })
    await fireEvent.click(screen.getByRole('button', { name: 'Up' }))
    expect(act).toHaveBeenCalledWith({ type: 'slide', direction: 'up' })
    expect(screen.getByText(/Together:/)).toBeTruthy()
  })

  it('sends nothing while watching', async () => {
    const act = show(null)
    await fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(
      (screen.getByRole('button', { name: 'Up' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(act).not.toHaveBeenCalled()
  })
})
