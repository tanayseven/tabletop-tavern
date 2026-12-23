import { expect, type Page } from '@playwright/test'
import { HOT_SEAT, type Scenario } from './scenario'

/** Fires at one fresh cell, handing the device over if that was a miss. */
async function fireAt(page: Page, cell: string) {
  await page
    .getByRole('button', { name: new RegExp(`^Enemy sea, ${cell}, untried$`) })
    .click()
  const ready = page.getByRole('button', { name: /— show my boards$/ })
  if (await ready.isVisible()) await ready.click()
}

export const casual: Record<string, Scenario> = {
  'nine-mens-morris': {
    clicks: [...HOT_SEAT, 'Light'],
    play: async (page) => {
      const board = page.getByRole('group', { name: "Nine Men's Morris board" })
      // Light closes the top line and takes the piece on b4.
      for (const point of ['a7', 'b4', 'd7', 'c4', 'g7', 'b4']) {
        await board
          .getByRole('button', { name: new RegExp(`^${point},`) })
          .click()
      }
    },
    says: /Placed on g7, closing a mill.*Removed b4/,
  },
  mancala: {
    clicks: [...HOT_SEAT, 'Go first'],
    // The opening message is a line shorter than the ones about a sowing.
    settle: (page) => sow(page, 1),
    play: async (page) => {
      for (let i = 0; i < 6; i++) await sow(page, 1)
    },
    says: /Pit \d, \d seeds?/,
  },
  'dots-and-boxes': {
    clicks: ['Player vs Player', 'Continue', 'Heads', 'Continue', 'X'],
    play: async (page) => {
      for (const line of ['A1–B1', 'A1–A2', 'A2–B2', 'B1–B2', 'C1–D1']) {
        await page
          .getByRole('button', { name: new RegExp(`^Line ${line},`) })
          .click()
      }
    },
    says: /B1–B2, took 1 box/,
  },
  'chinese-checkers': {
    clicks: [...HOT_SEAT, 'Ruby'],
    play: async (page) => {
      const board = page.getByRole('group', { name: 'Chinese Checkers board' })
      const target = board.getByRole('button', { name: /legal move/ })
      const status = page.locator('.status')
      for (let i = 0; i < 4; i++) {
        const colour = i % 2 === 0 ? 'Ruby' : 'Jade'
        await expect(status).toContainText(`turn — ${colour}`)
        const pegs = board.getByRole('button', { name: `${colour} peg` })
        for (let peg = 0; (await target.count()) === 0; peg++) {
          await pegs.nth(peg).click()
        }
        await target.first().click()
      }
    },
    says: /Row \d+, hole \d+ to row \d+, hole \d+/,
  },
  ludo: {
    clicks: ['4 players', 'Continue', 'Medium', 'Roll for first turn', 'Start'],
    // A tied opening roll takes an extra line until the first turn is over.
    settle: (page) => ludoTurns(page, 1),
    play: (page) => ludoTurns(page, 4),
    says: /Opening roll: .*Rolled/,
  },
  'snakes-and-ladders': {
    clicks: ['4 players', 'Continue', 'Start'],
    play: async (page) => {
      const roll = page.getByRole('button', { name: 'Roll the die' })
      await roll.click()
      // Back to Player 1 once the three computers have rolled.
      await expect(roll).toBeDisabled()
      await expect(roll).toBeEnabled({ timeout: 20_000 })
    },
    says: /Player 1.*Computer 2.*Computer 3.*Computer 4/,
  },
  'sea-battle': {
    clicks: [
      ...HOT_SEAT,
      'Fire first',
      'Random fleet',
      'Ready',
      "I'm Player 2 — place my fleet",
      'Random fleet',
      'Ready',
      /^I'm Player \d — show my boards$/,
    ],
    play: async (page) => {
      for (const cell of ['A1', 'A2', 'C5', 'C6', 'J9', 'J10']) {
        const fresh = page.getByRole('button', {
          name: new RegExp(`^Enemy sea, ${cell}, untried$`),
        })
        if (await fresh.isVisible()) await fireAt(page, cell)
      }
    },
    says: /A1: (miss|hit|sank)/,
  },
  hangman: {
    clicks: ['Player vs Computer', 'Very Easy'],
    play: async (page) => {
      for (const letter of 'EZQAX') await page.keyboard.press(letter)
    },
    says: /[EZQ]: (not in the word|\d letters? filled in)/,
  },
  'memory-match': {
    clicks: ['Small (4×4)', ...HOT_SEAT],
    play: async (page) => {
      const board = page.getByRole('group', { name: 'Memory Match board' })
      const down = board.getByRole('button', { name: /face down$/ })
      for (let i = 0; i < 4; i++) {
        const left = await down.count()
        await down.first().click()
        await down.first().click()
        // A pair that doesn't match goes back face down on the next click.
        await expect(down).toHaveCount(left - 2)
        const status = await page.locator('.status').textContent()
        if (status?.includes("don't match")) {
          await board.getByRole('button').first().click({ force: true })
          await expect(down).toHaveCount(left)
        }
      }
    },
    says: /(no match|Found a pair of)/,
  },
}

/** Sows the `n`th pit from the left that may be sown. */
async function sow(page: Page, n: number) {
  await page
    .getByRole('group', { name: 'Mancala board' })
    .getByRole('button', { name: /can be played$/ })
    .nth(n - 1)
    .click()
}

/** Plays Ludo, taking any person's turns, until `n` more rolls are over. */
async function ludoTurns(page: Page, n: number) {
  const roll = page.getByRole('button', { name: 'Roll', exact: true })
  const token = page.getByRole('button', { name: /can move$/ })
  const event = page.locator('.status .event')
  let last = await event.textContent()
  for (let done = 0; done < n;) {
    if (await token.first().isVisible()) await token.first().click()
    else if (await roll.isEnabled()) await roll.click()
    await page.waitForTimeout(100)
    const now = await event.textContent()
    // "rolled 5." alone still waits for a token.
    if (now !== last && !/^\w+ rolled \d\.$/.test(now!)) done++
    last = now
  }
}
