/**
 * A hash router.
 *
 * Hash routing (rather than the History API) is deliberate: the app ships to a
 * web server, to Tauri's custom protocol on desktop and mobile, and to itch.io's
 * html5 player, which serves from a subdirectory. A hash needs no rewrite rules
 * or base-path configuration on any of them.
 */

export type Route =
  | { name: 'splash' }
  | { name: 'menu' }
  | { name: 'privacy' }
  | { name: 'game'; id: string }
  | {
      name: 'online'
      code: string | null
      invite: string | null
      /** The game a room hosted from here starts with: `#/online?game=chess`. */
      game: string | null
    }

/**
 * Games that have been renamed, old id first. A bookmark or shared link to
 * the old id still opens the game rather than falling back to the menu.
 */
const RENAMED_GAMES: ReadonlyMap<string, string> = new Map([
  ['blackjack', 'twenty-one'],
])

export function parseHash(hash: string): Route {
  // Tolerate '', '#', '#/', and a trailing slash. Only the online start
  // screen reads the query string; everywhere else ignores it.
  const [rawPath, query = ''] = hash.replace(/^#/, '').split('?')
  const path = rawPath.replace(/\/+$/, '')

  if (path === '' || path === '/') return { name: 'splash' }
  if (path === '/menu') return { name: 'menu' }
  if (path === '/privacy') return { name: 'privacy' }

  const game = /^\/game\/([a-z0-9-]+)$/.exec(path)
  if (game) return { name: 'game', id: RENAMED_GAMES.get(game[1]) ?? game[1] }

  if (path === '/online') {
    // Only a well-formed game id is passed on; anything else is dropped.
    const game = /(?:^|&)game=([a-z0-9-]+)(?:&|$)/.exec(query)?.[1] ?? null
    return { name: 'online', code: null, invite: null, game }
  }
  // Room codes are shown in capitals but typed however the player types them.
  // An invite link adds the invite itself, which is case-sensitive.
  const room = /^\/online\/([a-z]{6})(?:\/([A-Za-z0-9_-]+))?$/i.exec(path)
  if (room) {
    return {
      name: 'online',
      code: room[1].toUpperCase(),
      invite: room[2] ?? null,
      game: null,
    }
  }

  // Unknown routes fall back to the menu rather than erroring; a stale
  // bookmark should still land somewhere useful.
  return { name: 'menu' }
}

const state = $state({ route: parseHash(location.hash) })

function sync() {
  state.route = parseHash(location.hash)
}

window.addEventListener('hashchange', sync)

export const router = {
  get route(): Route {
    return state.route
  },

  /** Navigate to a path such as `/menu` or `/game/tic-tac-toe`. */
  navigate(path: string) {
    const next = `#${path}`
    if (location.hash === next) return
    location.hash = next
  },

  /**
   * Navigate without leaving a history entry. Used by the splash screen so that
   * pressing Back from the menu doesn't drop the player back into the splash.
   */
  replace(path: string) {
    history.replaceState(null, '', `#${path}`)
    sync()
  },
}
