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

const TAG = '2026.12.17'
const dated = (rest: string, size?: number) =>
  asset(`tabletop-tavern-${TAG}-${rest}`, size)

// A date-tagged release, as desktop.yml and android.yml name its files.
const NIGHTLY: GitHubRelease = {
  tag_name: TAG,
  published_at: '2026-12-17T19:00:00Z',
  assets: [
    dated('android.aab'),
    dated('android.apk', 31_600_000),
    dated('linux-x64.AppImage'),
    dated('linux-x64.deb'),
    dated('linux-x64.pkg.tar.zst'),
    dated('linux-x64.rpm'),
    dated('linux-x64.tar.gz'),
    dated('macos.dmg'),
    dated('macos.zip'),
    dated('windows-arm64-setup.exe'),
    dated('windows-arm64.zip'),
    dated('windows-x64-setup.exe'),
    dated('windows-x64.msi'),
    dated('windows-x64.zip'),
  ],
}

type P = 'windows' | 'macos' | 'linux' | 'android'
const listed = (release: ReturnType<typeof parseRelease>, p: P) =>
  downloadsFor(release, p).map((d) =>
    [d.kind, d.arch, d.type].filter(Boolean).join(' '),
  )

describe('parseRelease, for a date-tagged release', () => {
  const release = parseRelease(NIGHTLY)

  it('keeps the tag as the version', () => {
    expect(release.version).toBe(TAG)
  })

  it('sorts each file under its platform, in the listed order', () => {
    expect(listed(release, 'windows')).toEqual([
      'Installer x64 .exe',
      'Installer Arm .exe',
      'Installer x64 .msi',
      'Portable x64 .zip',
      'Portable Arm .zip',
    ])
    expect(listed(release, 'macos')).toEqual(['Disk image .dmg', 'App .zip'])
    expect(listed(release, 'linux')).toEqual([
      'Any distribution .AppImage',
      'Debian, Ubuntu .deb',
      'Fedora, openSUSE .rpm',
      'Arch Linux .pkg.tar.zst',
      'Portable .tar.gz',
    ])
    expect(listed(release, 'android')).toEqual(['App .apk'])
  })

  it('gives an icon to the disk image, the RPM and the Arch package only', () => {
    const icons = Object.fromEntries(
      release.downloads.map((d) => [d.type, d.icon]),
    )
    expect(icons).toEqual({
      '.exe': undefined,
      '.msi': undefined,
      '.zip': undefined,
      '.dmg': 'dmg',
      '.AppImage': undefined,
      '.deb': undefined,
      '.rpm': 'rpm',
      '.pkg.tar.zst': 'arch',
      '.tar.gz': undefined,
      '.apk': undefined,
    })
  })

  it('leaves out the Google Play bundle', () => {
    expect(release.downloads.map((d) => d.url)).not.toContain(
      url(`tabletop-tavern-${TAG}-android.aab`),
    )
  })

  it('suggests one file per platform', () => {
    const suggested = (p: P) => recommendedFor(release, p)?.url
    expect(suggested('windows')).toBe(
      url(`tabletop-tavern-${TAG}-windows-x64-setup.exe`),
    )
    expect(suggested('macos')).toBe(url(`tabletop-tavern-${TAG}-macos.dmg`))
    expect(suggested('linux')).toBe(
      url(`tabletop-tavern-${TAG}-linux-x64.AppImage`),
    )
    expect(suggested('android')).toBe(url(`tabletop-tavern-${TAG}-android.apk`))
  })
})

describe('parseRelease, for v0.5.0 from before the date tags', () => {
  const release = parseRelease(V050)

  it('drops the leading v and reads the date', () => {
    expect(release.version).toBe('0.5.0')
    expect(release.published.toISOString()).toBe('2026-12-16T07:19:54.000Z')
  })

  it('still finds every desktop file', () => {
    expect(listed(release, 'windows')).toEqual([
      'Installer x64 .exe',
      'Installer x64 .msi',
    ])
    expect(listed(release, 'macos')).toEqual(['Disk image .dmg', 'App .tar.gz'])
    expect(listed(release, 'linux')).toEqual([
      'Any distribution .AppImage',
      'Debian, Ubuntu .deb',
      'Fedora, openSUSE .rpm',
    ])
    expect(listed(release, 'android')).toEqual([])
  })

  it('leaves out the zipped web build', () => {
    expect(release.downloads.map((d) => d.url)).not.toContain(
      url('tabletop-tavern-web.zip'),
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
    ['Mozilla/5.0 (Linux; Android 15; Pixel 7)', 5, 'android'],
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
