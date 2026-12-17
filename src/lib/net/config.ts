import { isWeb } from '../platform'
import type { IceServer } from './peer'

/** Where the production signalling server lives. */
export const DEFAULT_SIGNAL_URL = 'wss://tavern-signal.tanay.tech'

/**
 * Overridable per browser, so the e2e suite can point a production build at a
 * local server, or at nothing to exercise the fallback.
 */
export const SIGNAL_OVERRIDE_KEY = 'tavern.signal-url'

export function signalUrl(): string {
  try {
    const override = localStorage.getItem(SIGNAL_OVERRIDE_KEY)
    if (override) return override
  } catch {
    // Storage can be unavailable (private modes, sandboxed frames).
  }
  return import.meta.env.VITE_SIGNAL_URL || DEFAULT_SIGNAL_URL
}

/** The public web build. Invite links point here, whatever the host runs. */
export const PUBLIC_PLAY_URL = 'https://tabletoptavern.tanay.tech/play/'

/**
 * A public STUN server lets each device learn its own address as the rest of
 * the internet sees it, which is what lets two homes connect. Only addresses
 * pass through it, never anything about the game.
 */
export const DEFAULT_ICE: IceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
]

/**
 * Overridable per browser: the e2e suite sets it to `[]` so two pages on one
 * machine never wait on anyone else's server.
 */
export const ICE_OVERRIDE_KEY = 'tavern.ice'

export function iceServers(): IceServer[] {
  try {
    const override = localStorage.getItem(ICE_OVERRIDE_KEY)
    if (override) {
      const parsed: unknown = JSON.parse(override)
      if (Array.isArray(parsed)) return parsed as IceServer[]
    }
  } catch {
    // Storage can be unavailable (private modes, sandboxed frames).
  }
  return DEFAULT_ICE
}

/** The base every shared link starts from. */
function playUrl(): string {
  return isWeb ? `${location.origin}${location.pathname}` : PUBLIC_PLAY_URL
}

/** A room's own link: anyone who opens it joins through the server. */
export function roomLink(room: string): string {
  return `${playUrl()}#/online/${room}`
}

/**
 * The link a host sends one guest. In a browser it is this page, so a locally
 * served or preview build invites to itself; inside the app, where the page's
 * own address means nothing to anyone else, it is the public web build.
 */
export function inviteLink(room: string, invite: string): string {
  return `${playUrl()}#/online/${room}/${invite}`
}
