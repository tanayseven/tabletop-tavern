/**
 * The room registry, with no sockets in it so it can be tested on its own.
 *
 * A room exists exactly as long as its host's connection to this server. The
 * game itself never passes through here: once the WebRTC connection between a
 * host and a guest is up, all their traffic goes peer to peer. This only
 * forwards the handful of messages needed to set that connection up.
 */

/** No I or O, which read as 1 and 0; no digits at all, so a code is easy to say. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export const CODE_LENGTH = 6

/** The host plus nine guests: the room size players were promised. */
export const MAX_GUESTS = 9

export const HOST = 'host'

export interface Peer<S> {
  id: string
  socket: S
  room: string
}

export interface Room<S> {
  code: string
  host: Peer<S>
  guests: Map<string, Peer<S>>
}

export type JoinResult<S> =
  | { ok: true; peer: Peer<S>; room: Room<S> }
  | { ok: false; code: 'no-room' | 'full' }

export class Rooms<S> {
  private readonly rooms = new Map<string, Room<S>>()
  private nextGuest = 1
  private readonly random: () => number
  readonly maxRooms: number

  // No parameter properties: Node runs this file by stripping the types, and
  // that only works for syntax that is purely types.
  constructor(random: () => number = Math.random, maxRooms = 2000) {
    this.random = random
    this.maxRooms = maxRooms
  }

  get size(): number {
    return this.rooms.size
  }

  get(code: string): Room<S> | undefined {
    return this.rooms.get(code)
  }

  /** A new room with `socket` as its host, or `null` when the server is full. */
  create(socket: S): Room<S> | null {
    if (this.rooms.size >= this.maxRooms) return null
    let code = this.newCode()
    // A collision is vanishingly rare (24^6 codes), but cheap to rule out.
    while (this.rooms.has(code)) code = this.newCode()
    const room: Room<S> = {
      code,
      host: { id: HOST, socket, room: code },
      guests: new Map(),
    }
    this.rooms.set(code, room)
    return room
  }

  join(code: string, socket: S): JoinResult<S> {
    const room = this.rooms.get(normaliseCode(code))
    if (!room) return { ok: false, code: 'no-room' }
    if (room.guests.size >= MAX_GUESTS) return { ok: false, code: 'full' }
    const peer: Peer<S> = {
      id: `g${this.nextGuest++}`,
      socket,
      room: room.code,
    }
    room.guests.set(peer.id, peer)
    return { ok: true, peer, room }
  }

  /**
   * Forget a peer. A departing host closes its room, and the guests still in
   * it are returned so they can be told; a departing guest leaves the room up.
   */
  leave(peer: Peer<S>): { closed: Room<S> | null; room: Room<S> | null } {
    const room = this.rooms.get(peer.room)
    if (!room) return { closed: null, room: null }
    if (peer.id === HOST) {
      if (room.host !== peer) return { closed: null, room: null }
      this.rooms.delete(room.code)
      return { closed: room, room }
    }
    room.guests.delete(peer.id)
    return { closed: null, room }
  }

  /** Who `from` may send to: guests only reach the host, the host any guest. */
  recipient(from: Peer<S>, to: unknown): Peer<S> | null {
    const room = this.rooms.get(from.room)
    if (!room || typeof to !== 'string') return null
    if (from.id === HOST) return room.guests.get(to) ?? null
    return to === HOST ? room.host : null
  }

  private newCode(): string {
    let code = ''
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)]
    }
    return code
  }
}

/** Codes are shown in capitals, but typed however the player types them. */
export function normaliseCode(code: string): string {
  return code.trim().toUpperCase()
}
