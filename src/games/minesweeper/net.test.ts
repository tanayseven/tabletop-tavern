import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { neighbours, type Game } from './game'
import { minesweeper } from './net'

/**
 * The online rules over the real game. The host's state is opaque to
 * players, so these tests reach into it only to find where the mines are.
 */

/** The `rng` argument to apply is unused: each board has its own stream. */
const rng = seededRng(1)

type State = ReturnType<typeof minesweeper.init>

const hostBoards = (state: State) =>
  (state as unknown as { boards: Game[] }).boards

const boardOf = (state: State, player: number | null) =>
  minesweeper.view(state, player).board

/** The middle of the Beginner board: always safe as a first reveal. */
const MIDDLE = 40

function act(state: State, player: number, action: unknown): State {
  const next = minesweeper.apply(state, player, action, rng)
  if (!next) throw new Error(`refused: ${JSON.stringify(action)}`)
  return next
}

/** Opens every safe cell the player hasn't, using the host's mine layout. */
function clear(state: State, player: number): State {
  const index = minesweeper.view(state, player).boardOf ?? 0
  for (;;) {
    const game = hostBoards(state)[index]
    const cell = game.revealed.findIndex(
      (r, i) => !r && !game.mine[i] && !game.flagged[i],
    )
    if (cell === -1 || game.status !== 'playing') return state
    state = act(state, player, { type: 'reveal', cell })
  }
}

