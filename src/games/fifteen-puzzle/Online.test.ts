import { fireEvent, render, screen } from '@testing-library/svelte'
import type { PlayerView } from '../../lib/net/protocol'
import { describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { arrowTarget } from './game'
import { fifteenPuzzle as net } from './net'
import Online from './Online.svelte'

const players: PlayerView[] = [
  { name: 'Ada', kind: 'member', connected: true },
  { name: 'Bo', kind: 'member', connected: true },
]

function show(you: number | null) {
  const state = net.init(2, seededRng(3), { mode: 'race', level: 'easy' })
  const view = net.view(state, you)
  const act = vi.fn()
  render(Online, { props: { view, you, players, act } })
  return { view, act }
}

const board = () => screen.getByRole('group', { name: /Fifteen Puzzle board/ })

describe('Fifteen Puzzle online screen', () => {
  it('sends taps and arrows on your own board, and shows the standings', async () => {
    const { view, act } = show(0)
    const target =
      arrowTarget(view.board.tiles, 'left') ??
      arrowTarget(view.board.tiles, 'right')!
    await fireEvent.click(board().querySelectorAll('button')[target])
    expect(act).toHaveBeenCalledWith({ type: 'tap', index: target })
    await fireEvent.keyDown(board(), { key: 'ArrowUp' })
    expect(act).toHaveBeenCalledWith({ type: 'arrow', direction: 'up' })
    expect(screen.getByRole('region', { name: 'Standings' })).toBeTruthy()
    expect(screen.getByText('Ada (you)')).toBeTruthy()
  })

  it('sends nothing while watching', async () => {
    const { act } = show(null)
    await fireEvent.click(board().querySelectorAll('button')[0])
    await fireEvent.keyDown(board(), { key: 'ArrowUp' })
    expect(act).not.toHaveBeenCalled()
  })
})
