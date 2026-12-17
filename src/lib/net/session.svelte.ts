import { findGame } from '../games'
import { signalUrl } from './config'
import { GuestRoom } from './guest'
import { HostRoom } from './host'
import { guestPeer, hostPeers } from './peer'
import type { Command, NetGame, RoomView } from './protocol'
import { hostRoom, joinRoom, SignalFailure, type SignalSession } from './signal'

/**
 * The one online room this window is in, if any, as reactive state for the UI.
 *
 * It lives at module level rather than in a component so that moving between
 * screens (lobby, game, back to lobby) never drops the connection. Leaving is
 * explicit.
 */

export type Failure =
  'no-room' | 'full' | 'busy' | 'version' | 'offline' | 'unreachable' | 'closed'

export type Status =
  | { kind: 'idle' }
  | { kind: 'connecting' }
  | { kind: 'ready' }
  | { kind: 'reconnecting' }
  | { kind: 'failed'; reason: Failure }

const NAME_KEY = 'tavern.name'
const tokenKey = (code: string) => `tavern.room.${code}`

/** How long a guest keeps trying to get back to a host after a drop. */
const RECONNECT_FOR_MS = 120_000
const RECONNECT_EVERY_MS = 3_000

const state = $state({
  status: { kind: 'idle' } as Status,
  view: null as RoomView | null,
  role: null as 'host' | 'guest' | null,
  /** Host only: the signalling server dropped, so nobody new can join. */
  signalLost: false,
})

let current: {
  close(): void
  do(cmd: Command): void
} | null = null

export async function loadNetGame(id: string): Promise<NetGame | null> {
  const entry = findGame(id)
  if (!entry?.online) return null
  return (await entry.online()).game
}

function failure(error: unknown): Failure {
  if (error instanceof SignalFailure) {
    return error.code === 'bad-request' ? 'offline' : error.code
  }
  return 'unreachable'
}

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name)
  } catch {
    // Not remembering the name is no reason to fail.
  }
}

function reset() {
  current?.close()
  current = null
  state.view = null
  state.role = null
  state.signalLost = false
}

/** Open a new room with this window as its host. Resolves with the code. */
export async function host(name: string): Promise<string | null> {
  reset()
  saveName(name)
  state.status = { kind: 'connecting' }

  let room: HostRoom | null = null
  let peers: ReturnType<typeof hostPeers> | null = null
  let signal: SignalSession
  try {
    signal = await hostRoom(signalUrl(), {
      onPeerJoined: (id) => peers?.peerJoined(id),
      onPeerLeft: (id) => peers?.peerLeft(id),
      onSignal: (from, data) => peers?.signal(from, data),
      onDisconnect: () => {
        if (current) state.signalLost = true
      },
    })
  } catch (error) {
    state.status = { kind: 'failed', reason: failure(error) }
    return null
  }

  room = new HostRoom({
    code: signal.room,
    name,
    loadGame: loadNetGame,
    onChange: (view) => {
      if (current) state.view = view
    },
  })
  peers = hostPeers(signal, (_, channel) => room?.attach(channel))

  const hosted = room
  current = {
    close: () => {
      hosted.close()
      // A moment for the goodbye to reach everyone before the connections go.
      setTimeout(() => {
        peers?.close()
        signal.close()
      }, 500)
    },
    do: (cmd) => void hosted.do(cmd),
  }
  state.role = 'host'
  state.view = hosted.viewFor('host')
  state.status = { kind: 'ready' }
  return signal.room
}

/** Join someone else's room by its code. */
export async function join(code: string, name: string): Promise<void> {
  reset()
  saveName(name)
  state.status = { kind: 'connecting' }
  state.role = 'guest'

  let active = true
  let guest: GuestRoom | null = null
  let closeLink: (() => void) | null = null
  let reconnectingSince: number | null = null

  current = {
    close: () => {
      active = false
      guest?.close()
      closeLink?.()
    },
    do: (cmd) => guest?.do(cmd),
  }

  const token = () => {
    try {
      return sessionStorage.getItem(tokenKey(code.toUpperCase())) ?? undefined
    } catch {
      return undefined
    }
  }

  // One attempt to reach the host: signalling, then WebRTC, then hello.
  const connect = async (): Promise<void> => {
    let peer: ReturnType<typeof guestPeer> | null = null
    const signal = await joinRoom(signalUrl(), code, {
      onSignal: (from, data) => peer?.signal(from, data),
      onRoomClosed: () => {
        if (!active) return
        active = false
        guest?.close()
        state.status = { kind: 'failed', reason: 'closed' }
      },
    })
    peer = guestPeer(signal)
    closeLink = () => {
      peer?.close()
      signal.close()
    }
    let channel
    try {
      channel = await peer.channel
    } catch (error) {
      closeLink()
      throw error
    }
    if (!active) {
      channel.close()
      closeLink()
      return
    }
    guest = new GuestRoom(
      channel,
      { name, token: token() },
      {
        onWelcome: (t) => {
          try {
            sessionStorage.setItem(tokenKey(signal.room), t)
          } catch {
            // Without the token a reconnect just arrives as someone new.
          }
        },
        onView: (view) => {
          if (!active) return
          reconnectingSince = null
          state.view = view
          state.status = { kind: 'ready' }
        },
        onRoomClosed: () => {
          active = false
          guest?.close()
          closeLink?.()
          state.status = { kind: 'failed', reason: 'closed' }
        },
        onRefused: (reason) => {
          active = false
          guest?.close()
          closeLink?.()
          state.status = { kind: 'failed', reason }
        },
        onClose: () => {
          closeLink?.()
          if (!active) return
          reconnectingSince ??= Date.now()
          state.status = { kind: 'reconnecting' }
          void retry()
        },
      },
    )
  }

  const retry = async () => {
    while (active) {
      await new Promise((r) => setTimeout(r, RECONNECT_EVERY_MS))
      if (!active) return
      try {
        await connect()
        return
      } catch (error) {
        const reason = failure(error)
        const gaveUp =
          reason === 'no-room' ||
          Date.now() - (reconnectingSince ?? Date.now()) > RECONNECT_FOR_MS
        if (gaveUp) {
          active = false
          state.status = {
            kind: 'failed',
            reason: reason === 'no-room' ? 'closed' : reason,
          }
          return
        }
      }
    }
  }

  try {
    await connect()
  } catch (error) {
    if (!active) return
    active = false
    state.status = { kind: 'failed', reason: failure(error) }
  }
}

export function send(cmd: Command) {
  current?.do(cmd)
}

export function leave() {
  reset()
  state.status = { kind: 'idle' }
}

export const online = {
  get status(): Status {
    return state.status
  },
  get view(): RoomView | null {
    return state.view
  },
  get role(): 'host' | 'guest' | null {
    return state.role
  },
  get signalLost(): boolean {
    return state.signalLost
  },
}
