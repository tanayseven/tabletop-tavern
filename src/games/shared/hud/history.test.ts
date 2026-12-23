import { fireEvent, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atEnd, createHistory, HISTORY_LIMIT } from './history.svelte'
import { historyChoice } from './history-choice.svelte'
import HistoryPanel from './HistoryPanel.svelte'
import HudLayout from './HudLayout.svelte'

const LEFT = { name: 'Player 1 (X)', side: 'left' as const }
const RIGHT = { name: 'Player 2 (O)', side: 'right' as const }

describe('createHistory', () => {
  it('keeps entries in the order they happened', () => {
    const history = createHistory()
    history.start()
    history.add('move', 'Centre', LEFT)
    history.add('undo', 'Took back centre', LEFT)
    expect(history.entries.map((e) => e.text)).toEqual([
      'New game',
      'Centre',
      'Took back centre',
    ])
  })

  it('draws one divider however often a game is started afresh', () => {
    const history = createHistory()
    history.start()
    history.start()
    expect(history.entries).toHaveLength(1)
    history.add('move', 'Centre')
    history.start()
    expect(history.entries.at(-1)?.kind).toBe('start')
    expect(history.entries).toHaveLength(3)
  })

  it('drops the oldest entries past the limit, and says so', () => {
    const history = createHistory()
    for (let i = 0; i < HISTORY_LIMIT; i++) history.add('move', `${i}`)
    expect(history.trimmed).toBe(false)
    history.add('move', 'last')
    expect(history.trimmed).toBe(true)
    expect(history.entries).toHaveLength(HISTORY_LIMIT)
    expect(history.entries[0].text).toBe('1')
  })
})

describe('atEnd', () => {
  it('is true at the bottom, give or take a few pixels', () => {
    const el = { clientHeight: 100, scrollHeight: 500 }
    expect(atEnd({ ...el, scrollTop: 400 })).toBe(true)
    expect(atEnd({ ...el, scrollTop: 390 })).toBe(true)
    expect(atEnd({ ...el, scrollTop: 300 })).toBe(false)
  })
})

describe('HistoryPanel', () => {
  it('names each speaker, and announces nothing by itself', () => {
    const history = createHistory()
    history.add('move', 'Centre', LEFT)
    history.add('move', 'Top left', RIGHT)
    render(HistoryPanel, { history, onhide: () => {} })
    const log = screen.getByRole('log')
    expect(log).toHaveAttribute('aria-live', 'off')
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Player 1 (X): Centre')
    expect(items[0]).toHaveClass('left')
    expect(items[1]).toHaveTextContent('Player 2 (O): Top left')
    expect(items[1]).toHaveClass('right')
  })

  it('follows new entries only while the end is in view', async () => {
    const history = createHistory()
    render(HistoryPanel, { history, onhide: () => {} })
    const log = screen.getByRole('log')
    Object.defineProperty(log, 'clientHeight', { value: 100 })
    Object.defineProperty(log, 'scrollHeight', { value: 500 })
    history.add('move', 'one')
    flushSync()
    expect(log.scrollTop).toBe(500)

    log.scrollTop = 50
    await fireEvent.scroll(log)
    history.add('move', 'two')
    flushSync()
    expect(log.scrollTop).toBe(50)

    log.scrollTop = 400
    await fireEvent.scroll(log)
    history.add('move', 'three')
    flushSync()
    expect(log.scrollTop).toBe(500)
  })

  it('keeps the scrolling keys from the game', async () => {
    render(HistoryPanel, { history: createHistory(), onhide: () => {} })
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    await fireEvent.keyDown(screen.getByRole('log'), { key: 'ArrowDown' })
    expect(heard).not.toHaveBeenCalled()
    await fireEvent.keyDown(screen.getByRole('log'), { key: 'Escape' })
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', heard)
  })
})

describe('historyChoice', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  /** Storage is read once, at import, so each test takes a fresh copy. */
  async function load() {
    vi.resetModules()
    return (await import('./history-choice.svelte')).historyChoice
  }

  it('shows the section to a new player and remembers hiding it', async () => {
    localStorage.clear()
    const choice = await load()
    expect(choice.hidden).toBe(false)
    choice.set(true)
    expect((await load()).hidden).toBe(true)
  })

  it('still works when storage is blocked', async () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    const choice = await load()
    expect(choice.hidden).toBe(false)
    choice.set(true)
    expect(choice.hidden).toBe(true)
  })
})

describe('HudLayout with a history', () => {
  const surface = createRawSnippet(() => ({ render: () => '<div>board</div>' }))

  function open(width: number) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
    const history = createHistory()
    history.add('move', 'Centre', LEFT)
    render(HudLayout, { stats: [], surface, history })
    flushSync()
  }

  beforeEach(() => {
    historyChoice.set(false)
    localStorage.clear()
  })
  afterEach(() => vi.restoreAllMocks())

  const button = (name: string) => screen.queryByRole('button', { name })

  it('shows the log beside the board until it is hidden, and remembers', async () => {
    open(600)
    expect(screen.getByRole('log')).toBeInTheDocument()

    await fireEvent.click(button('Hide history')!)
    expect(screen.queryByRole('log')).toBeNull()
    expect(localStorage.getItem('tt:history')).toBe('hidden')
    await vi.waitFor(() => expect(button('Show history')).toHaveFocus())

    await fireEvent.click(button('Show history')!)
    expect(screen.getByRole('log')).toBeInTheDocument()
    expect(localStorage.getItem('tt:history')).toBe('shown')
    await vi.waitFor(() => expect(button('Hide history')).toHaveFocus())
  })

  it('starts hidden when it was left hidden', async () => {
    historyChoice.set(true)
    open(600)
    expect(screen.queryByRole('log')).toBeNull()
    expect(button('Show history')).toBeInTheDocument()
  })

  it('opens from a button when there is no room, and closes on Escape', async () => {
    open(368)
    expect(screen.queryByRole('log')).toBeNull()

    await fireEvent.click(button('History')!)
    expect(screen.getByRole('log')).toBeInTheDocument()
    await vi.waitFor(() => expect(button('Hide history')).toHaveFocus())

    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('log')).toBeNull()
    await vi.waitFor(() => expect(button('History')).toHaveFocus())
    // Closing the sheet isn't a wish to hide the section on wide screens.
    expect(localStorage.getItem('tt:history')).toBeNull()
  })
})
