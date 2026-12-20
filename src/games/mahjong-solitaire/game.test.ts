import { describe, expect, it } from 'vitest'
import { arrange, type NamedPair, type Place } from './fixtures'
import {
  canHint,
  canShuffle,
  canUndo,
  clickTile,
  dealAgain,
  gameOf,
  hint,
  hinted,
  newGame,
  pairsAvailable,
  phase,
  SHUFFLES,
  shuffle,
  tilesLeft,
  undo,
  type Game,
} from './game'
import { geometryOf, isFree, placeAt } from './layout'
import { matchKey } from './tiles'
import { seededRng } from '../shared/random'

const teacup = geometryOf('teacup')
const at = (...p: Place) => placeAt(teacup, ...p)

function table(
  named: readonly NamedPair[] = [],
  fill: 'order' | 'stuck' = 'order',
  shufflesLeft = SHUFFLES,
): Game {
  return gameOf('teacup', 'random', arrange('teacup', named, fill), {
    shufflesLeft,
  })
}

/** Clicks places in turn, given as whole-tile coordinates. */
function click(game: Game, ...places: Place[]): Game {
  return places.reduce((g, p) => clickTile(g, at(...p)), game)
}

/** Two free Bamboo 5s at the ends of the middle row. */
const FIVES: NamedPair = { a: [0, 2, 0], b: [5, 2, 0], fa: 'b5' }

describe('a new deal', () => {
  it('starts with three shuffles, no history and an invitation', () => {
    const game = newGame('teacup', 'winnable', seededRng(1))
    expect(game.shufflesLeft).toBe(3)
    expect(game.history).toEqual([])
    expect(tilesLeft(game)).toBe(36)
    expect(phase(game)).toBe('playing')
    expect(game.message).toBe('Pick a free tile, then its match.')
  })

  it('rejects an arrangement of the wrong size', () => {
    expect(() => gameOf('teacup', 'random', [])).toThrow(/36 places/)
  })
})

