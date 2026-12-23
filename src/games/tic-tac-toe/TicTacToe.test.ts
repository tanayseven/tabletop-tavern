import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TicTacToe from './TicTacToe.svelte'

const lines = () =>
  screen.getAllByRole('listitem').map((li) => li.textContent?.trim())

describe('Tic Tac Toe history', () => {
  afterEach(() => vi.restoreAllMocks())

  it('logs both players, the result and the next game', async () => {
    // jsdom lays nothing out, so say the window has room beside the board.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const user = userEvent.setup()
    render(TicTacToe)
    await user.click(screen.getByRole('button', { name: 'Player vs Player' }))
    await user.click(screen.getByRole('button', { name: 'Heads' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'X' }))
    expect(lines()).toEqual(['New game'])

    const cells = within(screen.getByRole('grid')).getAllByRole('button')
    for (const cell of [0, 3, 1, 4, 2]) await user.click(cells[cell])
    const text = lines()
    expect(text).toHaveLength(7)
    expect(text[1]).toMatch(/^Player \d \(X\): Top left$/)
    expect(text[2]).toMatch(/^Player \d \(O\): Middle left$/)
    expect(text[6]).toBe('X wins')

    await user.click(screen.getByRole('button', { name: 'Play Again' }))
    expect(lines().at(-1)).toBe('New game')
    expect(lines()).toHaveLength(8)
  })
})
