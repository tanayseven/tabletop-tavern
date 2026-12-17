import { findGame } from '../games'
import { iceServers, inviteLink, signalUrl } from './config'
import type { Channel } from './channel'
import { GuestRoom } from './guest'
import { HostRoom } from './host'
import { decodeInvite, decodeReply, encodeInvite, encodeReply } from './invite'
import {
  answerInvite,
  createInvite,
  type GuestAnswer,
  type HostInvite,
  type IceServer,
} from './peer'
import {
  MAX_MEMBERS,
  PROTOCOL_VERSION,
  type Command,
  type NetGame,
  type RoomView,
} from './protocol'
import { hostRoom, joinRoom, SignalFailure, type SignalSession } from './signal'

/**
 * The one online room this window is in, if any, as reactive state for the UI.
 *
 * It lives at module level rather than in a component so that moving between
 * screens (lobby, game, back to lobby) never drops the connection. Leaving is
 * explicit.
 *
 * Two ways in, one kind of connection. Normally the signalling server
 * introduces devices, so the host shares the room's link and anyone who opens
 * it joins. When the server can't be reached the host falls back to invites:
 * a single-use link per guest, answered by a reply code the host pastes in
 * (see invite.ts). Either way the host's offer and the guest's answer are the
 * same complete descriptions from peer.ts; the server only carries them.
 */

export type Failure =
  | 'bad-invite'
  | 'no-room'
  | 'full'
  | 'busy'
  | 'offline'
  | 'version'
  | 'unreachable'
  | 'expired'
  | 'lost'
  | 'closed'

export type Status =
  | { kind: 'idle' }
  | { kind: 'connecting' }
  /** Guest by invite: making the reply code. */
  | { kind: 'answering' }
  /** Guest by invite: showing the reply code until the host connects. */
  | { kind: 'replied'; reply: string }
  | { kind: 'ready' }
  /** Guest by room link: lost the host, trying to get back. */
  | { kind: 'reconnecting' }
  | { kind: 'failed'; reason: Failure }

/**
 * How guests get in: `link` through the server and the room's link, `invite`
 * by the one-at-a-time exchange.
 */
export type Mode = 'link' | 'invite'

/** One invite the host has made and not yet seen used. */
export interface PendingInvite {
  id: string
  link: string
  state: 'waiting' | 'connecting' | 'failed'
}

export type ReplyResult = 'connecting' | 'not-a-reply' | 'no-invite' | 'version'

const NAME_KEY = 'tavern.name'
const tokenKey = (code: string) => `tavern.room.${code}`

/** How long an invite guest's reply code stays good. */
const REPLY_WAIT_MS = 15 * 60_000
/** How long a pasted reply, or a host's offer, gets to become a connection. */
const CONNECT_MS = 20_000
/** How long a room-link guest keeps trying to get back to the host. */
const RECONNECT_FOR_MS = 120_000
const RECONNECT_EVERY_MS = 3_000

const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const ID_CHARACTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'

const state = $state({
  status: { kind: 'idle' } as Status,
  view: null as RoomView | null,
  role: null as 'host' | 'guest' | null,
  mode: null as Mode | null,
  /** Host only: the server dropped, so the room link stopped working. */
  signalLost: false,
  /** Host only. */
  invites: [] as PendingInvite[],
})

let current: {
  close(): void
  do(cmd: Command): void
} | null = null

/**
 * Host only: the connection behind every invite, by id. A used invite's
 * connection carries that guest's channel, so it stays until the room closes.
 * Not reactive on purpose: the UI reads `state.invites`, never this.
 */
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const hostInvites = new Map<string, HostInvite>()
let hosted: HostRoom | null = null
/** Host only: the ICE servers invites use (the server's, when it gave any). */
let hostIce: IceServer[] = []

export async function loadNetGame(id: string): Promise<NetGame | null> {
  const entry = findGame(id)
  if (!entry?.online) return null
  return (await entry.online()).game
}

