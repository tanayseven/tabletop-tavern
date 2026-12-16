import { afterEach, describe, expect, it, vi } from 'vitest'
import { GAMES } from '../lib/games'
import { isRunning, onTick, TICK_MS } from './clock'
import {
  finalFrame,
  frameAt,
  HOLD_TICKS,
  loopLength,
  type Scene,
} from './scene'
import { SCENES, sceneFor } from './scenes'

const scene: Scene = {
  width: 10,
  height: 10,
  board: [],
  sprites: {
    a: { kind: 'circle', x: 0, y: 0, r: 1, role: 'x', hidden: true },
    b: { kind: 'text', x: 5, y: 5, text: '', role: 'o' },
  },
  steps: [{ a: { hidden: false } }, { a: { x: 3 }, b: { text: '6' } }],
}

describe('preview scenes', () => {
  it('starts from the sprites as declared', () => {
    expect(frameAt(scene, 0).a).toMatchObject({ x: 0, hidden: true })
  })

  it('applies one step per tick, cumulatively', () => {
    expect(frameAt(scene, 1).a).toMatchObject({ x: 0, hidden: false })
    expect(frameAt(scene, 2).a).toMatchObject({ x: 3, hidden: false })
    expect(frameAt(scene, 2).b.text).toBe('6')
  })

  it('holds the finished picture, then loops back to the start', () => {
    for (let t = 2; t < 2 + HOLD_TICKS; t++) {
      expect(frameAt(scene, t)).toEqual(finalFrame(scene))
    }
    expect(loopLength(scene)).toBe(2 + HOLD_TICKS)
    expect(frameAt(scene, loopLength(scene))).toEqual(frameAt(scene, 0))
  })

  it('never changes the scene it reads from', () => {
    frameAt(scene, 2)
    expect(scene.sprites.a).toMatchObject({ x: 0, hidden: true })
  })
})

describe('the scene catalogue', () => {
  it('has a preview for every game on the menu', () => {
    const missing = GAMES.map((g) => g.id).filter((id) => !(id in SCENES))
    expect(missing).toEqual([])
  })

  it.each(Object.keys(SCENES))('%s only patches sprites it has', (id) => {
    const s = sceneFor(id)!
    for (const step of s.steps) {
      for (const key of Object.keys(step)) expect(s.sprites).toHaveProperty(key)
    }
  })

  it.each(Object.keys(SCENES))('%s stays inside its frame', (id) => {
    const s = sceneFor(id)!
    for (let t = 0; t <= s.steps.length; t++) {
      for (const sprite of Object.values(frameAt(s, t))) {
        expect(sprite.x).toBeGreaterThanOrEqual(0)
        expect(sprite.x).toBeLessThanOrEqual(s.width)
        expect(sprite.y).toBeGreaterThanOrEqual(0)
        expect(sprite.y).toBeLessThanOrEqual(s.height)
      }
    }
  })

  it.each(Object.keys(SCENES))('%s actually moves', (id) => {
    const s = sceneFor(id)!
    expect(s.steps.length).toBeGreaterThan(0)
    expect(finalFrame(s)).not.toEqual(frameAt(s, 0))
  })

  it('builds each scene once', () => {
    expect(sceneFor('tic-tac-toe')).toBe(sceneFor('tic-tac-toe'))
    expect(sceneFor('no-such-game')).toBeUndefined()
  })
})

describe('the shared clock', () => {
  afterEach(() => vi.useRealTimers())

  it('runs one timer for any number of previews, and only while they listen', () => {
    vi.useFakeTimers()
    const a = vi.fn()
    const b = vi.fn()
    expect(isRunning()).toBe(false)

    const stopA = onTick(a)
    const stopB = onTick(b)
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(TICK_MS * 2)
    expect(a).toHaveBeenCalledTimes(2)
    expect(b).toHaveBeenCalledTimes(2)

    stopA()
    vi.advanceTimersByTime(TICK_MS)
    expect(a).toHaveBeenCalledTimes(2)
    expect(b).toHaveBeenCalledTimes(3)

    stopB()
    expect(isRunning()).toBe(false)
  })
})
