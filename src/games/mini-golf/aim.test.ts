import { describe, expect, it } from 'vitest'
import {
  aimAt,
  bearing,
  changePower,
  DEFAULT_POWER,
  dragAim,
  percent,
  turnAim,
} from './aim'

const up = { angle: -Math.PI / 2, power: 0.4 }

describe('aiming', () => {
  it('starts pointing at the cup at the default strength', () => {
    const aim = aimAt({ x: 50, y: 82 }, { x: 50, y: 20 })
    expect(bearing(aim)).toBe(0)
    expect(aim.power).toBe(DEFAULT_POWER)
  })

  it('reads as a compass bearing, 90 to the right', () => {
    expect(bearing({ angle: 0, power: 0 })).toBe(90)
    expect(bearing({ angle: Math.PI, power: 0 })).toBe(270)
  })

  it('turns and changes power without anything else', () => {
    // Three presses left and two up: aim 0 to 345, power 40% to 50%.
    let aim = up
    for (let i = 0; i < 3; i++) aim = turnAim(aim, -5)
    for (let i = 0; i < 2; i++) aim = changePower(aim, 0.05)
    expect(bearing(aim)).toBe(345)
    expect(percent(aim)).toBe(50)
  })

  it('keeps the power between 0 and 100%', () => {
    expect(changePower({ ...up, power: 0.98 }, 0.05).power).toBe(1)
    expect(changePower({ ...up, power: 0.02 }, -0.05).power).toBe(0)
  })
})

describe('dragging', () => {
  it('aims the opposite way to the drag', () => {
    // Pulled straight down: the ball goes straight up.
    const aim = dragAim({ x: 50, y: 80 }, { x: 50, y: 90 })!
    expect(bearing(aim)).toBe(0)
  })

  it('pulls harder the further it is dragged, up to full', () => {
    const short = dragAim({ x: 0, y: 0 }, { x: 0, y: 10 })!
    const long = dragAim({ x: 0, y: 0 }, { x: 0, y: 30 })!
    expect(long.power).toBeGreaterThan(short.power)
    expect(dragAim({ x: 0, y: 0 }, { x: 0, y: 90 })!.power).toBe(1)
  })

  it('only cares about direction and length, not where it starts', () => {
    expect(dragAim({ x: 10, y: 10 }, { x: 10, y: 20 })).toEqual(
      dragAim({ x: 70, y: 40 }, { x: 70, y: 50 }),
    )
  })

  it("cancels a drag shorter than a ball's width", () => {
    expect(dragAim({ x: 50, y: 50 }, { x: 50, y: 50 })).toBeNull()
    expect(dragAim({ x: 50, y: 50 }, { x: 51, y: 51 })).toBeNull()
  })
})
