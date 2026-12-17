import type { IceServer } from './peer'

/**
 * The client for the signalling server (server/signal). It introduces the
 * host and a guest so their browsers can open a WebRTC connection; after
 * that, nothing about the game passes through it.
 */

/** How long to wait for the server before falling back to invite links. */
const CONNECT_TIMEOUT_MS = 6_000

export type SignalError =
  'no-room' | 'full' | 'busy' | 'bad-request' | 'offline'

export interface SignalHandlers {
  /** Host only: a guest's browser has arrived and wants an offer. */
  onPeerJoined?: (id: string) => void
  /** Host only: a guest's signalling socket closed. */
  onPeerLeft?: (id: string) => void
  onSignal?: (from: string, data: unknown) => void
  /** Guests only: the host left, so the room is gone. */
  onRoomClosed?: () => void
  /** The socket to the signalling server dropped. */
  onDisconnect?: () => void
}

export class SignalFailure extends Error {
  readonly code: SignalError
  constructor(code: SignalError) {
    super(`signalling failed: ${code}`)
    this.code = code
  }
}

export interface SignalSession {
  room: string
  /** `host` for the host; the server-assigned id for a guest. */
  id: string
  ice: IceServer[]
  send(to: string, data: unknown): void
  close(): void
}

type Message = Record<string, unknown>

/** Open a room as its host. */
export function hostRoom(
  url: string,
  handlers: SignalHandlers,
): Promise<SignalSession> {
  return open(url, { t: 'create' }, handlers)
}

/** Join an existing room by its code. */
export function joinRoom(
  url: string,
  code: string,
  handlers: SignalHandlers,
): Promise<SignalSession> {
  return open(url, { t: 'join', room: code }, handlers)
}

function open(
  url: string,
  first: Message,
  handlers: SignalHandlers,
): Promise<SignalSession> {
  return new Promise((resolve, reject) => {
    let socket: WebSocket
    try {
      socket = new WebSocket(url)
    } catch {
      reject(new SignalFailure('offline'))
      return
    }
    let session: SignalSession | null = null
    // A server behind a firewall that drops packets would otherwise leave the
    // socket connecting for minutes.
    const timer = setTimeout(() => {
      if (session) return
      socket.onclose = null
      socket.close()
      reject(new SignalFailure('offline'))
    }, CONNECT_TIMEOUT_MS)

    socket.onopen = () => socket.send(JSON.stringify(first))
    socket.onerror = () => {
      if (session) return
      clearTimeout(timer)
      reject(new SignalFailure('offline'))
    }
    socket.onclose = () => {
      if (!session) {
        clearTimeout(timer)
        reject(new SignalFailure('offline'))
      } else handlers.onDisconnect?.()
    }
    socket.onmessage = (event) => {
      let message: Message
      try {
        message = JSON.parse(String(event.data)) as Message
      } catch {
        return
      }
      switch (message.t) {
        case 'created':
        case 'joined':
          session = {
            room: String(message.room),
            id: message.t === 'created' ? 'host' : String(message.id),
            ice: Array.isArray(message.ice) ? (message.ice as IceServer[]) : [],
            send: (to, data) => {
              if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ t: 'signal', to, data }))
              }
            },
            close: () => {
              socket.onclose = null
              socket.close()
            },
          }
          clearTimeout(timer)
          resolve(session)
          return
        case 'error':
          if (!session) {
            clearTimeout(timer)
            reject(new SignalFailure(message.code as SignalError))
            socket.onclose = null
            socket.close()
          }
          return
        case 'peer-joined':
          handlers.onPeerJoined?.(String(message.id))
          return
        case 'peer-left':
          handlers.onPeerLeft?.(String(message.id))
          return
        case 'signal':
          handlers.onSignal?.(String(message.from), message.data)
          return
        case 'closed':
          handlers.onRoomClosed?.()
          return
      }
    }
  })
}
