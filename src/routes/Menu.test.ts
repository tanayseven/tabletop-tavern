import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import Menu from './Menu.svelte'
import { GAMES, WIP_NOTE } from '../lib/games'

describe('Menu', () => {
  beforeEach(() => {
    location.hash = '#/menu'
  })

  it('lists every game in the registry', () => {
    render(Menu)
    for (const game of GAMES) {
      expect(
        screen.getByRole('button', { name: game.title }),
      ).toBeInTheDocument()
    }
  })

  // Which games are unfinished changes as they ship, so these read the
  // registry instead of naming one. GameCard.test.ts pins the disabled state
  // itself with a fixture, so it stays covered when every game is ready.
  const wip = GAMES.filter((g) => g.status === 'wip')

  it.skipIf(wip.length === 0)(
    'marks work-in-progress games as disabled and explains why',
    () => {
      render(Menu)
      for (const game of wip) {
        const button = screen.getByRole('button', { name: game.title })
        // aria-disabled rather than `disabled`: the button stays focusable so
        // a keyboard user can reach it and hear why it can't be played yet.
        expect(button).toHaveAttribute('aria-disabled', 'true')
        expect(button).toHaveAccessibleDescription(WIP_NOTE)
      }
    },
  )

  it.skipIf(wip.length === 0)(
    'does not navigate when a work-in-progress game is clicked',
    async () => {
      render(Menu)
      await userEvent.click(screen.getByRole('button', { name: wip[0].title }))
      expect(location.hash).toBe('#/menu')
    },
  )

  it('opens a ready game when it is clicked', async () => {
    render(Menu)
    await userEvent.click(screen.getByRole('button', { name: 'Chess' }))
    expect(location.hash).toBe('#/game/chess')
  })

  it('groups the games under a heading per category', () => {
    render(Menu)
    for (const category of new Set(GAMES.map((g) => g.category))) {
      expect(
        screen.getByRole('heading', { level: 2, name: category }),
      ).toBeInTheDocument()
    }
    const board = screen.getByRole('region', { name: 'Board & strategy' })
    expect(
      within(board).getByRole('button', { name: 'Chess' }),
    ).toBeInTheDocument()
  })

  it('filters the games as the player types', async () => {
    render(Menu)
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search games' }),
      'sudo',
    )

    expect(screen.getByRole('button', { name: 'Sudoku' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Mini Sudoku' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Killer Sudoku' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Chess' }),
    ).not.toBeInTheDocument()
    // Sections with nothing left in them go too.
    expect(
      screen.queryByRole('heading', { name: 'Board & strategy' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('3 games found')).toBeInTheDocument()
  })

  it('says so when nothing matches', async () => {
    render(Menu)
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search games' }),
      'zzz',
    )
    expect(screen.getByText('No games match “zzz”.')).toBeInTheDocument()
  })

  it('clears the search on Escape', async () => {
    render(Menu)
    const search = screen.getByRole('searchbox', { name: 'Search games' })
    await userEvent.type(search, 'chess{Escape}')

    expect(search).toHaveValue('')
    for (const game of GAMES) {
      expect(
        screen.getByRole('button', { name: game.title }),
      ).toBeInTheDocument()
    }
  })

  it('hides Quit outside the desktop app', () => {
    // jsdom has no __TAURI_INTERNALS__, so platform.ts reports a browser --
    // which is the case the old `cfg(not(target_arch = "wasm32"))` gate covered.
    render(Menu)
    expect(
      screen.queryByRole('button', { name: 'Quit' }),
    ).not.toBeInTheDocument()
  })

  it('offers the source code, as the AGPL asks of a game played over a network', () => {
    render(Menu)
    expect(
      screen.getByRole('link', { name: 'Source code (AGPL-3.0)' }),
    ).toHaveAttribute('href', 'https://github.com/tanayseven/tabletop-tavern')
  })
})
