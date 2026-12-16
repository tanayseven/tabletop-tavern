import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  checkWord,
  deal,
  DICTIONARY,
  DIFFICULTIES,
  EMPTY_TALLY,
  guess,
  isSolved,
  keyState,
  levelOf,
  MAX_MISSES,
  misses,
  newRound,
  outcome,
  score,
  slots,
  spokenWord,
  statusText,
  tallyText,
  toLetter,
  UNCOMMON,
  wordsAt,
  wrongGuessesLeft,
  type Difficulty,
  type Round,
} from './game'

/** Plays each character of `keys` in turn, as if typed. */
function play(round: Round, keys: string): Round {
  return [...keys].reduce(guess, round)
}

const banana = () => newRound('banana', 'Food and drink')
const FIVE_MISSES = 'QXZJK'

/** A seeded generator, so a shuffle test isn't tied to one fixed order. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

describe('word list', () => {
  it('holds only words of 3 to 12 letters A to Z', () => {
    for (const word of DICTIONARY.keys()) {
      expect(word).toMatch(/^[A-Z]{3,12}$/)
    }
  })

  it('gives every word one of the categories', () => {
    for (const category of DICTIONARY.values()) {
      expect(CATEGORIES).toContain(category)
    }
  })

  it('sorts every word into exactly one level', () => {
    const total = LEVELS.reduce((n, level) => n + wordsAt(level).length, 0)
    expect(total).toBe(DICTIONARY.size)
    for (const word of DICTIONARY.keys()) {
      expect(LEVELS.filter((l) => wordsAt(l).includes(word))).toHaveLength(1)
    }
  })

  it('has enough words at every level for many rounds', () => {
    for (const level of LEVELS) {
      expect(wordsAt(level).length).toBeGreaterThanOrEqual(50)
    }
  })

  it('offers the four levels in the usual order', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })
})

describe('levelOf', () => {
  it('puts words of 8 to 12 letters at Very Easy', () => {
    expect(levelOf('ELEPHANT')).toBe('very-easy')
    expect(levelOf('PHOTOGRAPHER')).toBe('very-easy')
  })

  it('puts words of 6 or 7 letters at Easy, uncommon letters or not', () => {
    expect(levelOf('BANANA')).toBe('easy')
    expect(levelOf('JAGUAR')).toBe('easy')
    expect(levelOf('PENGUIN')).toBe('easy')
  })

  it('puts short words without J, K, Q, V, W, X, Y or Z at Medium', () => {
    expect(levelOf('CAT')).toBe('medium')
    expect(levelOf('TIGER')).toBe('medium')
  })

  it('puts short words with an uncommon letter at Hard', () => {
    for (const letter of UNCOMMON) {
      expect(levelOf(`A${letter}E`)).toBe('hard')
    }
    expect(levelOf('ZEBRA')).toBe('hard')
  })
})

describe('deal', () => {
  it.each([
    ['very-easy', 8, 12],
    ['easy', 6, 7],
    ['medium', 3, 5],
    ['hard', 3, 5],
  ] as const)('deals %s words of %i to %i letters', (level, min, max) => {
    let bag: string[] = []
    const rng = mulberry32(7)
    for (let i = 0; i < 40; i++) {
      const dealt = deal(bag, level, rng)
      bag = dealt.bag
      expect(dealt.entry.word.length).toBeGreaterThanOrEqual(min)
      expect(dealt.entry.word.length).toBeLessThanOrEqual(max)
      const uncommon = [...dealt.entry.word].some((l) => UNCOMMON.includes(l))
      if (level === 'medium') expect(uncommon).toBe(false)
      if (level === 'hard') expect(uncommon).toBe(true)
    }
  })

  it('deals each word with its own category', () => {
    const { entry } = deal([], 'easy', () => 0)
    expect(entry.category).toBe(DICTIONARY.get(entry.word))
  })

  it("doesn't repeat a word until every word at its level has been dealt", () => {
    const pool = wordsAt('hard')
    const rng = mulberry32(42)
    let bag: string[] = []
    const seen = new Set<string>()
    for (let i = 0; i < pool.length; i++) {
      const dealt = deal(bag, 'hard', rng)
      bag = dealt.bag
      expect(seen.has(dealt.entry.word)).toBe(false)
      seen.add(dealt.entry.word)
    }
    expect(seen.size).toBe(pool.length)
    // The pass is over: the next deal starts a fresh shuffle of the same words.
    expect(bag).toEqual([])
    expect(pool).toContain(deal(bag, 'hard', rng).entry.word)
  })

  it('leaves the bag it was given untouched', () => {
    const bag = ['CAT', 'DOG']
    deal(bag, 'medium', () => 0)
    expect(bag).toEqual(['CAT', 'DOG'])
  })
})

describe('checkWord', () => {
  it('accepts a listed word in any case, trimmed, and capitalises it', () => {
    expect(checkWord('  Banana ')).toEqual({ ok: true, word: 'BANANA' })
  })

  it('refuses words shorter than 3 or longer than 12 letters', () => {
    const tiny = new Map([
      ['OX', 'x'],
      ['ABCDEFGHIJKLM', 'x'],
    ])
    expect(checkWord('ox', tiny)).toMatchObject({ ok: false })
    expect(checkWord('abcdefghijklm', tiny)).toMatchObject({ ok: false })
  })

  it('refuses anything but the letters A to Z', () => {
    for (const bad of ['ice cream', 'x-ray', "o'clock", 'r2d2', 'café']) {
      const check = checkWord(bad)
      expect(check.ok).toBe(false)
      if (!check.ok) expect(check.error).toMatch(/Letters only/)
    }
  })

  it('refuses a word missing from the list', () => {
    const check = checkWord('bananna')
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.error).toMatch(/isn't in the word list/)
  })

  it('refuses an empty word', () => {
    expect(checkWord('   ').ok).toBe(false)
  })
})

describe('guess', () => {
  it('fills every blank holding a right letter, at no cost', () => {
    const round = guess(banana(), 'A')
    expect(
      slots(round).map((s) => (s.kind === 'found' ? s.letter : '_')),
    ).toEqual(['_', 'A', '_', 'A', '_', 'A'])
    expect(misses(round)).toEqual([])
    expect(wrongGuessesLeft(round)).toBe(MAX_MISSES)
  })

  it('counts a wrong letter as exactly one miss', () => {
    const round = guess(banana(), 'E')
    expect(misses(round)).toEqual(['E'])
    expect(wrongGuessesLeft(round)).toBe(MAX_MISSES - 1)
  })

  it('ignores a letter already used, right or wrong', () => {
    const round = play(banana(), 'AE')
    expect(guess(round, 'A')).toBe(round)
    expect(guess(round, 'E')).toBe(round)
    expect(misses(round)).toHaveLength(1)
  })

  it('treats upper and lower case as the same letter', () => {
    const round = guess(banana(), 'n')
    expect(round.guessed).toEqual(['N'])
    expect(guess(round, 'N')).toBe(round)
  })

  it('ignores keys that are not letters', () => {
    const round = banana()
    for (const key of ['1', ' ', '-', 'Enter', 'é', 'ab']) {
      expect(guess(round, key)).toBe(round)
    }
    expect(toLetter('Shift')).toBeNull()
  })
})

describe('winning and losing', () => {
  it('wins the moment the last blank is filled', () => {
    const round = play(banana(), 'BA')
    expect(outcome(round)).toBeNull()
    const won = guess(round, 'N')
    expect(isSolved(won)).toBe(true)
    expect(outcome(won)).toBe('won')
  })

  it('still wins with five wrong guesses already made', () => {
    const round = play(banana(), FIVE_MISSES + 'BAN')
    expect(misses(round)).toHaveLength(5)
    expect(outcome(round)).toBe('won')
  })

  it('loses on the sixth wrong guess, showing the missed letters', () => {
    const round = play(banana(), 'A' + FIVE_MISSES)
    expect(outcome(round)).toBeNull()
    const lost = guess(round, 'W')
    expect(outcome(lost)).toBe('lost')
    expect(misses(lost)).toHaveLength(MAX_MISSES)
    expect(slots(lost)).toEqual([
      { kind: 'missed', letter: 'B' },
      { kind: 'found', letter: 'A' },
      { kind: 'missed', letter: 'N' },
      { kind: 'found', letter: 'A' },
      { kind: 'missed', letter: 'N' },
      { kind: 'found', letter: 'A' },
    ])
  })

  it('accepts no letters after the round ends', () => {
    const won = play(banana(), 'BAN')
    expect(guess(won, 'E')).toBe(won)
    const lost = play(banana(), FIVE_MISSES + 'W')
    expect(guess(lost, 'B')).toBe(lost)
  })
})

describe('keyState', () => {
  it('marks used letters as right or wrong', () => {
    const round = play(banana(), 'AE')
    expect(keyState(round, 'A')).toBe('right')
    expect(keyState(round, 'E')).toBe('wrong')
    expect(keyState(round, 'B')).toBe('unused')
  })
})

describe('spokenWord', () => {
  it('reads the word letter by letter, naming blanks', () => {
    expect(spokenWord(guess(newRound('cat', null), 'A'))).toBe(
      'Word, 3 letters: blank, A, blank',
    )
  })

  it('names the missed letters after a loss', () => {
    const lost = play(newRound('cat', null), 'A' + 'QXZJKW')
    expect(spokenWord(lost)).toBe('Word, 3 letters: C, missed, A, T, missed')
  })
})

describe('statusText', () => {
  it('says how many wrong guesses are left, solo', () => {
    expect(statusText(banana(), null)).toBe(
      'Guess a letter — 6 wrong guesses left.',
    )
    expect(statusText(guess(banana(), 'E'), null)).toBe(
      'Guess a letter — 5 wrong guesses left.',
    )
  })

  it('uses the singular with one wrong guess left', () => {
    expect(statusText(play(banana(), FIVE_MISSES), null)).toMatch(
      /1 wrong guess left\.$/,
    )
  })

  it('names whose guess it is with two players', () => {
    expect(statusText(banana(), 'p1')).toBe(
      'Player 2, guess a letter — 6 wrong guesses left.',
    )
  })

  it('gives a different message for a win and a loss, both naming the word', () => {
    const won = statusText(play(banana(), 'BAN'), null)
    const lost = statusText(play(banana(), FIVE_MISSES + 'W'), null)
    expect(won).not.toBe(lost)
    expect(won).toContain('BANANA')
    expect(lost).toContain('BANANA')
  })

  it('names who takes the point with two players', () => {
    expect(statusText(play(banana(), 'BAN'), 'p1')).toMatch(
      /Point to Player 2\.$/,
    )
    expect(statusText(play(banana(), FIVE_MISSES + 'W'), 'p1')).toMatch(
      /Point to Player 1\.$/,
    )
  })
})

describe('score', () => {
  it('counts solo rounds as solved out of played', () => {
    let tally = score(EMPTY_TALLY, 'won', null)
    tally = score(tally, 'lost', null)
    tally = score(tally, 'won', null)
    expect(tallyText(tally, true)).toBe('Solved 2 of 3')
  })

  it('gives a solved word to the guesser', () => {
    expect(score(EMPTY_TALLY, 'won', 'p1')).toMatchObject({ p1: 0, p2: 1 })
  })

  it('gives an unsolved word to the setter', () => {
    expect(score(EMPTY_TALLY, 'lost', 'p1')).toMatchObject({ p1: 1, p2: 0 })
  })

  it('shows both players in the two-player tally', () => {
    expect(tallyText({ ...EMPTY_TALLY, p1: 2, p2: 1 }, false)).toBe(
      'Player 1: 2 · Player 2: 1',
    )
  })
})

describe('complete rounds', () => {
  it('always ends, won or lost but never both, within the alphabet', () => {
    const rng = mulberry32(3)
    for (const level of LEVELS) {
      let bag: string[] = []
      for (let n = 0; n < 60; n++) {
        const dealt = deal(bag, level, rng)
        bag = dealt.bag
        expect(levelOf(dealt.entry.word)).toBe(level)
        let round = newRound(dealt.entry.word, dealt.entry.category)
        // Guess the alphabet in a random order until the round ends.
        const order = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].sort(() => rng() - 0.5)
        let presses = 0
        for (const letter of order) {
          if (outcome(round) !== null) break
          round = guess(round, letter)
          presses++
        }
        const result = outcome(round)
        expect(result).not.toBeNull()
        expect(misses(round).length).toBeLessThanOrEqual(MAX_MISSES)
        if (result === 'won') expect(isSolved(round)).toBe(true)
        else expect(misses(round)).toHaveLength(MAX_MISSES)
        // The round ended on the last press, and takes no more.
        expect(round.guessed).toHaveLength(presses)
        expect(guess(round, order[order.length - 1])).toBe(round)
      }
    }
  })

  it('solves every Hard word from its own letters, with no miss', () => {
    // "Hard but always fair": the word's own letters alone solve it, so no
    // Hard word demands more than its distinct letters.
    for (const word of wordsAt('hard')) {
      const round = play(newRound(word, null), [...new Set(word)].join(''))
      expect(outcome(round)).toBe('won')
      expect(misses(round)).toHaveLength(0)
    }
  })
})
