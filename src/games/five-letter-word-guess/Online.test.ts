import { render, screen, within } from '@testing-library/svelte'
import type { PlayerView } from '../../lib/net/protocol'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { wordGuess } from './net'
import Online from './Online.svelte'

/**
 * The online screen draws the host's view and sends whole guesses. The rules
 * and the view are covered by net.test.ts.
 */
const players: PlayerView[] = [
  { name: 'Hana', kind: 'member', connected: true },
  { name: 'Ben', kind: 'member', connected: true },
]

function setup(you: number | null) {
  const state = wordGuess.init(2, seededRng(5), {
    mode: 'race',
    rules: 'standard',
  })
  const act = vi.fn()
  render(Online, { view: wordGuess.view(state, you), you, players, act })
  return { act, user: userEvent.setup() }
}

const key = (name: string) =>
  within(screen.getByRole('group', { name: 'Keyboard' })).getByRole('button', {
    name,
  })

describe('FiveLetterWordGuess online', () => {
  it('types locally and sends only a whole guess', async () => {
    const { act, user } = setup(0)
    await user.keyboard('cran')
    await user.keyboard('{Enter}')
    expect(act).not.toHaveBeenCalled()
    expect(document.querySelector('.status')).toHaveTextContent(
      /Not enough letters/,
    )
    await user.click(key('E'))
    await user.keyboard('{Enter}')
    expect(act).toHaveBeenCalledWith({ type: 'guess', word: 'crane' })
  })

  it('refuses a word off the list without asking the host', async () => {
    const { act, user } = setup(0)
    await user.keyboard('zzzzz{Enter}')
    expect(act).not.toHaveBeenCalled()
    expect(document.querySelector('.status')).toHaveTextContent(
      /not in the word list/,
    )
  })

  it('shows the standings', () => {
    setup(0)
    expect(screen.getByRole('region', { name: 'Standings' })).toHaveTextContent(
      'Hana (you)',
    )
  })

  it('locks the keyboard for a watcher', async () => {
    const { act, user } = setup(null)
    expect(key('Enter')).toBeDisabled()
    await user.keyboard('crane{Enter}')
    expect(act).not.toHaveBeenCalled()
  })
})
