import { expect, type Page } from '@playwright/test'
import { HOT_SEAT, type Scenario } from './scenario'

async function undo(page: Page) {
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
}

/** Turns or deals from the stock, which names itself by what is left in it. */
async function stock(page: Page, times: number) {
  const pile = page.getByRole('button', { name: /^Stock, / })
  for (let i = 0; i < times; i++) await pile.click()
}

/** The card tables, dealt at random: each play works whatever comes up. */
export const cards: Record<string, Scenario> = {
  freecell: {
    clicks: ['Random Deal'],
    play: async (page) => {
      // Clicked twice, the card at a column's foot goes up or to a free cell.
      for (const column of [1, 2, 3, 4]) {
        const feet = page
          .getByRole('group', { name: new RegExp(`^Column ${column}, `) })
          .getByRole('button')
        for (let i = 0; i < 2; i++) await feet.last().click()
      }
      for (let i = 0; i < 2; i++) await undo(page)
    },
    says: /Took back: \S+ to (free cell|its foundation|the foundations)/,
  },
  'spider-solitaire': {
    clicks: ['One suit'],
    play: async (page) => {
      for (let i = 0; i < 3; i++) {
        await stock(page, 1)
        await undo(page)
      }
    },
    says: /Took back: Dealt a row of ten/,
  },
  'pyramid-solitaire': {
    clicks: ['Standard'],
    play: async (page) => {
      await stock(page, 8)
      await undo(page)
    },
    says: /Took back: Turned /,
  },
  'tripeaks-solitaire': {
    clicks: ['Deal'],
    play: (page) => stock(page, 8),
    says: /Turned \w+ of \w+/,
  },
  'mahjong-solitaire': {
    clicks: ['Pagoda, 144 tiles', 'Winnable'],
    play: async (page) => {
      for (let i = 0; i < 4; i++) {
        await page.getByRole('button', { name: 'Hint', exact: true }).click()
        // The hint goes out with the first click, so find both tiles first.
        const pair = await page.locator('.tile.hint').elementHandles()
        expect(pair).toHaveLength(2)
        for (const tile of pair) await tile.click()
      }
      await undo(page)
      await page.getByRole('button', { name: /^Shuffle, / }).click()
    },
    says: /Took back: Removed .*Shuffled the tiles, 2 shuffles left/s,
  },
  hearts: {
    clicks: ['Easy', 'To 100 points'],
    play: async (page) => {
      const hand = page.getByRole('group', { name: 'Your hand' })
      for (let i = 0; i < 3; i++) {
        await hand.getByRole('button').nth(i).click()
      }
      await page.getByRole('button', { name: 'Pass 3 cards' }).click()
      const status = page.locator('.status')
      for (let trick = 0; trick < 2; trick++) {
        await expect(status).toHaveText(/Your (turn|lead)/, { timeout: 15_000 })
        await hand.locator('button:not(.unplayable)').first().click()
      }
      await expect(status).toHaveText(/ takes? the trick/, { timeout: 15_000 })
    },
    says: /Passed .+ to West.*takes? the trick/s,
  },
  'twenty-one': {
    clicks: ['Start'],
    play: async (page) => {
      const deal = page.getByRole('button', { name: 'Deal', exact: true })
      const stand = page.getByRole('button', { name: 'Stand', exact: true })
      for (let i = 0; i < 2; i++) {
        await deal.click()
        // A natural settles the hand before there is anything to decide.
        if (await stand.isVisible()) await stand.click()
        await expect(deal).toBeVisible({ timeout: 15_000 })
      }
    },
    says: /You (won|lost|tied) this hand/,
  },
  dominoes: {
    clicks: ['Draw', ...HOT_SEAT, 'Lead the first hand'],
    play: async (page) => {
      const show = page.getByRole('button', {
        name: /^Show Player \d's tiles$/,
      })
      const draw = page.getByRole('button', { name: 'Draw', exact: true })
      const pass = page.getByRole('button', { name: 'Pass', exact: true })
      for (let i = 0; i < 8; i++) {
        if (await show.isVisible()) await show.click()
        if (await draw.isEnabled()) await draw.click()
        else if (await pass.isEnabled()) await pass.click()
        else {
          await page.locator('.tile.playable').first().click()
          const here = page.getByRole('button', { name: /play the selected/ })
          if ((await here.count()) > 0) await here.first().click()
        }
      }
    },
    says: /Led \d–\d.*\d–\d on the (left|right) end/s,
  },
}
