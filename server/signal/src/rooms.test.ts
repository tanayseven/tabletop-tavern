import { describe, expect, it } from 'vitest'
import { CODE_LENGTH, HOST, MAX_GUESTS, normaliseCode, Rooms } from './rooms.ts'

describe('Rooms', () => {
  it('gives each room a code of capital letters without I or O', () => {
    const rooms = new Rooms<string>()
    for (let i = 0; i < 200; i++) {
      const room = rooms.create(`host${i}`)!
      expect(room.code).toMatch(new RegExp(`^[A-HJ-NP-Z]{${CODE_LENGTH}}$`))
    }
  })

  it('never hands out a code that is in use', () => {
    // An rng that repeats itself would produce the same code twice in a row.
    let calls = 0
    const rng = () => (Math.floor(calls++ / 6) % 2 === 0 ? 0 : 0.5)
    const rooms = new Rooms<string>(rng)
    const a = rooms.create('a')!
    const b = rooms.create('b')!
    expect(a.code).not.toBe(b.code)
  })

  it('accepts codes typed in any case and with stray spaces', () => {
    const rooms = new Rooms<string>()
    const room = rooms.create('host')!
    const joined = rooms.join(` ${room.code.toLowerCase()} `, 'guest')
    expect(joined.ok).toBe(true)
    expect(normaliseCode(' abc ')).toBe('ABC')
  })

  it('reports a missing room', () => {
    expect(new Rooms<string>().join('ABCDEF', 'g')).toEqual({
      ok: false,
      code: 'no-room',
    })
  })

  it('holds the host plus nine guests and no more', () => {
    const rooms = new Rooms<string>()
    const room = rooms.create('host')!
    for (let i = 0; i < MAX_GUESTS; i++) {
      expect(rooms.join(room.code, `g${i}`).ok).toBe(true)
    }
    expect(rooms.join(room.code, 'one too many')).toEqual({
      ok: false,
      code: 'full',
    })
  })

  it('stops opening rooms at its limit', () => {
    const rooms = new Rooms<string>(Math.random, 2)
    expect(rooms.create('a')).not.toBeNull()
    expect(rooms.create('b')).not.toBeNull()
    expect(rooms.create('c')).toBeNull()
  })

  it('closes the room when the host leaves, returning the guests to tell', () => {
    const rooms = new Rooms<string>()
    const room = rooms.create('host')!
    rooms.join(room.code, 'g')
    const { closed } = rooms.leave(room.host)
    expect(closed?.guests.size).toBe(1)
    expect(rooms.get(room.code)).toBeUndefined()
  })

  it('keeps the room when a guest leaves', () => {
    const rooms = new Rooms<string>()
    const room = rooms.create('host')!
    const joined = rooms.join(room.code, 'g')
    if (!joined.ok) throw new Error('join failed')
    expect(rooms.leave(joined.peer).closed).toBeNull()
    expect(rooms.get(room.code)?.guests.size).toBe(0)
  })

  it('lets guests reach only the host, and the host any guest', () => {
    const rooms = new Rooms<string>()
    const room = rooms.create('host')!
    const a = rooms.join(room.code, 'a')
    const b = rooms.join(room.code, 'b')
    if (!a.ok || !b.ok) throw new Error('join failed')
    expect(rooms.recipient(a.peer, HOST)?.socket).toBe('host')
    expect(rooms.recipient(a.peer, b.peer.id)).toBeNull()
    expect(rooms.recipient(room.host, b.peer.id)?.socket).toBe('b')
    expect(rooms.recipient(room.host, 42)).toBeNull()
  })
})