describe('selecting and removing', () => {
  it('names the selected tile', () => {
    const game = click(table([FIVES]), [0, 2, 0])
    expect(game.selected).toBe(at(0, 2, 0))
    expect(game.message).toBe('Selected 5 of Bamboo. Pick its match.')
  })

  it('removes two free, identical tiles together', () => {
    const game = click(table([FIVES]), [0, 2, 0], [5, 2, 0])
    expect(game.faces[at(0, 2, 0)]).toBeNull()
    expect(game.faces[at(5, 2, 0)]).toBeNull()
    expect(tilesLeft(game)).toBe(34)
    expect(game.selected).toBeNull()
    expect(game.history).toHaveLength(1)
    expect(game.message).toBe('Removed a pair of 5 of Bamboo.')
  })

  it('moves the selection when two free tiles differ', () => {
    const game = click(
      table([FIVES, { a: [0, 3, 0], b: [5, 3, 0], fa: 'k2' }]),
      [0, 2, 0],
      [0, 3, 0],
    )
    expect(tilesLeft(game)).toBe(36)
    expect(game.selected).toBe(at(0, 3, 0))
    expect(game.message).toMatch(/don't match\. Selected 2 of Characters\./)
  })

  it('matches any flower with any other flower', () => {
    const game = click(
      table([{ a: [0, 2, 0], b: [5, 2, 0], fa: 'f1', fb: 'f3' }]),
      [0, 2, 0],
      [5, 2, 0],
    )
    expect(tilesLeft(game)).toBe(34)
    expect(game.message).toBe('Removed Plum (flower) and Lily (flower).')
  })

  it('matches any season with any other season', () => {
    const game = click(
      table([{ a: [0, 2, 0], b: [5, 2, 0], fa: 's2', fb: 's4' }]),
      [0, 2, 0],
      [5, 2, 0],
    )
    expect(tilesLeft(game)).toBe(34)
  })

  it('never matches a flower with a season', () => {
    const game = click(
      table([
        { a: [0, 2, 0], b: [0, 3, 0], fa: 'f1', fb: 'f2' },
        { a: [5, 2, 0], b: [5, 3, 0], fa: 's1', fb: 's2' },
      ]),
      [0, 2, 0],
      [5, 2, 0],
    )
    expect(tilesLeft(game)).toBe(36)
    expect(game.selected).toBe(at(5, 2, 0))
  })

  it('deselects the selected tile when it is clicked again', () => {
    const game = click(table([FIVES]), [0, 2, 0], [0, 2, 0])
    expect(game.selected).toBeNull()
    expect(game.message).toBe('Deselected 5 of Bamboo.')
  })

  it('refuses a blocked tile, says why, and keeps the selection', () => {
    const start = click(table([FIVES]), [0, 2, 0])
    const sides = click(start, [2, 0, 0])
    expect(sides).not.toBe(start)
    expect(sides.selected).toBe(at(0, 2, 0))
    expect(sides.message).toMatch(
      /is blocked: tiles touch both its left and right sides\. Still selected: 5 of Bamboo\./,
    )

    const top = click(start, [2, 1.5, 1])
    expect(top.selected).toBe(at(0, 2, 0))
    expect(top.message).toMatch(/is blocked: a tile is on top of it\./)
  })

  it('cannot match an identical tile that is blocked', () => {
    const game = click(
      table([{ a: [0, 2, 0], b: [2, 2, 0], fa: 'b5' }]),
      [0, 2, 0],
      [2, 2, 0],
    )
    expect(isFree(teacup, game.faces, at(2, 2, 0))).toBe(false)
    expect(tilesLeft(game)).toBe(36)
    expect(game.selected).toBe(at(0, 2, 0))
  })

  it('ignores a click on an empty place', () => {
    const game = click(table([FIVES]), [0, 2, 0], [5, 2, 0])
    expect(clickTile(game, at(0, 2, 0))).toBe(game)
  })
})

describe('hint', () => {
  it('shows a free matching pair, and the next one on each press', () => {
    const game = table([FIVES, { a: [0, 3, 0], b: [5, 3, 0], fa: 'k2' }])
    const pairs = pairsAvailable(game)
    expect(pairs.length).toBeGreaterThanOrEqual(2)

    const first = hint(game)
    expect(hinted(first)).toEqual(pairs[0])
    expect(first.message).toMatch(new RegExp(`^Hint 1 of ${pairs.length}: `))

    const second = hint(first)
    expect(hinted(second)).toEqual(pairs[1])

    // Wraps round after the last.
    let g = second
    for (let k = 2; k < pairs.length; k++) g = hint(g)
    expect(hinted(hint(g))).toEqual(pairs[0])
  })

  it('every hinted pair is free and matching', () => {
    let game = newGame('pagoda', 'random', seededRng(11))
    const n = pairsAvailable(game).length
    for (let k = 0; k < n; k++) {
      game = hint(game)
      const [a, b] = hinted(game)
      expect(isFree(geometryOf('pagoda'), game.faces, a)).toBe(true)
      expect(isFree(geometryOf('pagoda'), game.faces, b)).toBe(true)
      expect(matchKey(game.faces[a]!)).toBe(matchKey(game.faces[b]!))
    }
  })

  it('says so when there are no free pairs', () => {
    const game = hint(table([], 'stuck'))
    expect(hinted(game)).toEqual([])
    expect(game.message).toBe('Hint: there are no free pairs. Shuffle or Undo.')
  })

  it('is cleared by any other action', () => {
    const game = hint(table([FIVES]))
    expect(hinted(game)).toHaveLength(2)
    expect(hinted(click(game, [0, 2, 0]))).toEqual([])
    expect(hinted(shuffle(game, seededRng(1)))).toEqual([])
  })
})

describe('undo', () => {
  it('puts the last pair back where it was', () => {
    const start = table([FIVES])
    const after = undo(click(start, [0, 2, 0], [5, 2, 0]))
    expect(after.faces).toEqual(start.faces)
    expect(after.history).toEqual([])
    expect(after.message).toBe('Undid: 5 of Bamboo and 5 of Bamboo are back.')
  })

  it('goes back as far as the start of the deal, and no further', () => {
    const start = table([FIVES])
    expect(canUndo(start)).toBe(false)
    expect(undo(start)).toBe(start)
  })
})

describe('shuffle', () => {
  it('rearranges the faces, keeps the places, and spends one', () => {
    const start = table([FIVES])
    const after = shuffle(start, seededRng(3))
    expect(after.shufflesLeft).toBe(2)
    expect(after.faces.map((f) => f === null)).toEqual(
      start.faces.map((f) => f === null),
    )
    expect([...after.faces].sort()).toEqual([...start.faces].sort())
    expect(after.faces).not.toEqual(start.faces)
    expect(after.message).toBe('Shuffled. Shuffles left: 2.')
  })

  it('is unavailable once all three are spent', () => {
    let game = table([FIVES])
    for (let k = 0; k < 3; k++) game = shuffle(game, seededRng(k + 1))
    expect(game.shufflesLeft).toBe(0)
    expect(canShuffle(game)).toBe(false)
    expect(shuffle(game, seededRng(9))).toBe(game)
  })

  it('undo after a shuffle restores the arrangement but not the shuffle', () => {
    const start = table([FIVES])
    const after = undo(shuffle(start, seededRng(3)))
    expect(after.faces).toEqual(start.faces)
    expect(after.shufflesLeft).toBe(2)
    expect(after.message).toBe('Undid the shuffle. Shuffles left: 2.')
  })

  it('in a winnable deal, keeps the board clearable', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const rng = seededRng(seed)
      let game = newGame('teacup', 'winnable', rng)
      // Take a few pairs, then shuffle. Replaying the new arrangement's own
      // winning order is covered in deal.test.ts; here, the message and a
      // table that still offers a move.
      for (let k = 0; k < 3; k++) {
        const [a, b] = pairsAvailable(game)[0]
        game = clickTile(clickTile(game, a), b)
      }
      game = shuffle(game, rng)
      expect(game.message).toMatch(/^Shuffled\. /)
      expect(pairsAvailable(game).length).toBeGreaterThan(0)
    }
  })
})

