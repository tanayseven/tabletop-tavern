import { render, screen, within } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GAMES } from '../lib/games'
import Home from './Home.svelte'

afterEach(() => vi.unstubAllGlobals())

describe('Home', () => {
  it('links every playable game straight into /play/', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    render(Home)

    // One query for every link, not one per game: each getByRole walks the
    // whole page computing accessible names, and fifty of them ran past the
    // 5s timeout on a slow CI runner.
    const hrefs = new Map(
      screen
        .getAllByRole('link')
        .map((link) => [
          link.querySelector('.title')?.textContent,
          link.getAttribute('href'),
        ]),
    )
    for (const game of GAMES.filter((g) => g.status === 'ready')) {
      expect(hrefs.get(game.title), game.title).toBe(`/play/#/game/${game.id}`)
    }
  })

  it('lists the latest release’s files under each platform', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          tag_name: 'v0.5.0',
          published_at: '2026-12-16T07:19:54Z',
          assets: [
            {
              name: 'Tabletop.Tavern_0.5.0_x64-setup.exe',
              size: 2_279_770,
              browser_download_url: 'https://example.test/setup.exe',
            },
          ],
        }),
      ),
    )
    render(Home)

    expect(await screen.findByTestId('release')).toHaveTextContent(
      'Version 0.5.0, released 16 December 2026.',
    )
    const windows = screen.getByRole('region', { name: 'Windows' })
    expect(
      within(windows).getByRole('link', { name: /Installer/ }),
    ).toHaveAttribute('href', 'https://example.test/setup.exe')
  })

  it('shows icons without adding them to any name', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          tag_name: 'v0.5.0',
          published_at: '2026-12-16T07:19:54Z',
          assets: [
            {
              name: 'Tabletop.Tavern_0.5.0_universal.dmg',
              size: 6_905_445,
              browser_download_url: 'https://example.test/app.dmg',
            },
          ],
        }),
      ),
    )
    render(Home)

    const macos = screen.getByRole('region', { name: 'macOS' })
    const link = await within(macos).findByRole('link', {
      name: 'Disk image .dmg · 6.9 MB',
    })
    expect(within(macos).getByRole('heading', { name: 'macOS' })).toBeVisible()
    for (const icon of [
      ...macos.querySelectorAll('h3 svg'),
      ...link.querySelectorAll('svg'),
    ]) {
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(icon).toHaveAttribute('focusable', 'false')
    }
    expect(link.querySelectorAll('svg')).toHaveLength(1)
  })

  it('points at the release page when GitHub can’t be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(Home)

    const macos = screen.getByRole('region', { name: 'macOS' })
    const link = await within(macos).findByRole('link', {
      name: /Latest release On GitHub/,
    })
    expect(link).toHaveAttribute(
      'href',
      'https://github.com/tanayseven/tabletop-tavern/releases/latest',
    )
  })
})
