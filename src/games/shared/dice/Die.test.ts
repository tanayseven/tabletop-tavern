import { render } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import Die from './Die.svelte'

const frontPips = (container: HTMLElement) =>
  container.querySelectorAll('g:last-of-type .pip').length

describe('Die', () => {
  it('shows the value as pips on the front and as a number below', () => {
    for (const value of [1, 2, 3, 4, 5, 6]) {
      const { container, unmount } = render(Die, { value })
      expect(frontPips(container)).toBe(value)
      expect(container.querySelector('.number')).toHaveTextContent(
        String(value),
      )
      unmount()
    }
  })

  it('draws a blank cube for a die not rolled yet', () => {
    const { container } = render(Die, { value: null })
    expect(container.querySelectorAll('.pip')).toHaveLength(0)
    expect(container.querySelector('.number')).toHaveTextContent('–')
  })

  it('hides a concealed die’s face and number', () => {
    const { container } = render(Die, { value: 5, concealed: true })
    expect(container.querySelectorAll('.pip')).toHaveLength(0)
    expect(container.querySelector('.mystery')).toHaveTextContent('?')
    expect(container.querySelector('.number')).toHaveTextContent('')
  })

  it('is hidden from assistive technology', () => {
    const { container } = render(Die, { value: 3 })
    expect(container.querySelector('.die')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  })
})
