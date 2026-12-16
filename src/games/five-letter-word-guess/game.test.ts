import { describe, expect, it } from 'vitest'
import {
  backspace,
  describeGuess,
  describeTile,
  isOver,
  keyMarks,
  letterForKey,
  markGuess,
  MAX_GUESSES,
  newGame,
  pickAnswer,
  status,
  statusText,
  strictProblem,
  submit,
  tileAt,
  typeLetter,
  type Game,
  type Mark,
  type Rules,
} from './game'
import { ANSWERS } from './words'

/** Reads marks from a 5-char string: R right, E elsewhere, '.' absent. */
function marks(spec: string): Mark[] {
  return [...spec].map((c) =>
    c === 'R' ? 'right' : c === 'E' ? 'elsewhere' : 'absent',
  )
}

/** Types every character of `text`, as a physical keyboard would. */
function type(game: Game, text: string): Game {
  return [...text].reduce(typeLetter, game)
}

/** Types `word` and presses Enter. */
function guess(game: Game, word: string): Game {
  return submit(type(game, word))
}

function start(answer: string, rules: Rules = 'standard'): Game {
  return newGame(answer, rules)
}

/** A sequence that returns each value in turn, then repeats the last. */
function sequence(...values: number[]): () => number {
  let i = 0
  return () => values[Math.min(i++, values.length - 1)]
}

describe('markGuess', () => {
  it('marks right-place letters and letters not in the word', () => {
    expect(markGuess('blast', 'plant')).toEqual(marks('.RR.R'))
  })

  it('marks letters present elsewhere', () => {
    expect(markGuess('talon', 'plant')).toEqual(marks('EEE.E'))
  })

  it('marks every letter absent when none is in the answer', () => {
    expect(markGuess('choir', 'plant')).toEqual(marks('.....'))
  })

  it('marks the answer itself right in every position', () => {
    expect(markGuess('plant', 'plant')).toEqual(marks('RRRRR'))
  })
})

describe('repeated letters', () => {
  it('marks only the first of two copies when the answer has one', () => {
    // STAIR has one T; TOTAL has two, neither in place.
    expect(markGuess('total', 'stair')).toEqual(marks('E..E.'))
  })

  it('lets a right-place copy claim the letter before an earlier one', () => {
    expect(markGuess('treat', 'plant')).toEqual(marks('...ER'))
  })

  it('marks a single copy elsewhere when the answer has two', () => {
    // LEVER has two Es; EARTH has one. (Its R is elsewhere too.)
    expect(markGuess('earth', 'lever')).toEqual(marks('E.E..'))
  })

  it('marks two copies in each, with one in place', () => {
    // LEVER: E second and fourth. EERIE: E first, second and fifth. The
    // second E is in place; the first claims the other copy; the last has none.
    expect(markGuess('eerie', 'lever')).toEqual(marks('ERE..'))
  })
})

describe('entering a guess', () => {
  it('refuses a short row without using a guess', () => {
    const game = guess(start('plant'), 'pla')
    expect(game.guesses).toHaveLength(0)
    expect(game.typed).toBe('pla')
    expect(game.refusal).toMatch(/^Not enough letters/)
    expect(statusText(game)).toMatch(/^Not enough letters/)
  })

  it('refuses a word not on the list, naming it, without using a guess', () => {
    const game = guess(start('plant'), 'qzxvw')
    expect(game.guesses).toHaveLength(0)
    expect(game.typed).toBe('qzxvw')
    expect(game.refusal).toMatch(/^QZXVW is not in the word list/)
  })

  it('treats upper and lower case as the same', () => {
    const game = guess(start('plant'), 'BLAST')
    expect(game.guesses).toHaveLength(1)
    expect(game.guesses[0].word).toBe('blast')
  })

  it('removes the last letter on Back', () => {
    expect(backspace(type(start('plant'), 'plan')).typed).toBe('pla')
    expect(backspace(start('plant')).typed).toBe('')
  })

  it('ignores a sixth letter', () => {
    expect(type(start('plant'), 'plantx').typed).toBe('plant')
  })

  it('accepts a repeated guess and uses a guess for it', () => {
    const game = guess(guess(start('plant'), 'blast'), 'blast')
    expect(game.guesses).toHaveLength(2)
    expect(game.refusal).toBeNull()
  })

  it('ignores digits, spaces and punctuation', () => {
    expect(type(start('plant'), 'p1 a-!').typed).toBe('pa')
    expect(letterForKey('7')).toBeNull()
    expect(letterForKey(' ')).toBeNull()
    expect(letterForKey('Enter')).toBeNull()
    expect(letterForKey('Q')).toBe('q')
  })

  it('clears a refusal at the next keystroke', () => {
    const refused = guess(start('plant'), 'pla')
    expect(typeLetter(refused, 'n').refusal).toBeNull()
    expect(backspace(refused).refusal).toBeNull()
  })

  it('does not change the game it was given', () => {
    const before = type(start('plant'), 'blast')
    submit(before)
    expect(before.guesses).toHaveLength(0)
    expect(before.typed).toBe('blast')
  })
})

