import { render } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import PlayersIcon from './PlayersIcon.svelte'
import ModeIcon from './ModeIcon.svelte'

function draw(props: Record<string, unknown>, component = PlayersIcon) {
  const { container } = render(component as typeof PlayersIcon, { props })
  const svg = container.querySelector('svg')!
  return {
    svg,
    people: svg.querySelectorAll('g.person').length,
    computers: svg.querySelectorAll('g.computer').length,
    width: Number(svg.getAttribute('viewBox')!.split(' ')[2]),
  }
}

describe('PlayersIcon', () => {
  it.each([
    [{ people: 1 }, 1, 0],
    [{ people: 2 }, 2, 0],
    [{ people: 3 }, 3, 0],
    [{ people: 4 }, 4, 0],
    [{ computers: 1 }, 0, 1],
    [{ people: 1, computers: 1 }, 1, 1],
    [{ people: 1, computers: 3 }, 1, 3],
    [{ people: 2, computers: 2 }, 2, 2],
  ])('draws %o as %i people and %i computers', (props, people, computers) => {
    const icon = draw(props)
    expect(icon.people).toBe(people)
    expect(icon.computers).toBe(computers)
  })

  it('puts the people before the computers', () => {
    const { svg } = draw({ people: 2, computers: 1 })
    const order = [...svg.querySelectorAll('g')].map((g) => g.classList[0])
    expect(order).toEqual(['person', 'person', 'computer'])
  })

  it('is hidden from assistive technology', () => {
    expect(draw({ people: 1 }).svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('widens with each figure, and less so when compact', () => {
    expect(draw({ people: 1 }).width).toBe(24)
    expect(draw({ people: 2 }).width).toBe(52)
    expect(draw({ people: 4 }).width).toBe(108)
    expect(draw({ people: 4, compact: true }).width).toBe(84)
    expect(draw({ people: 4, compact: true }).width).toBeLessThan(
      draw({ people: 4 }).width,
    )
  })

  it('keeps the mode pictures: two people, or a person and a computer', () => {
    const pvp = draw({ mode: 'pvp' }, ModeIcon as typeof PlayersIcon)
    expect([pvp.people, pvp.computers, pvp.width]).toEqual([2, 0, 52])
    const pvc = draw({ mode: 'pvc' }, ModeIcon as typeof PlayersIcon)
    expect([pvc.people, pvc.computers, pvc.width]).toEqual([1, 1, 52])
  })
})
