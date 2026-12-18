import { describe, expect, it } from 'vitest'
import { ticTacToe } from '../../games/tic-tac-toe/net'
import { memoryPair, type Channel } from './channel'
import { GuestRoom } from './guest'
import { HostRoom } from './host'
import {
  encode,
  MAX_MEMBERS,
  type NetGame,
  type RefusedReason,
  type RoomView,
} from './protocol'

/**
 * The host and its guests, wired together with in-memory channels: the whole
 * room protocol, minus WebRTC.
 */

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A game where each player holds a secret only they may see. */
const secrets: NetGame<{ secrets: string[]; turn: number; mode: string }> = {
  seats: { min: 2, max: 3 },
  options: [
    {
      id: 'mode',
      label: 'Mode',
      choices: [
        { id: 'race', label: 'Race' },
        { id: 'coop', label: 'Co-op' },
      ],
    },
  ],
  init: (players, _rng, options) => ({
    secrets: Array.from({ length: players }, (_, i) => `secret-${i}`),
    turn: 0,
    mode: options.mode,
  }),
  toAct: (state) => [state.turn],
  apply: (state, player, action) => {
    if (action === 'boom') throw new Error('a bug in the game')
    if (action !== 'pass') return null
    return { ...state, turn: (player + 1) % state.secrets.length }
  },
  view: (state, player) => ({
    turn: state.turn,
    mode: state.mode,
    mine: player === null ? null : state.secrets[player],
  }),
}

const GAMES: Record<string, NetGame> = {
  'tic-tac-toe': ticTacToe as NetGame,
  secrets: secrets as NetGame,
}

function setup(rng = () => 0) {
  let hostView: RoomView | null = null
  const host = new HostRoom({
    code: 'ABCDEF',
    name: 'Hana',
    loadGame: async (id) => GAMES[id] ?? null,
    rng,
    computerDelayMs: 0,
    onChange: (view) => (hostView = view),
    newToken: (() => {
      let n = 0
      return () => `token-${++n}`
    })(),
  })

  const guests: Guest[] = []

  /** Connect a guest. Returns its handle; await `flush()` before reading. */
  function join(name: string, token?: string): Guest {
    const [hostEnd, guestEnd] = memoryPair()
    host.attach(hostEnd)
    const guest: Guest = {
      view: null,
      token: null,
      refused: null,
      closed: false,
      roomClosed: false,
      channel: guestEnd,
      room: null as unknown as GuestRoom,
      drop: () => guestEnd.close(),
    }
    guest.room = new GuestRoom(
      guestEnd,
      { name, token },
      {
        onWelcome: (t) => (guest.token = t),
        onView: (v) => (guest.view = v),
        onRefused: (r) => (guest.refused = r),
        onClose: () => (guest.closed = true),
        onRoomClosed: () => (guest.roomClosed = true),
      },
    )
    guests.push(guest)
    return guest
  }

  return {
    host,
    join,
    hostView: () => hostView!,
  }
}

interface Guest {
  view: RoomView | null
  token: string | null
  refused: RefusedReason | null
  closed: boolean
  roomClosed: boolean
  channel: Channel
  room: GuestRoom
  drop: () => void
}

describe('joining', () => {
  it('welcomes a guest and shows everyone the same people', async () => {
    const { join, hostView } = setup()
    const ana = join('Ana')
    await flush()

    expect(ana.token).toBe('token-1')
    expect(ana.view?.you).not.toBe('host')
    for (const view of [ana.view!, hostView()]) {
      expect(view.members.map((m) => m.name)).toEqual(['Hana', 'Ana'])
      expect(view.code).toBe('ABCDEF')
    }
  })

  it('refuses a guest on another protocol version', async () => {
    const { host } = setup()
    const [hostEnd, guestEnd] = memoryPair()
    host.attach(hostEnd)
    const received: string[] = []
    guestEnd.onmessage = (text) => received.push(text)
    guestEnd.send(JSON.stringify({ t: 'hello', v: 999, name: 'Old' }))
    await flush()
    expect(received.map((t) => JSON.parse(t))).toEqual([
      { t: 'refused', reason: 'version' },
    ])
  })

  it(`holds ${MAX_MEMBERS} people and refuses the next`, async () => {
    const { join, hostView } = setup()
    const guests = Array.from({ length: MAX_MEMBERS - 1 }, (_, i) =>
      join(`Guest ${i}`),
    )
    await flush()
    expect(guests.every((g) => g.view !== null)).toBe(true)
    expect(hostView().members).toHaveLength(MAX_MEMBERS)

    const late = join('Late')
    await flush()
    expect(late.refused).toBe('full')
  })

  it('ignores everything from a guest until it says hello', async () => {
    const { host, hostView } = setup()
    const [hostEnd, guestEnd] = memoryPair()
    host.attach(hostEnd)
    guestEnd.send(encode({ t: 'do', cmd: { k: 'pick', gameId: 'secrets' } }))
    guestEnd.send('garbage')
    await flush()
    expect(hostView()).toBeNull()
  })
})

