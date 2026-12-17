import { describe, expect, it } from 'vitest'
import {
  cleanName,
  NAME_MAX,
  parseCommand,
  parseGuestMessage,
  parseHostMessage,
  PROTOCOL_VERSION,
} from './protocol'

describe('parseGuestMessage', () => {
  it('accepts a hello, with or without a token', () => {
    expect(
      parseGuestMessage(JSON.stringify({ t: 'hello', v: 1, name: 'Ana' })),
    ).toEqual({ t: 'hello', v: 1, name: 'Ana', token: undefined })
    expect(
      parseGuestMessage(
        JSON.stringify({ t: 'hello', v: 1, name: 'Ana', token: 'abc' }),
      ),
    ).toMatchObject({ token: 'abc' })
  })

  it('rejects anything malformed rather than guessing', () => {
    for (const text of [
      'not json',
      '[]',
      'null',
      JSON.stringify({ t: 'hello', name: 'no version' }),
      JSON.stringify({ t: 'hello', v: 1, name: 7 }),
      JSON.stringify({ t: 'do', cmd: { k: 'sit', seat: 'one' } }),
      JSON.stringify({
        t: 'do',
        cmd: { k: 'computer', seat: 0, difficulty: 'godlike' },
      }),
      JSON.stringify({ t: 'do', cmd: { k: 'teleport' } }),
      JSON.stringify({ t: 'welcome' }),
    ]) {
      expect(parseGuestMessage(text), text).toBeNull()
    }
  })

  it('passes game actions through for the game to check', () => {
    expect(
      parseGuestMessage(
        JSON.stringify({ t: 'do', cmd: { k: 'act', action: { anything: 1 } } }),
      ),
    ).toEqual({ t: 'do', cmd: { k: 'act', action: { anything: 1 } } })
  })
})

describe('parseCommand', () => {
  it('keeps only the fields each command has', () => {
    expect(parseCommand({ k: 'start', extra: 'ignored' })).toEqual({
      k: 'start',
    })
    expect(parseCommand({ k: 'sit', seat: null })).toEqual({
      k: 'sit',
      seat: null,
    })
    expect(parseCommand({ k: 'computer', seat: 1, difficulty: null })).toEqual({
      k: 'computer',
      seat: 1,
      difficulty: null,
    })
  })
})

describe('parseHostMessage', () => {
  it('accepts only the messages a host sends', () => {
    expect(
      parseHostMessage(JSON.stringify({ t: 'refused', reason: 'full' })),
    ).toEqual({
      t: 'refused',
      reason: 'full',
    })
    expect(parseHostMessage(JSON.stringify({ t: 'hello' }))).toBeNull()
  })
})

describe('cleanName', () => {
  it('trims, strips control characters and caps the length', () => {
    expect(cleanName('  Ana \n', 'x')).toBe('Ana')
    expect(cleanName('a'.repeat(50), 'x')).toHaveLength(NAME_MAX)
    expect(cleanName('Ana\u0007Bel', 'x')).toBe('AnaBel')
  })

  it('falls back when nothing is left', () => {
    expect(cleanName('   ', 'Player 2')).toBe('Player 2')
  })
})

it('has a protocol version to compare', () => {
  expect(PROTOCOL_VERSION).toBeGreaterThan(0)
})