describe('strict rules', () => {
  const afterTreat = guess(start('plant', 'strict'), 'treat')

  it('keeps a right-place letter in place', () => {
    const game = guess(afterTreat, 'stair')
    expect(game.guesses).toHaveLength(1)
    expect(game.refusal).toMatch(/the fifth letter must be T/)
  })

  it('requires an elsewhere letter to be used again', () => {
    const game = guess(afterTreat, 'blunt')
    expect(game.guesses).toHaveLength(1)
    expect(game.refusal).toMatch(/the guess must contain A/)
  })

  it('allows letters already ruled out', () => {
    // R was ruled out by TREAT.
    expect(guess(afterTreat, 'grant').guesses).toHaveLength(2)
  })

  it('counts copies when two of a letter were found', () => {
    // Against LEVER, EERIE found two Es (one in place) -- so one E is not
    // enough even with the second letter kept.
    const game = guess(start('lever'), 'eerie')
    expect(strictProblem('react', game.guesses)).toMatch(
      /must contain E 2 times/,
    )
  })

  it('names the first problem only', () => {
    expect(strictProblem('blunt', afterTreat.guesses)).toBe(
      'the guess must contain A',
    )
  })

  it('is not applied under standard rules', () => {
    const game = guess(guess(start('plant'), 'treat'), 'stair')
    expect(game.guesses).toHaveLength(2)
  })
})

describe('keyMarks', () => {
  it('keeps the best mark a letter has had', () => {
    // PLANT: BLAST puts A in place; TALON then has A elsewhere.
    let game = guess(start('plant'), 'blast')
    expect(keyMarks(game).get('a')).toBe('right')
    game = guess(game, 'talon')
    expect(keyMarks(game).get('a')).toBe('right')
    expect(keyMarks(game).get('o')).toBe('absent')
    expect(keyMarks(game).get('z')).toBeUndefined()
  })

  it('still lets a letter ruled out be typed', () => {
    const game = guess(start('plant'), 'choir')
    expect(keyMarks(game).get('c')).toBe('absent')
    expect(typeLetter(game, 'c').typed).toBe('c')
  })
})

describe('winning and losing', () => {
  it('wins on a correct guess', () => {
    const game = guess(start('plant'), 'plant')
    expect(status(game)).toBe('won')
    expect(statusText(game)).toBe('Solved in 1 of 6! The word was PLANT.')
  })

  it('counts solving on the sixth guess as a win', () => {
    let game = start('plant')
    for (let i = 0; i < MAX_GUESSES - 1; i++) game = guess(game, 'choir')
    expect(status(game)).toBe('playing')
    game = guess(game, 'plant')
    expect(status(game)).toBe('won')
  })

  it('loses after six wrong guesses and shows the answer', () => {
    let game = start('plant')
    for (let i = 0; i < MAX_GUESSES; i++) game = guess(game, 'choir')
    expect(status(game)).toBe('lost')
    expect(statusText(game)).toBe('Out of guesses. The word was PLANT.')
  })

  it('ignores typing, Back and Enter once the puzzle has ended', () => {
    const won = guess(start('plant'), 'plant')
    expect(isOver(won)).toBe(true)
    expect(typeLetter(won, 'a')).toBe(won)
    expect(backspace(won)).toBe(won)
    expect(submit(won)).toBe(won)
  })
})

