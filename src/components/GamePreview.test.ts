import { render } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import GamePreview from './GamePreview.svelte'
import { sceneFor } from '../previews/scenes'

describe('GamePreview', () => {
  it('draws the scene, hidden from assistive technology', () => {
    const { container } = render(GamePreview, { id: 'tic-tac-toe' })
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg.querySelectorAll('.sprite')).toHaveLength(
      Object.keys(sceneFor('tic-tac-toe')!.sprites).length,
    )
  })

  it('draws nothing for a game without a preview', () => {
    const { container } = render(GamePreview, { id: 'no-such-game' })
    expect(container.querySelector('svg')).toBeNull()
  })

  // jsdom has no IntersectionObserver, which is the "just run" path; it has
  // no matchMedia either, which reads as no reduced-motion preference.
  it('starts on the first frame', () => {
    const { container } = render(GamePreview, { id: 'tic-tac-toe' })
    const marks = [...container.querySelectorAll('.sprite')]
    expect(marks.every((m) => m.classList.contains('hidden'))).toBe(true)
  })
})
