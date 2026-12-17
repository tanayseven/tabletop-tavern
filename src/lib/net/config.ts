import { isWeb } from '../platform'

/** Where the production signalling server lives. */
export const DEFAULT_SIGNAL_URL = 'wss://tavern-signal.tanay.tech'

/** The public web build. Invite links point here, whatever the host runs. */
export const PUBLIC_PLAY_URL = 'https://tabletoptavern.tanay.tech/play/'

/**
 * Overridable per browser, so the e2e suite can point a production build at a
 * local server. Only affects the browser that sets it.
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

/**
 * The link a host shares. In a browser it is this page, so a locally served or
 * preview build invites to itself; inside the app, where the page's own address
 * means nothing to anyone else, it is the public web build.
 */
export function inviteLink(code: string): string {
  const base = isWeb
    ? `${location.origin}${location.pathname}`
    : PUBLIC_PLAY_URL
  return `${base}#/online/${code}`
}
