import { describe, expect, it } from 'vitest'
import { HOME, YARD, type GameEvent, type Seat } from './game'
import { describeEvent } from './history'

const moved = (change: object): GameEvent => ({
  kind: 'moved',
  seat: 0,
  roll: 6,
  token: 0,
  from: 3,
  to: 9,
  captured: [],
  ...change,
})

describe('Ludo history', () => {
  it('waits for the token before writing a roll down', () => {
    expect(describeEvent({ kind: 'rolled', seat: 0, roll: 4 })).toBeNull()
  })

  it('says what was rolled and what it did, without the name', () => {
    expect(describeEvent(moved({ from: YARD, to: 0 }))).toBe(
      'Rolled 6 and moved R1 out of the yard',
    )
    expect(describeEvent(moved({ to: HOME }))).toBe(
      'Rolled 6 and moved R1 home',
    )
    const captured = [{ seat: 1 as Seat, token: 2 }]
    expect(describeEvent(moved({ captured }))).toBe(
      'Rolled 6 and moved R1, sending J3 back to the yard',
    )
  })

  it('lists rolls that moved nothing', () => {
    expect(describeEvent({ kind: 'stuck', seat: 1, roll: 3 })).toBe(
      'Rolled 3: no token can move',
    )
    expect(describeEvent({ kind: 'forfeit', seat: 1 })).toBe(
      'Rolled a third 6 in a row and loses the rest of the turn',
    )
  })
})
