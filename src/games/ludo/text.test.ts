import { describe, expect, it } from 'vitest'
import { HOME, YARD } from './game'
import { eventText, openingText, tokenDescription, tokenLabel } from './text'

describe('tokenLabel', () => {
  it('uses the owner’s initial and a number from 1', () => {
    expect(tokenLabel(0, 0)).toBe('R1')
    expect(tokenLabel(3, 3)).toBe('U4')
  })
})

describe('tokenDescription', () => {
  it('announces owner, number, place and whether it can move', () => {
    expect(tokenDescription(1, 1, YARD, true)).toBe(
      'Jade token 2, in the yard, can move',
    )
    expect(tokenDescription(2, 0, 14, false)).toBe(
      'Amber token 1, on the track, 14 squares past its start',
    )
    expect(tokenDescription(0, 2, 55, false)).toBe(
      'Ruby token 3, in the home column, 1 square from home',
    )
    expect(tokenDescription(0, 3, HOME, false)).toBe('Ruby token 4, home')
  })
})

describe('eventText', () => {
  it('names a capture and the token sent back', () => {
    expect(
      eventText({
        kind: 'moved',
        seat: 0,
        roll: 3,
        token: 0,
        from: 11,
        to: 14,
        captured: [{ seat: 2, token: 0 }],
      }),
    ).toBe('Ruby rolled 3 and moved R1, sending A1 back to the yard.')
  })

  it('says where a token went', () => {
    const base = { kind: 'moved', seat: 1, token: 1, captured: [] } as const
    expect(eventText({ ...base, roll: 6, from: YARD, to: 0 })).toBe(
      'Jade rolled 6 and moved J2 out of the yard.',
    )
    expect(eventText({ ...base, roll: 3, from: 53, to: HOME })).toBe(
      'Jade rolled 3 and moved J2 home.',
    )
    expect(eventText({ ...base, roll: 4, from: 49, to: 53 })).toBe(
      'Jade rolled 4 and moved J2 into the home column.',
    )
  })

  it('says when no token can move, and that a 6 still rolls again', () => {
    expect(eventText({ kind: 'stuck', seat: 2, roll: 4 })).toBe(
      'Amber rolled 4: no token can move.',
    )
    expect(eventText({ kind: 'stuck', seat: 2, roll: 6 })).toContain(
      'A 6 still earns another roll.',
    )
  })

  it('says when a third 6 loses the turn', () => {
    expect(eventText({ kind: 'forfeit', seat: 3 })).toBe(
      'Umber rolled a third 6 in a row and loses the rest of the turn.',
    )
  })
})

describe('openingText', () => {
  it('shows every roll, any re-roll, and who goes first', () => {
    expect(
      openingText({
        first: 2,
        rounds: [
          [
            { seat: 0, roll: 5 },
            { seat: 2, roll: 5 },
          ],
          [
            { seat: 0, roll: 1 },
            { seat: 2, roll: 4 },
          ],
        ],
      }),
    ).toBe(
      'Opening roll: Ruby 5, Amber 5; tied, so again: Ruby 1, Amber 4. Amber goes first.',
    )
  })
})
