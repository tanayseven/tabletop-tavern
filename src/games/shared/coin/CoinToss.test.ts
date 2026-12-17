import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CoinToss from './CoinToss.svelte'

// jsdom has no matchMedia, so motion counts as reduced and the coin lands at
// once: these tests see the result straight after the call.

describe('CoinToss', () => {
  it('asks for a call, and passes it on', async () => {
    const oncall = vi.fn()
    render(CoinToss, {
      toss: null,
      outcome: '',
      oncall,
      oncontinue: () => {},
    })
    expect(
      screen.getByRole('heading', { name: 'Call the coin' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tails' }))
    expect(oncall).toHaveBeenCalledWith('tails')
  })

  it('takes a game-specific prompt', () => {
    render(CoinToss, {
      toss: null,
      prompt: 'Player 1, call the coin',
      outcome: '',
      oncall: () => {},
      oncontinue: () => {},
    })
    expect(
      screen.getByRole('heading', { name: 'Player 1, call the coin' }),
    ).toBeInTheDocument()
  })

  it('tells the result and the outcome, then continues', async () => {
    const oncontinue = vi.fn()
    render(CoinToss, {
      toss: { call: 'heads', flip: 'tails' },
      outcome: 'Player 2 goes first.',
      oncall: () => {},
      oncontinue,
    })
    expect(screen.getByText(/You called heads\. It was/)).toHaveTextContent(
      /^You called heads\. It was tails\.\s*Player 2 goes first\.$/,
    )
    expect(screen.queryByRole('button', { name: 'Heads' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(oncontinue).toHaveBeenCalledOnce()
  })
})
