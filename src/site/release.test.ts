import { describe, expect, it, vi } from 'vitest'
import {
  LATEST_RELEASE_API,
  detectPlatform,
  downloadsFor,
  fetchLatestRelease,
  formatSize,
  parseRelease,
  recommendedFor,
  type GitHubRelease,
} from './release'

const url = (name: string) =>
  `https://github.com/tanayseven/tabletop-tavern/releases/download/v0.5.0/${name}`

const asset = (name: string, size = 3_260_000) => ({
  name,
  size,
  browser_download_url: url(name),
})

// The files v0.5.0 shipped, in the order GitHub listed them.
const V050: GitHubRelease = {
  tag_name: 'v0.5.0',
  published_at: '2026-12-16T07:19:54Z',
  assets: [
    asset('tabletop-tavern-web.zip', 441_739),
    asset('Tabletop.Tavern-0.5.0-1.x86_64.rpm'),
    asset('Tabletop.Tavern_0.5.0_amd64.AppImage', 82_950_648),
    asset('Tabletop.Tavern_0.5.0_amd64.deb'),
    asset('Tabletop.Tavern_0.5.0_universal.dmg', 6_905_445),
    asset('Tabletop.Tavern_0.5.0_x64-setup.exe', 2_279_770),
    asset('Tabletop.Tavern_0.5.0_x64_en-US.msi'),
    asset('Tabletop.Tavern_universal.app.tar.gz'),
  ],
}

describe('parseRelease', () => {
  const release = parseRelease(V050)

  it('drops the leading v and reads the date', () => {
    expect(release.version).toBe('0.5.0')
    expect(release.published.toISOString()).toBe('2026-12-16T07:19:54.000Z')
  })

  it('sorts each file under its platform, in the listed order', () => {
    const kinds = (p: 'windows' | 'macos' | 'linux') =>
      downloadsFor(release, p).map((d) => `${d.kind} ${d.type}`)

    expect(kinds('windows')).toEqual(['Installer .exe', 'Installer .msi'])
    expect(kinds('macos')).toEqual(['Disk image .dmg', 'App .tar.gz'])
    expect(kinds('linux')).toEqual([
      'Debian, Ubuntu .deb',
      'Fedora, openSUSE .rpm',
      'Any other .AppImage',
    ])
  })

  it('leaves out the zipped web build', () => {
    expect(release.downloads.map((d) => d.url)).not.toContain(
      url('tabletop-tavern-web.zip'),
    )
  })

  it('suggests one file per platform', () => {
    expect(recommendedFor(release, 'windows')?.url).toBe(
      url('Tabletop.Tavern_0.5.0_x64-setup.exe'),
    )
    expect(recommendedFor(release, 'macos')?.url).toBe(
      url('Tabletop.Tavern_0.5.0_universal.dmg'),
    )
    expect(recommendedFor(release, 'linux')?.url).toBe(
      url('Tabletop.Tavern_0.5.0_amd64.AppImage'),
    )
  })

  it('accepts a date tag without a v', () => {
    expect(parseRelease({ ...V050, tag_name: '2026.12.16.2' }).version).toBe(
      '2026.12.16.2',
    )
  })

  it('offers nothing for a platform the release has no file for', () => {
    const linuxOnly = parseRelease({
      ...V050,
      assets: [asset('Tabletop.Tavern_0.5.0_amd64.deb')],
    })
    expect(downloadsFor(linuxOnly, 'windows')).toEqual([])
    expect(recommendedFor(linuxOnly, 'linux')).toBeUndefined()
  })
})

describe('formatSize', () => {
  it('rounds to a tenth of a decimal megabyte', () => {
    expect(formatSize(2_279_770)).toBe('2.3 MB')
    expect(formatSize(82_950_648)).toBe('83.0 MB')
  })
})

describe('detectPlatform', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'macos'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 0, 'linux'],
    // iPadOS asks for the desktop site as a Mac, but has a touchscreen.
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, null],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, null],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 7)', 5, null],
    ['curl/8.0', 0, null],
  ])('%s with %i touch points is %s', (ua, touch, expected) => {
    expect(detectPlatform(ua, touch)).toBe(expected)
  })
})

describe('fetchLatestRelease', () => {
  it('reads the latest release from the GitHub API', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(V050))
    const release = await fetchLatestRelease(fetcher)

    expect(fetcher).toHaveBeenCalledWith(LATEST_RELEASE_API, expect.anything())
    expect(release.version).toBe('0.5.0')
  })

  it('fails when GitHub does, so the page can fall back', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response('rate limited', { status: 403 }))
    await expect(fetchLatestRelease(fetcher)).rejects.toThrow('403')
  })
})
