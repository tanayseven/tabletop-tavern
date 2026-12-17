import { findGame } from '../games'
import { iceServers, inviteLink } from './config'
import { GuestRoom } from './guest'
import { HostRoom } from './host'
import { decodeInvite, decodeReply, encodeInvite, encodeReply } from './invite'
import { answerInvite, createInvite, type HostInvite } from './peer'
import {
  MAX_MEMBERS,
  PROTOCOL_VERSION,
  type Command,
  type NetGame,
  type RoomView,
} from './protocol'

/**
 * The one online room this window is in, if any, as reactive state for the UI.
 *
 * It lives at module level rather than in a component so that moving between
 * screens (lobby, game, back to lobby) never drops the connection. Leaving is
 * explicit.
 *
 * There is no server: the host hands each guest an invite link, and the guest
 * hands back a reply code (see invite.ts).
 */

export type Failure =
  | 'bad-invite'
  | 'full'
  | 'version'
  | 'unreachable'
  | 'expired'
  | 'lost'
  | 'closed'

export type Status =
  | { kind: 'idle' }
  /** Guest: making the reply code. */
  | { kind: 'answering' }
  /** Guest: showing the reply code until the host connects. */
  | { kind: 'replied'; reply: string }
  | { kind: 'ready' }
  | { kind: 'failed'; reason: Failure }

/** One invite the host has made and not yet seen used. */
export interface PendingInvite {
  id: string
  link: string
  state: 'waiting' | 'connecting' | 'failed'
}

export type ReplyResult = 'connecting' | 'not-a-reply' | 'no-invite' | 'version'

const NAME_KEY = 'tavern.name'
const tokenKey = (code: string) => `tavern.room.${code}`

/** How long a guest's reply code stays good, waiting for the host to paste it. */
const REPLY_WAIT_MS = 15 * 60_000
/** How long a pasted reply gets to turn into an open connection. */
const CONNECT_MS = 20_000

const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const ID_CHARACTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'

const state = $state({
  status: { kind: 'idle' } as Status,
  view: null as RoomView | null,
  role: null as 'host' | 'guest' | null,
  /** Host only. */
  invites: [] as PendingInvite[],
})

let current: {
  close(): void
  do(cmd: Command): void
} | null = null

/**
 * Host only: the connection behind every invite, by id. A used invite's
 * connection carries that guest's channel, so it stays here until the room
 * closes.
 */
// Not reactive on purpose: the UI reads `state.invites`, never this.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const hostInvites = new Map<string, HostInvite>()
let hosted: HostRoom | null = null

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
  hosted = null
  state.view = null
  state.role = null
  state.invites = []
}

function patchInvite(id: string, change: Partial<PendingInvite>) {
  state.invites = state.invites.map((invite) =>
    invite.id === id ? { ...invite, ...change } : invite,
  )
}

/** Open a new room with this window as its host. Returns its code. */
export function host(name: string): string {
  reset()
  saveName(name)
  const code = randomFrom(ROOM_LETTERS, 6)

  const room = new HostRoom({
    code,
    name,
    loadGame: loadNetGame,
    onChange: (view) => {
      if (hosted === room) state.view = view
    },
  })
  hosted = room
  current = {
    close: () => {
      room.close()
      const open = [...hostInvites.values()]
      hostInvites.clear()
      // A moment for the goodbye to reach everyone before the connections go.
      setTimeout(() => open.forEach((invite) => invite.close()), 500)
    },
    do: (cmd) => void room.do(cmd),
  }
  state.role = 'host'
  state.view = room.viewFor('host')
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
  const invite = await createInvite(iceServers())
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

/**
 * Join a room from the invite in a link: make the reply code, then wait for
 * the host to paste it in. Each invite works once.
 */
export async function join(text: string, name: string): Promise<void> {
  reset()
  saveName(name)
  state.role = 'guest'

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

  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<'expired'>((resolve) => {
    timer = setTimeout(() => resolve('expired'), REPLY_WAIT_MS)
  })
  const opened = await Promise.race([
    answer.channel.catch(() => 'unreachable' as const),
    expired,
  ])
  clearTimeout(timer)
  if (typeof opened === 'string') {
    fail(opened)
    return
  }
  if (!active) {
    opened.close()
    return
  }

  let token: string | undefined
  try {
    token = sessionStorage.getItem(tokenKey(invite.room)) ?? undefined
  } catch {
    token = undefined
  }

  guest = new GuestRoom(
    opened,
    { name, token },
    {
      onWelcome: (t) => {
        try {
          sessionStorage.setItem(tokenKey(invite.room), t)
        } catch {
          // Without the token a new invite brings them back as someone new.
        }
      },
      onView: (view) => {
        if (!active) return
        state.view = view
        state.status = { kind: 'ready' }
      },
      onRoomClosed: () => fail('closed'),
      onRefused: (reason) => fail(reason),
      // With no server to find the host again, getting back in takes a new
      // invite. The host holds a seat mid-game, and the token reclaims it.
      onClose: () => fail('lost'),
    },
  )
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
  get invites(): PendingInvite[] {
    return state.invites
  },
}
