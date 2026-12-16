/**
 * Stored puzzles, in the shorthand `parsePuzzle` reads: one string per row,
 * `.` for a dark square and the solution digit for a white one.
 */

/**
 * Two per difficulty, made by the generator and kept here so it has
 * something to fall back on if every bounded attempt fails: a player never
 * waits on an unlucky run of random numbers. The tests hold each one to the
 * same standard as a freshly generated puzzle.
 */
export const FALLBACKS = {
  easy: [
    ['......', '....21', '..5213', '..213.', '.2134.', '.13...'],
    ['......', '...98.', '.5879.', '.97.51', '..6973', '..98..'],
  ],
  medium: [
    [
      '........',
      '.79.....',
      '.271.986',
      '...42791',
      '...314..',
      '.79846..',
      '.986.891',
      '......83',
    ],
    [
      '........',
      '...89...',
      '..5372..',
      '..89.789',
      '.976.351',
      '.897.89.',
      '...5147.',
      '....29..',
    ],
  ],
  hard: [
    [
      '..........',
      '....7849..',
      '...926873.',
      '..52....51',
      '.12.....23',
      '.84.....75',
      '.79.....62',
      '.96....21.',
      '..769283..',
      '...1342...',
    ],
    [
      '..........',
      '.....968..',
      '.....72964',
      '....98..32',
      '..4352..21',
      '.172...143',
      '.89..1237.',
      '.28..76...',
      '.36598....',
      '...872....',
    ],
  ],
} as const satisfies Record<string, readonly (readonly string[])[]>

/**
 * The design doc's reference puzzle: a fixed Easy puzzle known to have
 * exactly one solution, and the first of the doc mockup's original puzzles.
 *
 *   ......
 *   ....62     row 2: an across run of 8, under clues of 30 and 11
 *   ..1279     row 3: an across run of 19
 *   ..798.     row 4: an across run of 24
 *   .8479.     row 5: an across run of 28
 *   .93...     row 6: an across run of 12
 */
export const REFERENCE = [
  '......',
  '....62',
  '..1279',
  '..798.',
  '.8479.',
  '.93...',
] as const

/**
 * The mockup's other original puzzles: an Easy, two Medium and two Hard. A
 * row of the first Medium, `.459.479`, holds two runs that share digits.
 */
export const DOC_PUZZLES = {
  easy: [['......', '...15.', '.8639.', '.61248', '..8579', '..96..']],
  medium: [
    [
      '........',
      '....89..',
      '...8159.',
      '.459.479',
      '.124..47',
      '.312.135',
      '..3689..',
      '...51...',
    ],
    [
      '........',
      '.....57.',
      '.42..869',
      '.86.2734',
      '..52698.',
      '.791..26',
      '.9851.97',
      '..793...',
    ],
  ],
  hard: [
    [
      '..........',
      '......79..',
      '...97385..',
      '..9481.26.',
      '..86...148',
      '.37.....56',
      '.941...71.',
      '..56.5397.',
      '...35124..',
      '...26.....',
    ],
    [
      '..........',
      '...62.89..',
      '...14235..',
      '..53.12...',
      '..97.9758.',
      '.....5147.',
      '.......79.',
      '...598.13.',
      '...14952..',
      '...48.93..',
    ],
  ],
} as const satisfies Record<string, readonly (readonly string[])[]>
