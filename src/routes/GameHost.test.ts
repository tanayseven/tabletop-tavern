import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import GameHost from './GameHost.svelte'
import { GAMES } from '../lib/games'

// Which games play online changes as they ship, so these read the registry
// instead of naming one.
const online = GAMES.find((game) => game.online)
const local = GAMES.find((game) => !game.online && game.status === 'ready')

describe('GameHost', () => {
  beforeEach(() => {
    location.hash = '#/menu'
  })

  it.skipIf(!online)(
    'offers online play from the game, with that game chosen',
    async () => {
      render(GameHost, { id: online!.id })
      await userEvent.click(screen.getByRole('button', { name: 'Play online' }))
      expect(location.hash).toBe(`#/online?game=${online!.id}`)
    },
  )

  it.skipIf(!local)('has no online button for a game that has none', () => {
    render(GameHost, { id: local!.id })
    expect(
      screen.queryByRole('button', { name: 'Play online' }),
    ).not.toBeInTheDocument()
  })
})
