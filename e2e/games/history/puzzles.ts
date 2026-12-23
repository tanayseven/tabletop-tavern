import { expect, type Page } from '@playwright/test'
import type { Scenario } from './scenario'

/** Fills three empty cells, changes the last and erases it. */
function digits(board: string, empty: RegExp): Scenario {
  return {
    clicks: ['Easy'],
    play: async (page) => {
      const cells = page
        .getByRole('group', { name: board })
        .getByRole('button', { name: empty })
      for (let i = 0; i < 3; i++) {
        await cells.first().click()
        await page.keyboard.press(`${i + 1}`)
      }
      await page.keyboard.press('4')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
    },
    says: /3 changed to 4 at row \d, column \d.*Erased 4 at row \d, column \d$/,
  }
}

const killer = digits('Killer Sudoku board', /, empty,/)

function group(page: Page, name: string) {
  return page.getByRole('group', { name }).getByRole('button')
}

export const puzzles: Record<string, Scenario> = {
  sudoku: digits('Sudoku board', /, empty$/),
  'mini-sudoku': digits('Mini Sudoku board', /, empty$/),
  'killer-sudoku': {
    ...killer,
    // "Building a puzzle…" comes first.
    settle: (page) =>
      expect(page.locator('.status')).toHaveText('81 cells left'),
  },
  kakuro: digits('Kakuro board', /: empty\./),
  nonograms: {
    clicks: ['Hard'],
    play: async (page) => {
      const cells = group(page, 'Nonograms grid')
      for (let i = 0; i < 5; i++) await cells.nth(i).click()
      await cells.nth(0).click()
    },
    says: /Shaded row 1, column 5.*Cleared row 1, column 1$/,
  },
  crossword: {
    clicks: ['Easy'],
    play: async (page) => {
      for (let clue = 0; clue < 3; clue++) {
        for (let i = 0; i < 5; i++) await page.keyboard.press('A')
        await page.getByRole('button', { name: 'Next clue' }).click()
      }
    },
    says: /1 Across: A+.*\d+ Across: A+.*\d+ Across: A+/,
  },
  'word-search': {
    clicks: ['Hard', 'Surprise me'],
    play: async (page) => {
      const cells = group(page, 'Word Search grid')
      const letters = (await cells.allTextContents()).map((t) => t.trim()[0])
      const size = Math.sqrt(letters.length)
      const words = (await page.locator('.words li').allTextContents()).map(
        (text) => text.match(/[A-Z]+/)![0],
      )
      // Reads the words off the grid, as a player would.
      const ends = (word: string): [number, number] => {
        for (let from = 0; from < letters.length; from++) {
          for (const [dr, dc] of [-1, 0, 1].flatMap((r) =>
            [-1, 0, 1].map((c) => [r, c]),
          )) {
            const row = Math.floor(from / size) + dr * (word.length - 1)
            const column = (from % size) + dc * (word.length - 1)
            if (row < 0 || column < 0 || row >= size || column >= size) continue
            const step = dr * size + dc
            if ([...word].every((l, i) => letters[from + i * step] === l)) {
              return [from, from + (word.length - 1) * step]
            }
          }
        }
        throw new Error(`${word} is not in the grid`)
      }
      for (const word of words.slice(0, 5)) {
        for (const end of ends(word)) await cells.nth(end).click()
      }
    },
    says: /Found [A-Z]+$/,
  },
  'five-letter-word-guess': {
    clicks: ['Standard'],
    play: async (page) => {
      for (const word of ['plant', 'video', 'crush']) {
        await page.keyboard.type(word)
        await page.keyboard.press('Enter')
      }
    },
    says: /PLANT: (\d|no).*VIDEO: (\d|no)/,
  },
  'code-breaker': {
    clicks: ['Hard'],
    play: async (page) => {
      for (const guess of ['11223', '44556', '77881']) {
        await page.keyboard.type(guess)
        await page.keyboard.press('Enter')
      }
    },
    says: /1 1 2 2 3: \d right place, \d wrong place/,
  },
  'fifteen-puzzle': {
    clicks: ['Hard'],
    play: async (page) => {
      const slides = page
        .getByRole('group', { name: /Fifteen Puzzle board/ })
        .getByRole('button', { name: /can slide/ })
      for (let i = 0; i < 6; i++) await slides.first().click()
    },
    says: /Slid \d+.* (left|right|up|down)/,
  },
}