describe('Minesweeper online', () => {
  it('offers race or co-op, then a level', () => {
    expect(minesweeper.options?.map((o) => o.id)).toEqual(['mode', 'level'])
    expect(minesweeper.options?.[1].choices.map((c) => c.id)).toEqual([
      'beginner',
      'intermediate',
    ])
  })

  it('deals the chosen level, Beginner by default', () => {
    const beginner = minesweeper.init(1, seededRng(2), { mode: 'race' })
    expect(boardOf(beginner, 0)).toMatchObject({
      width: 9,
      height: 9,
      mines: 10,
    })
    const intermediate = minesweeper.init(1, seededRng(2), {
      mode: 'race',
      level: 'intermediate',
    })
    expect(boardOf(intermediate, 0)).toMatchObject({
      width: 16,
      height: 16,
      mines: 40,
    })
  })

  it('gives racers who open the same cell the same minefield', () => {
    let state = minesweeper.init(3, seededRng(9), { mode: 'race' })
    for (const player of [0, 1, 2]) {
      state = act(state, player, { type: 'reveal', cell: MIDDLE })
    }
    const layouts = hostBoards(state).map((g) => g.mine.join())
    expect(new Set(layouts).size).toBe(1)
    const views = [0, 1, 2].map((p) => JSON.stringify(boardOf(state, p)))
    expect(new Set(views).size).toBe(1)
  })

  it('keeps each racer to their own board', () => {
    let state = minesweeper.init(2, seededRng(4), { mode: 'race' })
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    expect(boardOf(state, 0).status).toBe('playing')
    expect(boardOf(state, 1).status).toBe('ready')
    expect(boardOf(state, 1).cells.every((c) => c.kind === 'hidden')).toBe(true)
  })

  it('never shows an unrevealed mine or number while playing', () => {
    let state = minesweeper.init(2, seededRng(3), { mode: 'race' })
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    const game = hostBoards(state)[0]
    for (const player of [0, 1, null]) {
      const view = minesweeper.view(state, player)
      expect(Object.keys(view.board).sort()).toEqual([
        'cells',
        'height',
        'mines',
        'status',
        'width',
      ])
      expect(JSON.stringify(view)).not.toMatch(/"mine"|exploded|revealed/)
      view.board.cells.forEach((cell, i) => {
        if (view.boardOf === 0 && !game.revealed[i]) {
          expect(cell).toEqual({ kind: 'hidden' })
        }
      })
      // Views cross the network as JSON.
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })

  it('refuses malformed and pointless moves', () => {
    let state = minesweeper.init(1, seededRng(5), { mode: 'race' })
    for (const action of [
      null,
      'reveal',
      { type: 'reveal' },
      { type: 'reveal', cell: -1 },
      { type: 'reveal', cell: 81 },
      { type: 'reveal', cell: 1.5 },
      { type: 'reveal', cell: '40' },
      { type: 'dig', cell: 0 },
      // Nothing to chord before the first reveal.
      { type: 'chord', cell: MIDDLE },
    ]) {
      expect(minesweeper.apply(state, 0, action, rng)).toBeNull()
    }
    state = act(state, 0, { type: 'flag', cell: 0 })
    // A flagged cell can't be revealed.
    expect(
      minesweeper.apply(state, 0, { type: 'reveal', cell: 0 }, rng),
    ).toBeNull()
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    // Nor can a revealed one be revealed again or flagged.
    expect(
      minesweeper.apply(state, 0, { type: 'reveal', cell: MIDDLE }, rng),
    ).toBeNull()
    expect(
      minesweeper.apply(state, 0, { type: 'flag', cell: MIDDLE }, rng),
    ).toBeNull()
  })

  it('measures progress by safe cells opened', () => {
    let state = minesweeper.init(1, seededRng(6), { mode: 'race' })
    expect(minesweeper.view(state, 0).standings[0].progress).toBe(0)
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    const game = hostBoards(state)[0]
    const opened = game.revealed.filter(Boolean).length
    expect(minesweeper.view(state, 0).standings[0].progress).toBeCloseTo(
      opened / 71,
    )
  })

  it('ranks the racer who clears first, and locks a cleared board', () => {
    let state = minesweeper.init(2, seededRng(7), { mode: 'race' })
    state = act(state, 1, { type: 'reveal', cell: MIDDLE })
    state = clear(state, 1)
    const view = minesweeper.view(state, 1)
    expect(view.board.status).toBe('won')
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(minesweeper.toAct(state)).toEqual([0])
    expect(
      minesweeper.apply(state, 1, { type: 'flag', cell: 0 }, rng),
    ).toBeNull()
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    state = clear(state, 0)
    expect(minesweeper.view(state, 0).over).toBe(true)
    expect(minesweeper.view(state, 0).standings[0].place).toBe(2)
  })

  it('loses a board that hits a mine, and shows its mines then', () => {
    let state = minesweeper.init(2, seededRng(8), { mode: 'race' })
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    const mine = hostBoards(state)[0].mine.indexOf(true)
    state = act(state, 0, { type: 'reveal', cell: mine })
    const view = minesweeper.view(state, 0)
    expect(view.standings[0]).toMatchObject({ result: 'lost', place: null })
    expect(view.standings[0].progress).toBeLessThan(1)
    expect(view.board.cells[mine]).toEqual({ kind: 'exploded' })
    expect(view.board.cells.filter((c) => c.kind === 'mine')).toHaveLength(9)
    expect(minesweeper.toAct(state)).toEqual([1])
    expect(view.over).toBe(false)
  })

  it('shares one board in co-op, flags included', () => {
    let state = minesweeper.init(2, seededRng(10), { mode: 'coop' })
    state = act(state, 1, { type: 'reveal', cell: MIDDLE })
    expect(boardOf(state, 0).status).toBe('playing')
    expect(minesweeper.view(state, 0).boardOf).toBeNull()

    // Player 0 flags every mine round a number; player 1 chords it.
    const game = hostBoards(state)[0]
    const number = game.revealed.findIndex(
      (r, i) =>
        r &&
        game.numbers[i] > 0 &&
        neighbours(game, i).some((n) => !game.revealed[n] && !game.mine[n]),
    )
    expect(number).not.toBe(-1)
    for (const n of neighbours(game, number).filter((n) => game.mine[n])) {
      state = act(state, 0, { type: 'flag', cell: n })
      expect(boardOf(state, 1).cells[n]).toEqual({ kind: 'flag' })
    }
    const before = hostBoards(state)[0].revealed.filter(Boolean).length
    state = act(state, 1, { type: 'chord', cell: number })
    expect(
      hostBoards(state)[0].revealed.filter(Boolean).length,
    ).toBeGreaterThan(before)

    state = clear(state, 0)
    const view = minesweeper.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
    expect(minesweeper.toAct(state)).toEqual([])
  })

  it('ends co-op for everyone when a mine goes off', () => {
    let state = minesweeper.init(2, seededRng(11), { mode: 'coop' })
    state = act(state, 0, { type: 'reveal', cell: MIDDLE })
    const mine = hostBoards(state)[0].mine.indexOf(true)
    state = act(state, 1, { type: 'reveal', cell: mine })
    const view = minesweeper.view(state, 0)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'lost')).toBe(true)
    expect(minesweeper.toAct(state)).toEqual([])
  })
})