describe('the lobby', () => {
  it('lets only the host choose the game and start', async () => {
    const { host, join, hostView } = setup()
    const ana = join('Ana')
    await flush()

    ana.room.do({ k: 'pick', gameId: 'secrets' })
    await flush()
    expect(hostView().gameId).toBeNull()

    await host.do({ k: 'pick', gameId: 'tic-tac-toe' })
    await flush()
    expect(ana.view?.gameId).toBe('tic-tac-toe')
    expect(ana.view?.seats).toHaveLength(2)

    ana.room.do({ k: 'sit', seat: 0 })
    await host.do({ k: 'sit', seat: 1 })
    ana.room.do({ k: 'start' })
    await flush()
    expect(ana.view?.playing).toBeNull()

    await host.do({ k: 'start' })
    await flush()
    expect(ana.view?.playing).not.toBeNull()
  })

  it('lets only the host set the game’s options, and starts with them', async () => {
    const { host, join, hostView } = setup()
    const ana = join('Ana')
    await flush()
    await host.do({ k: 'pick', gameId: 'secrets' })
    await flush()
    // A new pick starts from each option's first choice.
    expect(ana.view?.options).toEqual({ mode: 'race' })

    ana.room.do({ k: 'option', id: 'mode', value: 'coop' })
    await flush()
    expect(hostView().options).toEqual({ mode: 'race' })

    // Unknown options and choices are ignored.
    await host.do({ k: 'option', id: 'mode', value: 'chaos' })
    await host.do({ k: 'option', id: 'speed', value: 'fast' })
    expect(hostView().options).toEqual({ mode: 'race' })

    await host.do({ k: 'option', id: 'mode', value: 'coop' })
    await flush()
    expect(ana.view?.options).toEqual({ mode: 'coop' })

    ana.room.do({ k: 'sit', seat: 0 })
    await host.do({ k: 'sit', seat: 1 })
    await host.do({ k: 'start' })
    await flush()
    expect(ana.view?.playing?.view).toMatchObject({ mode: 'coop' })

    // Options are fixed once the game is under way.
    await host.do({ k: 'option', id: 'mode', value: 'race' })
    expect(hostView().options).toEqual({ mode: 'coop' })

    // Another game resets them to its own defaults.
    await host.do({ k: 'end' })
    await host.do({ k: 'pick', gameId: 'tic-tac-toe' })
    expect(hostView().options).toEqual({})
  })

  it('ignores an unknown game', async () => {
    const { host, hostView } = setup()
    await host.do({ k: 'pick', gameId: 'no-such-game' })
    expect(hostView()).toBeNull()
  })

  it('seats people one to a seat, and lets them move or stand', async () => {
    const { host, join } = setup()
    const ana = join('Ana')
    const ben = join('Ben')
    await flush()
    await host.do({ k: 'pick', gameId: 'secrets' })

    ana.room.do({ k: 'sit', seat: 0 })
    await flush()
    ben.room.do({ k: 'sit', seat: 0 })
    await flush()
    const anaId = ana.view!.you
    expect(ben.view?.seats[0]).toEqual({ kind: 'member', id: anaId })

    ana.room.do({ k: 'sit', seat: 2 })
    await flush()
    expect(ben.view?.seats.map((s) => s.kind)).toEqual([
      'empty',
      'empty',
      'member',
    ])

    ana.room.do({ k: 'sit', seat: null })
    await flush()
    expect(ben.view?.seats.every((s) => s.kind === 'empty')).toBe(true)
  })

  it('needs the minimum number of players, and computers count', async () => {
    const { host, hostView } = setup()
    await host.do({ k: 'pick', gameId: 'tic-tac-toe' })
    await host.do({ k: 'sit', seat: 0 })
    await host.do({ k: 'start' })
    expect(hostView().playing).toBeNull()

    await host.do({ k: 'computer', seat: 1, difficulty: 'easy' })
    await host.do({ k: 'start' })
    expect(hostView().playing?.players.map((p) => p.kind)).toEqual([
      'member',
      'computer',
    ])
  })

  it('offers no computer seats for a game without a computer player', async () => {
    const { host, hostView } = setup()
    await host.do({ k: 'pick', gameId: 'secrets' })
    await host.do({ k: 'computer', seat: 1, difficulty: 'easy' })
    expect(hostView().seats[1]).toEqual({ kind: 'empty' })
  })

  it('frees the seat of someone who leaves the lobby', async () => {
    const { host, join, hostView } = setup()
    const ana = join('Ana')
    await flush()
    await host.do({ k: 'pick', gameId: 'secrets' })
    ana.room.do({ k: 'sit', seat: 0 })
    await flush()
    ana.drop()
    await flush()
    expect(hostView().seats[0]).toEqual({ kind: 'empty' })
    expect(hostView().members).toHaveLength(1)
  })
})

