/**
 * The landing page's Download section: which file of a GitHub release is for
 * which system, and which one to suggest to a visitor.
 *
 * Read from the GitHub API in the visitor's browser rather than written into
 * the page at build time. The site deploys on every push to `main`, but a
 * release is cut from a tag, so a page built with the release baked in would
 * go on offering the previous one until something else was pushed.
 */

export const REPO = 'tanayseven/tabletop-tavern'
export const RELEASES_URL = `https://github.com/${REPO}/releases`
export const LATEST_RELEASE_URL = `${RELEASES_URL}/latest`
export const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`

export type Platform = 'windows' | 'macos' | 'linux'

export const PLATFORMS: readonly Platform[] = ['windows', 'macos', 'linux']

export interface Download {
  platform: Platform
  /** What the file is, to a player: "Installer", "Debian, Ubuntu". */
  kind: string
  /** Its type, shown beside the size: ".exe", ".deb". */
  type: string
  url: string
  bytes: number
  /** Suggested to visitors on this platform when it's the first of its kind. */
  recommended: boolean
}

export interface Release {
  /** The tag, without a leading "v": "0.5.0", or "2026.12.16" once dated. */
  version: string
  published: Date
  downloads: Download[]
}

/** Only the fields of GitHub's release object that are used here. */
export interface GitHubRelease {
  tag_name: string
  published_at: string
  assets: { name: string; size: number; browser_download_url: string }[]
}

interface Rule {
  test: RegExp
  platform: Platform
  kind: string
  type: string
  recommended?: boolean
}

/**
 * In the order they're listed under each platform. Anything matching none of
 * them (the zipped web build, updater signatures) isn't offered: the browser
 * card covers the web build better than a zip does.
 */
const RULES: readonly Rule[] = [
  {
    test: /-setup\.exe$/i,
    platform: 'windows',
    kind: 'Installer',
    type: '.exe',
    recommended: true,
  },
  { test: /\.msi$/i, platform: 'windows', kind: 'Installer', type: '.msi' },
  {
    test: /\.dmg$/i,
    platform: 'macos',
    kind: 'Disk image',
    type: '.dmg',
    recommended: true,
  },
  {
    test: /\.app\.tar\.gz$/i,
    platform: 'macos',
    kind: 'App',
    type: '.tar.gz',
  },
  { test: /\.deb$/i, platform: 'linux', kind: 'Debian, Ubuntu', type: '.deb' },
  {
    test: /\.rpm$/i,
    platform: 'linux',
    kind: 'Fedora, openSUSE',
    type: '.rpm',
  },
  // The suggestion for Linux, as the one file that runs on any distribution.
  {
    test: /\.AppImage$/i,
    platform: 'linux',
    kind: 'Any other',
    type: '.AppImage',
    recommended: true,
  },
]

export function parseRelease(release: GitHubRelease): Release {
  const downloads = RULES.flatMap((rule) =>
    release.assets
      .filter((asset) => rule.test.test(asset.name))
      .map((asset) => ({
        platform: rule.platform,
        kind: rule.kind,
        type: rule.type,
        url: asset.browser_download_url,
        bytes: asset.size,
        recommended: rule.recommended ?? false,
      })),
  )
  return {
    version: release.tag_name.replace(/^v/, ''),
    published: new Date(release.published_at),
    downloads,
  }
}

export function downloadsFor(release: Release, platform: Platform) {
  return release.downloads.filter((d) => d.platform === platform)
}

export function recommendedFor(release: Release, platform: Platform) {
  return downloadsFor(release, platform).find((d) => d.recommended)
}

/** "3.3 MB", in the decimal megabytes file managers show. */
export function formatSize(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

/**
 * The visitor's desktop system, or null where there's no app to suggest
 * (phones and tablets get the browser instead). iPadOS reports itself as a
 * Mac, so a touchscreen "Mac" is taken to be an iPad.
 */
export function detectPlatform(
  userAgent: string,
  maxTouchPoints = 0,
): Platform | null {
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return null
  if (/Windows/i.test(userAgent)) return 'windows'
  if (/Macintosh|Mac OS X/i.test(userAgent)) {
    return maxTouchPoints > 1 ? null : 'macos'
  }
  if (/Linux|X11/i.test(userAgent)) return 'linux'
  return null
}

export async function fetchLatestRelease(
  fetcher: typeof fetch = fetch,
): Promise<Release> {
  const response = await fetcher(LATEST_RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
  return parseRelease((await response.json()) as GitHubRelease)
}