describe('winning and losing', () => {
  it('removing the last pair wins', () => {
    const faces = Array(36).fill(null)
    faces[at(0, 2, 0)] = 'b5'
    faces[at(5, 2, 0)] = 'b5'
    const game = click(gameOf('teacup', 'random', faces), [0, 2, 0], [5, 2, 0])
    expect(phase(game)).toBe('won')
    expect(game.message).toBe('Cleared! All 36 tiles removed.')
    expect(canUndo(game)).toBe(false)
    expect(canHint(game)).toBe(false)
  })

  it('no free pairs with shuffles left: the game goes on', () => {
    const game = table([], 'stuck', 2)
    expect(phase(game)).toBe('playing')
    expect(game.message).toBe('No free pairs left. Shuffle (2 left) or Undo.')
    expect(canShuffle(game)).toBe(true)
  })

  it('no free pairs and no shuffles: game over', () => {
    const game = table([], 'stuck', 0)
    expect(phase(game)).toBe('over')
    expect(game.message).toBe(
      'No free pairs and no shuffles left. Game over with 36 tiles left.',
    )
    expect(canShuffle(game)).toBe(false)
    expect(canHint(game)).toBe(false)
  })

  it('tile clicks after the game ends do nothing', () => {
    const game = table([], 'stuck', 0)
    expect(clickTile(game, at(0, 2, 0))).toBe(game)
  })

  it('undo after game over reopens play', () => {
    // The only free pair is the two fives; everything else is stranded.
    const start = gameOf(
      'teacup',
      'random',
      arrange('teacup', [FIVES], 'stuck'),
      { shufflesLeft: 0 },
    )
    expect(phase(start)).toBe('playing')
    const over = click(start, [0, 2, 0], [5, 2, 0])
    // Nothing the fives uncover is free: the second layer still covers it.
    expect(phase(over)).toBe('over')
    expect(over.message).toMatch(
      /^Removed a pair of 5 of Bamboo\. No free pairs and no shuffles left\./,
    )
    expect(canUndo(over)).toBe(true)
    const reopened = undo(over)
    expect(phase(reopened)).toBe('playing')
    expect(reopened.faces).toEqual(start.faces)
  })

  it('deal again starts a fresh deal with three shuffles', () => {
    let game = table([FIVES])
    game = shuffle(click(game, [0, 2, 0], [5, 2, 0]), seededRng(2))
    const again = dealAgain(game, seededRng(8))
    expect(again.layout).toBe('teacup')
    expect(again.dealType).toBe('random')
    expect(again.shufflesLeft).toBe(3)
    expect(again.history).toEqual([])
    expect(tilesLeft(again)).toBe(36)
  })
})
