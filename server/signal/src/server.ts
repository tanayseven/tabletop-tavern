import { randomInt } from 'node:crypto'
import { WebSocketServer, type WebSocket } from 'ws'
import { HOST, Rooms, type Peer } from './rooms.ts'

/**
 * The wire format, JSON over a WebSocket.
 *
 * Client to server:
 *   { t: 'create' }                    become the host of a new room
 *   { t: 'join', room }                join a room as a guest
 *   { t: 'signal', to, data }          forward `data` to one peer in the room
 *
 * Server to client:
 *   { t: 'created', room, ice }        you host `room`
 *   { t: 'joined', room, id, ice }     you are guest `id` in `room`
 *   { t: 'peer-joined', id }           (host only) a guest arrived
 *   { t: 'peer-left', id }             (host only) a guest's socket closed
 *   { t: 'signal', from, data }        forwarded from a peer
 *   { t: 'closed' }                    (guests only) the host left
 *   { t: 'error', code }               no-room | full | busy | bad-request
 *
 * `ice` is the list of STUN/TURN servers the browsers should use, so the
 * relay can change without shipping a new app.
 */

export interface SignalOptions {
  port: number
  host?: string
  ice: RTCIceServerLike[]
  /** Largest accepted message. An offer with its candidates is a few KB. */
  maxPayload?: number
  /** Messages a socket may send per second before it is cut off. */
  rateLimit?: number
  /** How often to ping sockets and drop the ones that don't answer. */
  heartbeatMs?: number
  log?: (line: string) => void
}

export interface RTCIceServerLike {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface SignalServer {
  port: number
  rooms: Rooms<WebSocket>
  close(): Promise<void>
}

interface Session {
  peer: Peer<WebSocket> | null
  alive: boolean
  tokens: number
  refilled: number
}

export function startSignalServer(
  options: SignalOptions,
): Promise<SignalServer> {
  const {
    ice,
    maxPayload = 16 * 1024,
    rateLimit = 50,
    heartbeatMs = 30_000,
    log = () => {},
  } = options
  // Room codes are the only thing standing between a stranger and a room, so
  // they come from the CSPRNG rather than Math.random.
  const rooms = new Rooms<WebSocket>(() => randomInt(0, 2 ** 32) / 2 ** 32)
  const sessions = new Map<WebSocket, Session>()

  const wss = new WebSocketServer({
    port: options.port,
    host: options.host,
    maxPayload,
  })

  const send = (socket: WebSocket, message: object) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
  }

  wss.on('connection', (socket: WebSocket) => {
    const session: Session = {
      peer: null,
      alive: true,
      tokens: rateLimit,
      refilled: Date.now(),
    }
    sessions.set(socket, session)
    socket.on('pong', () => (session.alive = true))

    socket.on('message', (raw, isBinary) => {
      if (!withinRate(session, rateLimit)) {
        socket.close(1008, 'rate')
        return
      }
      const message = isBinary ? null : parse(raw.toString())
      if (!message) {
        send(socket, { t: 'error', code: 'bad-request' })
        return
      }
      handle(socket, session, message)
    })

    socket.on('close', () => {
      sessions.delete(socket)
      const peer = session.peer
      if (!peer) return
      const { closed, room } = rooms.leave(peer)
      if (closed) {
        for (const guest of closed.guests.values()) {
          send(guest.socket, { t: 'closed' })
        }
        log(`room ${closed.code} closed`)
      } else if (room) {
        send(room.host.socket, { t: 'peer-left', id: peer.id })
      }
    })
  })

  function handle(
    socket: WebSocket,
    session: Session,
    message: Record<string, unknown>,
  ) {
    switch (message.t) {
      case 'create': {
        if (session.peer)
          return send(socket, { t: 'error', code: 'bad-request' })
        const room = rooms.create(socket)
        if (!room) return send(socket, { t: 'error', code: 'busy' })
        session.peer = room.host
        send(socket, { t: 'created', room: room.code, ice })
        log(`room ${room.code} opened`)
        return
      }
      case 'join': {
        if (session.peer || typeof message.room !== 'string') {
          return send(socket, { t: 'error', code: 'bad-request' })
        }
        const result = rooms.join(message.room, socket)
        if (!result.ok) return send(socket, { t: 'error', code: result.code })
        session.peer = result.peer
        send(socket, {
          t: 'joined',
          room: result.room.code,
          id: result.peer.id,
          ice,
        })
        send(result.room.host.socket, { t: 'peer-joined', id: result.peer.id })
        return
      }
      case 'signal': {
        const from = session.peer
        const to = from ? rooms.recipient(from, message.to) : null
        if (!from || !to)
          return send(socket, { t: 'error', code: 'bad-request' })
        send(to.socket, { t: 'signal', from: from.id, data: message.data })
        return
      }
      default:
        send(socket, { t: 'error', code: 'bad-request' })
    }
  }

  const heartbeat = setInterval(() => {
    for (const [socket, session] of sessions) {
      if (!session.alive) {
        socket.terminate()
        continue
      }
      session.alive = false
      socket.ping()
    }
  }, heartbeatMs)
  heartbeat.unref()

  return new Promise((resolve, reject) => {
    wss.once('error', reject)
    wss.once('listening', () => {
      const address = wss.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({
        port,
        rooms,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat)
            for (const socket of sessions.keys()) socket.terminate()
            wss.close(() => done())
          }),
      })
    })
  })
}

function parse(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** A token bucket: `limit` messages a second, with bursts up to `limit`. */
function withinRate(session: Session, limit: number): boolean {
  const now = Date.now()
  session.tokens = Math.min(
    limit,
    session.tokens + ((now - session.refilled) / 1000) * limit,
  )
  session.refilled = now
  if (session.tokens < 1) return false
  session.tokens -= 1
  return true
}

export { HOST }
