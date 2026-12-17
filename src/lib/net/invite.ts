import { PROTOCOL_VERSION } from './protocol'

/**
 * Invites and replies: how two devices swap WebRTC connection details with no
 * server between them.
 *
 * The host makes one invite per guest. It carries the host's offer, and goes
 * out as a link through whatever the people already use to talk. The guest's
 * device answers with a reply code, which they send back and the host pastes
 * in. Both are deflated and base64url-encoded so they survive being pasted
 * into chat apps and URLs.
 */

export interface Invite {
  v: number
  /** The room's code, so a returning guest can find their rejoin token. */
  room: string
  /** Matches the reply to the invite it answers. */
  id: string
  sdp: string
}

export interface Reply {
  v: number
  id: string
  sdp: string
}

const ROOM = /^[A-Z]{6}$/
const ID = /^[a-z0-9]{1,12}$/
const SDP_MAX = 16_000

async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  // Not awaited: the writes only finish as the other end is read.
  const writer = stream.writable.getWriter()
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {})
  writer.close().catch(() => {})
  return new Uint8Array(await new Response(stream.readable).arrayBuffer())
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

async function pack(value: object): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value))
  return toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))
}

async function unpack(text: string): Promise<Record<string, unknown> | null> {
  // Chat apps wrap long text and add stray spaces; none of it is meaningful.
  const bytes = fromBase64Url(text.replace(/\s+/g, ''))
  if (!bytes) return null
  try {
    const json = await pipe(bytes, new DecompressionStream('deflate-raw'))
    if (json.length > SDP_MAX * 2) return null
    const value: unknown = JSON.parse(new TextDecoder().decode(json))
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function sdpOf(value: unknown): string | null {
  return typeof value === 'string' && value.length <= SDP_MAX ? value : null
}

export function encodeInvite(invite: Omit<Invite, 'v'>): Promise<string> {
  return pack({ v: PROTOCOL_VERSION, ...invite })
}

/**
 * Null if this isn't an invite at all. The version is returned as found, so
 * the caller can tell an old link from a broken one.
 */
export async function decodeInvite(text: string): Promise<Invite | null> {
  const value = await unpack(text)
  if (!value) return null
  const { v, room, id } = value
  const sdp = sdpOf(value.sdp)
  if (typeof v !== 'number' || !sdp) return null
  if (typeof room !== 'string' || !ROOM.test(room)) return null
  if (typeof id !== 'string' || !ID.test(id)) return null
  return { v, room, id, sdp }
}

export function encodeReply(reply: Omit<Reply, 'v'>): Promise<string> {
  return pack({ v: PROTOCOL_VERSION, ...reply })
}

export async function decodeReply(text: string): Promise<Reply | null> {
  const value = await unpack(text)
  if (!value) return null
  const { v, id } = value
  const sdp = sdpOf(value.sdp)
  if (typeof v !== 'number' || !sdp) return null
  if (typeof id !== 'string' || !ID.test(id)) return null
  return { v, id, sdp }
}

/**
 * The invite in a link, or in anything pasted that contains one. Accepts the
 * whole link, or just the part from `#/online/` on.
 */
export function inviteFromLink(
  text: string,
): { room: string; invite: string } | null {
  const match = /#\/online\/([A-Za-z]{6})\/([A-Za-z0-9_-]+)/.exec(
    text.replace(/\s+/g, ''),
  )
  return match ? { room: match[1].toUpperCase(), invite: match[2] } : null
}
