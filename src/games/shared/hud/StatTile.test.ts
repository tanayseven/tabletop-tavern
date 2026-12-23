import { render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StatTile from './StatTile.svelte'

const animate = vi.fn()

function allowMotion() {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  HTMLElement.prototype.animate = animate
}

describe('StatTile', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    animate.mockClear()
    Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  })

  it('reads out as one phrase, turn included', () => {
    render(StatTile, {
      stat: {
        label: 'Light',
        value: 167,
        unit: 'pips',
        detail: '2 pts',
        active: true,
      },
    })
    expect(
      screen.getByRole('group', { name: 'Light: 167 pips, 2 pts, to play' }),
    ).toHaveClass('active')
  })

  it('pops only when a score goes up', async () => {
    allowMotion()
    const stat = { label: 'Score', value: 4, pulse: true }
    const { rerender } = render(StatTile, { stat })
    expect(animate).not.toHaveBeenCalled()
    await rerender({ stat: { ...stat, value: 8 } })
    expect(animate).toHaveBeenCalledTimes(1)
    await rerender({ stat: { ...stat, value: 0 } })
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('never pops a counter', async () => {
    allowMotion()
    const { rerender } = render(StatTile, {
      stat: { label: 'Moves', value: 1 },
    })
    await rerender({ stat: { label: 'Moves', value: 2 } })
    expect(animate).not.toHaveBeenCalled()
  })

  it('stays still under reduced motion', async () => {
    allowMotion()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const stat = { label: 'Score', value: 4, pulse: true }
    const { rerender } = render(StatTile, { stat })
    await rerender({ stat: { ...stat, value: 8 } })
    expect(animate).not.toHaveBeenCalled()
  })
})