describe('playing', () => {
  async function started() {
    const room = setup()
    const ana = room.join('Ana')
    await flush()
    await room.host.do({ k: 'pick', gameId: 'tic-tac-toe' })
    await room.host.do({ k: 'sit', seat: 0 })
    ana.room.do({ k: 'sit', seat: 1 })
    await flush()
    await room.host.do({ k: 'start' })
    await flush()
    return { ...room, ana }
  }

  it('applies legal moves from either side and refuses the rest', async () => {
    const { host, ana, hostView } = await started()
    // rng 0 makes player 0 (the host) the toss winner.
    expect(hostView().playing?.toAct).toEqual([0])
    expect(ana.view?.playing?.you).toBe(1)

    ana.room.do({ k: 'act', action: { type: 'mark', mark: 'O' } })
    await flush()
    expect(hostView().playing?.toAct).toEqual([0])

    await host.do({ k: 'act', action: { type: 'mark', mark: 'X' } })
    await host.do({ k: 'act', action: { type: 'place', index: 0 } })
    await flush()
    expect(ana.view?.playing?.toAct).toEqual([1])

    // Out of turn, onto a taken cell, and plain nonsense: all ignored.
    await host.do({ k: 'act', action: { type: 'place', index: 1 } })
    ana.room.do({ k: 'act', action: { type: 'place', index: 0 } })
    ana.room.do({ k: 'act', action: { type: 'place', index: 42 } })
    ana.room.do({ k: 'act', action: 'nonsense' })
    await flush()

    ana.room.do({ k: 'act', action: { type: 'place', index: 4 } })
    await flush()
    const cells = (hostView().playing?.view as { board: { cells: unknown[] } })
      .board.cells
    expect(cells).toEqual(['X', null, null, null, 'O', null, null, null, null])
    expect(ana.view?.playing?.view).toEqual(hostView().playing?.view)
  })

  it('plays a computer seat on its own', async () => {
    const { host, hostView } = setup()
    await host.do({ k: 'pick', gameId: 'tic-tac-toe' })
    await host.do({ k: 'sit', seat: 0 })
    await host.do({ k: 'computer', seat: 1, difficulty: 'hard' })
    await host.do({ k: 'start' })
    await host.do({ k: 'act', action: { type: 'mark', mark: 'X' } })
    await host.do({ k: 'act', action: { type: 'place', index: 4 } })
    await flush()
    await flush()
    const cells = (hostView().playing?.view as { board: { cells: unknown[] } })
      .board.cells
    expect(cells.filter((c) => c === 'O')).toHaveLength(1)
    expect(hostView().playing?.toAct).toEqual([0])
  })

  it('shows each player only their own secrets, and watchers none', async () => {
    const { host, join } = setup()
    const ana = join('Ana')
    const ben = join('Ben')
    const cal = join('Cal')
    await flush()
    await host.do({ k: 'pick', gameId: 'secrets' })
    ana.room.do({ k: 'sit', seat: 0 })
    ben.room.do({ k: 'sit', seat: 1 })
    await flush()
    await host.do({ k: 'start' })
    await flush()

    expect(ana.view?.playing?.view).toEqual({
      turn: 0,
      mode: 'race',
      mine: 'secret-0',
    })
    expect(ben.view?.playing?.view).toEqual({
      turn: 0,
      mode: 'race',
      mine: 'secret-1',
    })
    expect(cal.view?.playing).toMatchObject({ you: null, view: { mine: null } })

    cal.room.do({ k: 'act', action: 'pass' })
    await flush()
    expect(ana.view?.playing?.toAct).toEqual([0])
  })

  it('survives a game that throws on a bad action', async () => {
    const { host, join } = setup()
    const ana = join('Ana')
    await flush()
    await host.do({ k: 'pick', gameId: 'secrets' })
    await host.do({ k: 'sit', seat: 0 })
    ana.room.do({ k: 'sit', seat: 1 })
    await flush()
    await host.do({ k: 'start' })
    await host.do({ k: 'act', action: 'boom' })
    await host.do({ k: 'act', action: 'pass' })
    await flush()
    expect(ana.view?.playing?.toAct).toEqual([1])
  })

  it('holds a dropped player’s seat and gives it back when they return', async () => {
    const { join, ana, hostView } = await started()
    const anaId = ana.view!.you
    ana.drop()
    await flush()
    expect(hostView().playing?.players[1]).toMatchObject({
      name: 'Ana',
      connected: false,
    })

    const back = join('Ana again', ana.token!)
    await flush()
    expect(back.view?.you).toBe(anaId)
    expect(back.view?.playing?.you).toBe(1)
    expect(hostView().playing?.players[1].connected).toBe(true)
  })

  it('sends everyone back to the lobby when the host ends the game', async () => {
    const { host, ana, hostView } = await started()
    ana.drop()
    await flush()
    await host.do({ k: 'end' })
    await flush()
    expect(hostView().playing).toBeNull()
    // Ana dropped mid-game, so ending it gives up her seat.
    expect(hostView().seats[1]).toEqual({ kind: 'empty' })
    expect(hostView().members).toHaveLength(1)
  })
})

describe('closing', () => {
  it('tells every guest the room is closed, then hangs up', async () => {
    const { host, join } = setup()
    const ana = join('Ana')
    const ben = join('Ben')
    await flush()
    host.close()
    await flush()
    for (const guest of [ana, ben]) {
      expect(guest.roomClosed).toBe(true)
      expect(guest.closed).toBe(true)
    }
  })
})
