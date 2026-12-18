import { describe, expect, it } from 'vitest'
import { DICTIONARY, levelOf } from './game'
import { candidates, chooseGuess } from './guesser'
import { hangman, type OnlineState } from './net'

const rng0 = () => 0

/** Three players, player 0 setting. */
function started(players = 3): OnlineState {
  return hangman.init(players, rng0, {})
}

function withWord(word = 'CAT', category: string | null = 'Animals') {
  return hangman.apply(started(), 0, { type: 'word', word, category }, rng0)!
}

function guesses(state: OnlineState, ...moves: [number, string][]) {
  for (const [player, letter] of moves) {
    const next = hangman.apply(state, player, { type: 'guess', letter }, rng0)
    if (!next) throw new Error(`player ${player} can't guess ${letter}`)
    state = next
  }
  return state
}

describe('online Hangman', () => {
  it('starts with the flipped setter choosing a word', () => {
    expect(hangman.init(3, () => 0.7, {}).setter).toBe(2)
    const state = started()
    expect(hangman.toAct(state)).toEqual([0])
    expect(hangman.view(state, 1).phase).toBe('set')
  })

  it("accepts only the setter's word, checked against the word list", () => {
    const state = started()
    expect(
      hangman.apply(
        state,
        1,
        { type: 'word', word: 'CAT', category: null },
        rng0,
      ),
    ).toBeNull()
    for (const word of ['', 'ca', 'c4t', 'zzzz', 'a'.repeat(41)]) {
      expect(
        hangman.apply(state, 0, { type: 'word', word, category: null }, rng0),
        word,
      ).toBeNull()
    }
    const next = hangman.apply(
      state,
      0,
      { type: 'word', word: ' cat ', category: null },
      rng0,
    )!
    expect(next.round?.word).toBe('CAT')
    expect(hangman.toAct(next)).toEqual([1])
  })

  it('rejects malformed actions', () => {
    const state = withWord()
    for (const action of [
      null,
      'guess',
      { type: 'guess' },
      { type: 'guess', letter: 'ab' },
      { type: 'guess', letter: '1' },
      { type: 'guess', letter: 7 },
      { type: 'word', word: 'DOG', category: 'Nope' },
      { type: 'word', word: 'DOG', category: null },
      { type: 'again' },
      { type: 'other' },
    ]) {
      expect(
        hangman.apply(state, 1, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('keeps the turn on a right letter and passes it on a wrong one, skipping the setter', () => {
    let state = guesses(withWord(), [1, 'a'])
    expect(hangman.toAct(state)).toEqual([1])
    state = guesses(state, [1, 'z'])
    expect(hangman.toAct(state)).toEqual([2])
    // Out of turn, and a letter already tried.
    expect(
      hangman.apply(state, 1, { type: 'guess', letter: 'e' }, rng0),
    ).toBeNull()
    expect(
      hangman.apply(state, 2, { type: 'guess', letter: 'Z' }, rng0),
    ).toBeNull()
    state = guesses(state, [2, 'e'])
    // Past the setter, back to player 1.
    expect(hangman.toAct(state)).toEqual([1])
  })

  it('scores a solve for every guesser, and passes the setter on Play Again', () => {
    const state = guesses(withWord(), [1, 'c'], [1, 'a'], [1, 't'])
    expect(hangman.view(state, null).outcome).toBe('won')
    expect(state.scores).toEqual([0, 1, 1])
    expect(hangman.toAct(state)).toEqual([0, 1, 2])
    expect(
      hangman.apply(state, 1, { type: 'guess', letter: 'e' }, rng0),
    ).toBeNull()

    const next = hangman.apply(state, 2, { type: 'again' }, rng0)!
    expect(next.setter).toBe(1)
    expect(next.round).toBeNull()
    expect(hangman.toAct(next)).toEqual([1])
    expect(next.scores).toEqual([0, 1, 1])
  })

  it('scores a loss for the setter after six wrong letters', () => {
    const state = guesses(
      withWord(),
      [1, 'b'],
      [2, 'd'],
      [1, 'e'],
      [2, 'f'],
      [1, 'g'],
      [2, 'h'],
    )
    const view = hangman.view(state, 1)
    expect(view.outcome).toBe('lost')
    expect(view.word).toBe('CAT')
    expect(state.scores).toEqual([1, 0, 0])
  })

  it('never shows the word to a guesser or a watcher before the round ends', () => {
    const state = guesses(withWord('ZEBRA'), [1, 'e'])
    for (const viewer of [1, 2, null]) {
      const view = hangman.view(state, viewer)
      expect(view.word).toBeNull()
      const text = JSON.stringify(view)
      for (const hidden of ['Z', 'B', 'R', 'A']) {
        expect(text).not.toContain(`"letter":"${hidden}"`)
      }
      expect(text).not.toContain('ZEBRA')
      expect(view.slots?.map((s) => s.kind)).toEqual([
        'blank',
        'found',
        'blank',
        'blank',
        'blank',
      ])
    }
    expect(hangman.view(state, 0).word).toBe('ZEBRA')
  })

  it('has views that survive JSON', () => {
    const view = hangman.view(withWord(), 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })

  it('has a computer that sets a listed word at its level without repeating', () => {
    const brain = hangman.computer!
    const action = brain.choose(started(), 0, 'very-easy', rng0) as {
      type: 'word'
      word: string
      category: string
    }
    expect(levelOf(action.word)).toBe('very-easy')
    expect(DICTIONARY.get(action.word)).toBe(action.category)
    const state = hangman.apply(started(), 0, action, rng0)!
    expect(state.round?.word).toBe(action.word)

    const again = { ...started(), used: [action.word] }
    const second = brain.choose(again, 0, 'very-easy', rng0) as { word: string }
    expect(second.word).not.toBe(action.word)
  })

  it('has a computer guesser that plays legal letters and leaves rematches to people', () => {
    const brain = hangman.computer!
    for (const level of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      const state = withWord()
      const move = brain.choose(state, 1, level, rng0)
      expect(hangman.apply(state, 1, move, rng0), level).not.toBeNull()
    }
    const over = guesses(withWord(), [1, 'c'], [1, 'a'], [1, 't'])
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('guesses only from what a guesser can see', () => {
    // C_T with A wrong-free: candidates fit the visible pattern only.
    const view = {
      slots: [
        { kind: 'found', letter: 'C' },
        { kind: 'blank' },
        { kind: 'found', letter: 'T' },
      ] as const,
      guessed: ['C', 'T', 'E'],
      category: 'Animals',
    }
    expect(candidates({ ...view, slots: [...view.slots] })).toEqual(['CAT'])
    expect(chooseGuess({ ...view, slots: [...view.slots] }, 'hard', rng0)).toBe(
      'A',
    )
  })
})