describe('answers', () => {
  it('gives the same answer for the same random sequence', () => {
    expect(pickAnswer(sequence(0.42))).toBe(pickAnswer(sequence(0.42)))
    expect(pickAnswer(() => 0)).toBe(ANSWERS[0])
  })

  it('never repeats the answer just played', () => {
    for (const r of [0, 0.25, 0.5, 0.999]) {
      const first = pickAnswer(() => r)
      expect(pickAnswer(() => r, first)).not.toBe(first)
    }
  })
})

describe('status line and labels', () => {
  it('reads every letter of the last guess and names the next guess', () => {
    const game = guess(start('plant'), 'treat')
    expect(statusText(game)).toBe(
      'TREAT: T not in the word, R not in the word, E not in the word, ' +
        'A elsewhere, T right place. Guess 2 of 6.',
    )
  })

  it('starts by asking for the first guess', () => {
    expect(statusText(start('plant'))).toBe(
      'Guess 1 of 6. Type a five-letter word.',
    )
  })

  it('describes a guess in words', () => {
    expect(
      describeGuess({ word: 'blast', marks: markGuess('blast', 'plant') }),
    ).toBe(
      'BLAST: B not in the word, L right place, A right place, ' +
        'S not in the word, T right place.',
    )
  })

  it('labels marked, typed and empty tiles', () => {
    const game = type(guess(start('plant'), 'blast'), 'pl')
    expect(describeTile(game, 0, 1)).toBe('Row 1, letter 2: L, right place')
    expect(describeTile(game, 1, 0)).toBe('Row 2, letter 1: P, not yet checked')
    expect(describeTile(game, 1, 2)).toBe('Row 2, letter 3: empty')
    expect(tileAt(game, 5, 4)).toEqual({ letter: '', mark: null })
  })
})

/** A small seeded generator, so the sweeps below are the same every run. */
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('marking, swept over many answers and guesses', () => {
  it('claims each copy of a letter at most once, right places first', () => {
    const rng = seeded(7)
    for (let n = 0; n < 2000; n++) {
      const answer = ANSWERS[Math.floor(rng() * ANSWERS.length)]
      const word = ANSWERS[Math.floor(rng() * ANSWERS.length)]
      const result = markGuess(word, answer)
      for (let i = 0; i < 5; i++) {
        // Right exactly where the letters agree.
        expect(result[i] === 'right').toBe(word[i] === answer[i])
      }
      for (const letter of new Set(word)) {
        const inGuess = [...word].filter((c) => c === letter).length
        const inAnswer = [...answer].filter((c) => c === letter).length
        const found = [...word].filter(
          (c, i) => c === letter && result[i] !== 'absent',
        ).length
        // Every copy the answer has is found, up to the copies guessed.
        expect(found).toBe(Math.min(inGuess, inAnswer))
      }
    }
  })

  it('always accepts the answer under Strict, whatever came before', () => {
    // The answer keeps every finding by definition, so Strict can never
    // lock a player out of the solution.
    const rng = seeded(11)
    for (let n = 0; n < 300; n++) {
      const answer = ANSWERS[Math.floor(rng() * ANSWERS.length)]
      let game = start(answer, 'strict')
      for (let g = 0; g < MAX_GUESSES - 1 && !isOver(game); g++) {
        const word = ANSWERS[Math.floor(rng() * ANSWERS.length)]
        if (strictProblem(word, game.guesses) === null) {
          game = guess(game, word)
        }
      }
      if (isOver(game)) continue
      expect(strictProblem(answer, game.guesses)).toBeNull()
      expect(status(guess(game, answer))).toBe('won')
    }
  })
})

describe('Strict rules, further cases', () => {
  it('keeps a finding from an older guess, not only the last one', () => {
    let game = guess(start('plant', 'strict'), 'treat')
    // GRANT keeps A and T; a later guess must still keep them.
    game = guess(game, 'grant')
    expect(game.guesses).toHaveLength(2)
    game = guess(game, 'stair')
    expect(game.guesses).toHaveLength(2)
    expect(game.refusal).toBe(
      'Strict rules: the fifth letter must be T. Still guess 3 of 6.',
    )
  })

  it('cannot change the rules once the puzzle has started', () => {
    const game = guess(start('plant', 'strict'), 'treat')
    expect(game.rules).toBe('strict')
    expect(guess(game, 'grant').rules).toBe('strict')
  })
})