function randomFrom(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  // 256 isn't a multiple of every alphabet's size; the bias is far too small
  // to matter for codes that only need to differ from each other.
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

function failure(error: unknown): Failure {
  if (error instanceof SignalFailure) {
    return error.code === 'bad-request' ? 'offline' : error.code
  }
  return 'unreachable'
}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

/** The `{ offer }` or `{ answer }` one device sends the other via the server. */
function description(data: unknown, key: 'offer' | 'answer'): string | null {
  if (!data || typeof data !== 'object') return null
  const sdp = (data as Record<string, unknown>)[key]
  return typeof sdp === 'string' && sdp.length <= 16_000 ? sdp : null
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

function savedToken(room: string): string | undefined {
  try {
    return sessionStorage.getItem(tokenKey(room)) ?? undefined
  } catch {
    return undefined
  }
}

function reset() {
  current?.close()
  current = null
  hosted = null
  state.view = null
  state.role = null
  state.mode = null
  state.signalLost = false
  state.invites = []
}

function patchInvite(id: string, change: Partial<PendingInvite>) {
  state.invites = state.invites.map((invite) =>
    invite.id === id ? { ...invite, ...change } : invite,
  )
}

/**
 * Open a new room with this window as its host. Resolves with its code. Uses
 * the server if it answers, and invites if not.
 */
export async function host(name: string): Promise<string> {
  reset()
  saveName(name)
  state.status = { kind: 'connecting' }

  let room: HostRoom | null = null
  // Guests the server introduced, by their server id.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const peers = new Map<string, HostInvite>()
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const connected = new Set<string>()

  const dropPeer = (id: string) => {
    peers.get(id)?.close()
    peers.delete(id)
    connected.delete(id)
  }

  let signal: SignalSession | null = null
  const offerTo = async (id: string) => {
    if (!signal) return
    dropPeer(id)
    const invite = await createInvite(signal.ice)
    if (!room || hosted !== room) {
      invite.close()
      return
    }
    peers.set(id, invite)
    signal.send(id, { offer: invite.offer })
    const attachTo = room
    invite.channel.then(
      (channel) => {
        if (hosted !== attachTo) return channel.close()
        connected.add(id)
        attachTo.attach(channel)
      },
      () => {
        if (peers.get(id) === invite) peers.delete(id)
      },
    )
  }

  try {
    signal = await hostRoom(signalUrl(), {
      onPeerJoined: (id) => void offerTo(id).catch(() => dropPeer(id)),
      // A guest's server connection closing doesn't end their open data
      // channel, so only connections that never got going are dropped.
      onPeerLeft: (id) => {
        if (!connected.has(id)) dropPeer(id)
      },
      onSignal: (from, data) => {
        const answer = description(data, 'answer')
        if (answer)
          void peers
            .get(from)
            ?.accept(answer)
            .catch(() => {})
      },
      onDisconnect: () => {
        if (room && hosted === room) state.signalLost = true
      },
    })
  } catch {
    signal = null
  }

  const code = signal?.room ?? randomFrom(ROOM_LETTERS, 6)
  const opened = new HostRoom({
    code,
    name,
    loadGame: loadNetGame,
    onChange: (view) => {
      if (hosted === opened) state.view = view
    },
  })
  room = opened
  hosted = opened
  hostIce = signal?.ice.length ? signal.ice : iceServers()
  const link = signal
  current = {
    close: () => {
      opened.close()
      const open = [...hostInvites.values(), ...peers.values()]
      hostInvites.clear()
      peers.clear()
      // A moment for the goodbye to reach everyone before the connections go.
      setTimeout(() => {
        open.forEach((invite) => invite.close())
        link?.close()
      }, 500)
    },
    do: (cmd) => void opened.do(cmd),
  }
  state.role = 'host'
  state.mode = signal ? 'link' : 'invite'
  state.view = opened.viewFor('host')
  state.status = { kind: 'ready' }
  return code
}

/** Whether the host can make another invite without overfilling the room. */
export function canInvite(): boolean {
  const view = state.view
  if (!hosted || !view) return false
  const waiting = state.invites.filter((i) => i.state !== 'failed').length
  return view.members.length + waiting < MAX_MEMBERS
}

/** Host only: a new single-use invite link, added to `invites`. */
export async function newInvite(): Promise<void> {
  const room = hosted
  const view = state.view
  if (!room || !view || !canInvite()) return

  const id = randomFrom(ID_CHARACTERS, 6)
  const invite = await createInvite(hostIce)
  const encoded = await encodeInvite({ room: view.code, id, sdp: invite.offer })
  if (hosted !== room) {
    invite.close()
    return
  }
  hostInvites.set(id, invite)
  state.invites = [
    ...state.invites,
    { id, link: inviteLink(view.code, encoded), state: 'waiting' },
  ]

  invite.channel.then(
    (channel) => {
      if (hosted !== room) {
        channel.close()
        return
      }
      state.invites = state.invites.filter((i) => i.id !== id)
      room.attach(channel)
    },
    () => {
      if (hosted === room) patchInvite(id, { state: 'failed' })
    },
  )
}

/** Host only: forget an invite, so its link no longer works. */
export function cancelInvite(id: string) {
  hostInvites.get(id)?.close()
  hostInvites.delete(id)
  state.invites = state.invites.filter((invite) => invite.id !== id)
}

/** Host only: a pasted reply code, matched to the invite it answers. */
export async function acceptReply(text: string): Promise<ReplyResult> {
  const reply = await decodeReply(text)
  if (!reply) return 'not-a-reply'
  if (reply.v !== PROTOCOL_VERSION) return 'version'
  const invite = hostInvites.get(reply.id)
  const pending = state.invites.find((i) => i.id === reply.id)
  if (!invite || pending?.state !== 'waiting') return 'no-invite'

  patchInvite(reply.id, { state: 'connecting' })
  try {
    await invite.accept(reply.sdp)
  } catch {
    patchInvite(reply.id, { state: 'failed' })
    return 'connecting'
  }
  setTimeout(() => {
    const still = state.invites.find((i) => i.id === reply.id)
    if (still?.state === 'connecting')
      patchInvite(reply.id, { state: 'failed' })
  }, CONNECT_MS)
  return 'connecting'
}

interface GuestCallbacks {
  /** The connection to the host dropped, for any reason but a goodbye. */
  onLost: () => void
  fail: (reason: Failure) => void
  isActive: () => boolean
}

/** Say hello over an open channel and follow the room from then on. */
function enterRoom(
  channel: Channel,
  room: string,
  name: string,
  callbacks: GuestCallbacks,
): GuestRoom {
  return new GuestRoom(
    channel,
    { name, token: savedToken(room) },
    {
      onWelcome: (token) => {
        try {
          sessionStorage.setItem(tokenKey(room), token)
        } catch {
          // Without the token a return just arrives as someone new.
        }
      },
      onView: (view) => {
        if (!callbacks.isActive()) return
        state.view = view
        state.status = { kind: 'ready' }
      },
      onRoomClosed: () => callbacks.fail('closed'),
      onRefused: (reason) => callbacks.fail(reason),
      onClose: callbacks.onLost,
    },
  )
}

/** Join a room through the server, from its link or code. */
export async function joinByCode(code: string, name: string): Promise<void> {
  reset()
  saveName(name)
  state.status = { kind: 'connecting' }
  state.role = 'guest'
  state.mode = 'link'

  let active = true
  let guest: GuestRoom | null = null
  let closeLink = () => {}
  let reconnectingSince: number | null = null

  const fail = (reason: Failure) => {
    if (!active) return
    active = false
    guest?.close()
    closeLink()
    state.status = { kind: 'failed', reason }
  }
  current = {
    close: () => {
      active = false
      guest?.close()
      closeLink()
    },
    do: (cmd) => guest?.do(cmd),
  }

  // One attempt: the server, the host's offer, our answer, then hello.
  const connect = async (): Promise<void> => {
    let answer: GuestAnswer | null = null
    let offered: (sdp: string) => void = () => {}
    const offer = new Promise<string>((resolve) => (offered = resolve))
    const signal = await joinRoom(signalUrl(), code, {
      onSignal: (from, data) => {
        const sdp = from === 'host' ? description(data, 'offer') : null
        if (sdp) offered(sdp)
      },
      onRoomClosed: () => fail('closed'),
    })
    closeLink = () => {
      answer?.close()
      signal.close()
    }
    let channel: Channel
    try {
      const ice = signal.ice.length ? signal.ice : iceServers()
      answer = await answerInvite(ice, await within(offer, CONNECT_MS))
      signal.send('host', { answer: answer.answer })
      channel = await within(answer.channel, CONNECT_MS)
    } catch (error) {
      closeLink()
      throw error
    }
    // Connected: the server's part is done.
    signal.close()
    if (!active) {
      channel.close()
      return
    }
    guest = enterRoom(channel, signal.room, name, {
      fail,
      isActive: () => active,
      onLost: () => {
        closeLink()
        if (!active) return
        reconnectingSince ??= Date.now()
        state.status = { kind: 'reconnecting' }
        void retry()
      },
    })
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
          fail(reason === 'no-room' ? 'closed' : reason)
          return
        }
      }
    }
  }

  try {
    await connect()
  } catch (error) {
    fail(failure(error))
  }
}

