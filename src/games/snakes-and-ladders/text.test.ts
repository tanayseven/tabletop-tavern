import { describe, expect, it } from 'vitest'
import { choose, newGame, roll, type Game, type Rules } from './game'
import { NAMED_LAYOUTS } from './layouts'
import type { SeatKind } from './seats'
import { movingText, placesText, squareLabel, statusText } from './text'

function rules(changes: Partial<Rules> = {}): Rules {
  return {
    layout: NAMED_LAYOUTS.classic,
    overshoot: 'bounce',
    sixAgain: false,
    sendBack: false,
    playOn: false,
    chooseDie: false,
    ...changes,
  }
}

function at(positions: number[], turn = 0): Game {
  return {
    ...newGame(positions.length),
    positions,
    turn,
    turnStart: positions[turn],
  }
}

const people: SeatKind[] = ['person', 'person', 'person']
const mixed: SeatKind[] = ['person', 'computer']

describe('statusText', () => {
  it('names whose turn it is before anyone rolls', () => {
    expect(statusText(newGame(2), people)).toBe("Player 1's turn — press Roll.")
    expect(statusText(at([0, 0], 1), mixed)).toBe(
      "Player 2 (computer)'s turn — rolling…",
    )
  })

  it('names who rolled what, where they went, and who is next', () => {
    const game = roll(newGame(2), rules(), [3])
    expect(statusText(game, people)).toBe(
      "Player 1 rolled 3: the start to 3. Player 2's turn — press Roll.",
    )
  })

  it('says when a token climbs or slides', () => {
    const up = roll(at([24, 0]), rules(), [4])
    expect(statusText(up, people)).toContain(
      'square 24 to 28, then climbed a ladder to 76',
    )
    const down = roll(at([30, 0]), rules(), [2])
    expect(statusText(down, people)).toContain('then slid down a snake to 10')
  })

  it('says when a token bounces or stays put', () => {
    const bounced = roll(at([97, 0]), rules(), [5])
    expect(statusText(bounced, people)).toContain('(bounced back off 100)')
    const stayed = roll(at([97, 0]), rules({ overshoot: 'stay' }), [5])
    expect(statusText(stayed, people)).toContain(
      'needs exactly 3 to finish, so stays on square 97',
    )
  })

  it('says who was sent back', () => {
    const game = roll(at([5, 8, 8]), rules({ sendBack: true }), [3])
    expect(statusText(game, people)).toContain(
      'sending Player 2 and Player 3 back to the start',
    )
  })

  it('says when a six earns another roll, and when a third forfeits', () => {
    const r = rules({ sixAgain: true })
    const again = roll(at([10, 0]), r, [6])
    expect(statusText(again, people)).toContain('A six — Player 1 rolls again.')
    const forfeit = roll(roll(again, r, [6]), r, [6])
    expect(statusText(forfeit, people)).toContain(
      'turn is forfeited and the token goes back to square 10',
    )
  })

  it('asks a person to choose between two dice', () => {
    const r = rules({ chooseDie: true })
    const game = roll(newGame(2), r, [2, 5])
    expect(statusText(game, people)).toBe(
      'Player 1 rolled 2 and 5 — choose one to move by.',
    )
    const moved = choose(game, r, 1)
    expect(statusText(moved, people)).toContain(
      'Player 1 rolled 2 and 5, moved 5: the start to 5',
    )
  })

  it('names the winner once the game ends, and no longer mentions turns', () => {
    const game = roll(at([97, 0]), rules(), [3])
    const text = statusText(game, mixed)
    expect(text).toMatch(/Player 1 wins!$/)
    expect(text).not.toContain('turn')
  })

  it('repeats the places in full when playing on', () => {
    const r = rules({ playOn: true })
    let game = roll(at([97, 98, 10]), r, [3])
    expect(statusText(game, people)).toContain('Player 1 finishes 1st')
    game = roll(game, r, [2])
    expect(statusText(game, people)).toMatch(
      /Final places: 1st Player 1, 2nd Player 2, 3rd Player 3\.$/,
    )
  })
})

describe('movingText', () => {
  it('says who rolled while the token is still moving', () => {
    const game = roll(newGame(2), rules(), [4])
    expect(movingText(game.last!, people)).toBe('Player 1 rolled 4…')
  })
})

describe('placesText', () => {
  it('lists places in order', () => {
    expect(placesText([2, 0])).toBe('1st Player 3, 2nd Player 1')
  })
})

describe('squareLabel', () => {
  it('announces the number, any jump and any tokens', () => {
    expect(squareLabel(5, null, [])).toBe('Square 5')
    expect(squareLabel(28, { kind: 'ladder', to: 76 }, [0])).toBe(
      'Square 28, ladder up to 76, Player 1 here',
    )
    expect(squareLabel(98, { kind: 'snake', to: 79 }, [0, 1, 3])).toBe(
      'Square 98, snake down to 79, Player 1, Player 2 and Player 4 here',
    )
  })
})
