import type { Component } from 'svelte'
import type {
  Difficulty,
  DifficultyOption,
  Rng,
} from '../../games/shared/difficulty'

/**
 * What travels between the host and its guests, and the contract each game
 * implements to be playable online.
 *
 * The host is the game server. Guests only ever say what they would like to
 * do (a Command); the host checks it against the game's own rules, applies it,
 * and sends every member a fresh RoomView. A guest's screen is a pure function
 * of the last RoomView it received.
 */

/** Bumped whenever a message changes shape; mismatched builds refuse to pair. */
export const PROTOCOL_VERSION = 2

/** The host plus nine guests. */
export const MAX_MEMBERS = 10

export const HOST_ID = 'host'

export const NAME_MAX = 20

// --- Games ---------------------------------------------------------------

/**
 * One game's rules, as the host runs them. Players are numbered from 0 in the
 * order they sat down. `apply` receives whatever a guest sent, unchecked, so it
 * must validate the action's shape as well as its legality, returning `null`
 * for anything it won't accept.
 */
/**
 * A choice the host makes in the lobby before starting, such as race or
 * co-op, a board size or a puzzle's difficulty. The first choice is the
 * default.
 */
export interface GameOption {
  id: string
  label: string
  choices: readonly { id: string; label: string }[]
}

/** The host's selections, one choice id per option id. */
export type OptionValues = Record<string, string>

/** Every option at its first choice. */
export function defaultOptions(
  options: readonly GameOption[] | undefined,
): OptionValues {
  return Object.fromEntries(
    (options ?? []).map((option) => [option.id, option.choices[0].id]),
  )
}

export interface NetGame<S = unknown, V = unknown> {
  seats: { min: number; max: number }
  /** Lobby choices; `init` receives the host's selections. */
  options?: readonly GameOption[]
  init(players: number, rng: Rng, options: OptionValues): S
  /** Players who may act now. Several at once for simultaneous phases. */
  toAct(state: S): number[]
  apply(state: S, player: number, action: unknown, rng: Rng): S | null
  /** What `player` is allowed to see; `null` is a watcher. */
  view(state: S, player: number | null): V
  computer?: {
    difficulties: readonly DifficultyOption[]
    choose(state: S, player: number, difficulty: Difficulty, rng: Rng): unknown
  }
}

export interface PlayerView {
  name: string
  kind: 'member' | 'computer'
  /** False while a human player's connection is down. */
  connected: boolean
}

/** The props every game's online screen receives. */
export interface OnlineProps<V = unknown> {
  view: V
  /** Your player number, or `null` when you are watching. */
  you: number | null
  players: PlayerView[]
  act: (action: unknown) => void
}

export interface OnlineModule {
  game: NetGame
  component: Component<OnlineProps>
}

// --- Room state ----------------------------------------------------------

export type Seat =
  | { kind: 'empty' }
  | { kind: 'member'; id: string }
  | { kind: 'computer'; difficulty: Difficulty }

export interface MemberView {
  id: string
  name: string
  connected: boolean
}

export interface PlayingView {
  players: PlayerView[]
  /** Your player number in this game, or `null` if you're watching. */
  you: number | null
  view: unknown
  toAct: number[]
}

/** Everything one member's screen needs, from that member's point of view. */
export interface RoomView {
  code: string
  you: string
  members: MemberView[]
  gameId: string | null
  /** The chosen game's options as the host has set them. */
  options: OptionValues
  seats: Seat[]
  playing: PlayingView | null
}

// --- Messages ------------------------------------------------------------

export type Command =
  | { k: 'sit'; seat: number | null }
  | { k: 'pick'; gameId: string }
  | { k: 'option'; id: string; value: string }
  | { k: 'computer'; seat: number; difficulty: Difficulty | null }
  | { k: 'start' }
  | { k: 'end' }
  | { k: 'act'; action: unknown }

export type GuestMessage =
  | { t: 'hello'; v: number; name: string; token?: string }
  | { t: 'do'; cmd: Command }

export type RefusedReason = 'version' | 'full'

export type HostMessage =
  | { t: 'welcome'; you: string; token: string }
  | { t: 'room'; room: RoomView }
  | { t: 'refused'; reason: RefusedReason }
  /** The host closed the room on purpose; don't try to reconnect. */
  | { t: 'closed' }

export function encode(message: GuestMessage | HostMessage): string {
  return JSON.stringify(message)
}

function record(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const DIFFICULTY_IDS: readonly string[] = [
  'very-easy',
  'easy',
  'medium',
  'hard',
]

/** Parse a command from a guest. Anything malformed is `null`. */
export function parseCommand(value: unknown): Command | null {
  if (!value || typeof value !== 'object') return null
  const cmd = value as Record<string, unknown>
  switch (cmd.k) {
    case 'sit':
      return cmd.seat === null || Number.isInteger(cmd.seat)
        ? { k: 'sit', seat: cmd.seat as number | null }
        : null
    case 'pick':
      return typeof cmd.gameId === 'string'
        ? { k: 'pick', gameId: cmd.gameId }
        : null
    case 'option':
      return typeof cmd.id === 'string' && typeof cmd.value === 'string'
        ? { k: 'option', id: cmd.id, value: cmd.value }
        : null
    case 'computer':
      return Number.isInteger(cmd.seat) &&
        (cmd.difficulty === null ||
          DIFFICULTY_IDS.includes(cmd.difficulty as string))
        ? {
            k: 'computer',
            seat: cmd.seat as number,
            difficulty: cmd.difficulty as Difficulty | null,
          }
        : null
    case 'start':
    case 'end':
      return { k: cmd.k }
    case 'act':
      return { k: 'act', action: cmd.action }
    default:
      return null
  }
}

/** Parse what a guest sent. Guests are untrusted, so this checks every field. */
export function parseGuestMessage(text: string): GuestMessage | null {
  const message = record(text)
  if (!message) return null
  if (message.t === 'hello') {
    if (typeof message.v !== 'number' || typeof message.name !== 'string') {
      return null
    }
    const token = typeof message.token === 'string' ? message.token : undefined
    return { t: 'hello', v: message.v, name: message.name, token }
  }
  if (message.t === 'do') {
    const cmd = parseCommand(message.cmd)
    return cmd ? { t: 'do', cmd } : null
  }
  return null
}

/** Parse what the host sent. The host is trusted to send well-formed views. */
export function parseHostMessage(text: string): HostMessage | null {
  const message = record(text)
  if (!message) return null
  if (
    message.t === 'welcome' ||
    message.t === 'room' ||
    message.t === 'refused' ||
    message.t === 'closed'
  ) {
    return message as unknown as HostMessage
  }
  return null
}

/** Trimmed, length-capped and never empty. */
export function cleanName(name: string, fallback: string): string {
  // Control characters would let a name break the layout or the screen reader.
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return cleaned.slice(0, NAME_MAX) || fallback
}