/**
 * Join a room from the invite in a link: make the reply code, then wait for
 * the host to paste it in. Each invite works once.
 */
export async function joinByInvite(text: string, name: string): Promise<void> {
  reset()
  saveName(name)
  state.role = 'guest'
  state.mode = 'invite'

  const invite = await decodeInvite(text)
  if (!invite) {
    state.status = { kind: 'failed', reason: 'bad-invite' }
    return
  }
  if (invite.v !== PROTOCOL_VERSION) {
    state.status = { kind: 'failed', reason: 'version' }
    return
  }
  state.status = { kind: 'answering' }

  let active = true
  let guest: GuestRoom | null = null
  let close = () => {}
  const fail = (reason: Failure) => {
    if (!active) return
    active = false
    guest?.close()
    close()
    state.status = { kind: 'failed', reason }
  }
  current = {
    close: () => {
      active = false
      guest?.close()
      close()
    },
    do: (cmd) => guest?.do(cmd),
  }

  let answer
  try {
    answer = await answerInvite(iceServers(), invite.sdp)
  } catch {
    fail('bad-invite')
    return
  }
  close = answer.close
  if (!active) {
    close()
    return
  }
  const reply = await encodeReply({ id: invite.id, sdp: answer.answer })
  if (!active) return
  state.status = { kind: 'replied', reply }

  let channel: Channel
  try {
    channel = await within(answer.channel, REPLY_WAIT_MS)
  } catch (error) {
    fail(
      error instanceof Error && error.message === 'timeout'
        ? 'expired'
        : 'unreachable',
    )
    return
  }
  if (!active) {
    channel.close()
    return
  }
  guest = enterRoom(channel, invite.room, name, {
    fail,
    isActive: () => active,
    // With no server to find the host again, getting back in takes a new
    // invite. The host holds a seat mid-game, and the token reclaims it.
    onLost: () => fail('lost'),
  })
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
  get mode(): Mode | null {
    return state.mode
  },
  get signalLost(): boolean {
    return state.signalLost
  },
  get invites(): PendingInvite[] {
    return state.invites
  },
}
