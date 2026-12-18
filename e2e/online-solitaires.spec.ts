import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The solitaires online, end to end: two browsers in one room over the local
 * signalling server (started by playwright.config.ts), racing on the same deal
 * or sharing one table. See e2e/online.spec.ts for how the rooms themselves
 * are tested; this file only checks that the solitaires play through them.
 */

const SIGNAL = 'ws://localhost:8787'

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  await context.addInitScript((url) => {
    localStorage.setItem('tavern.signal-url', url)
    localStorage.setItem('tavern.ice', '[]')
  }, SIGNAL)
  return context.newPage()
}

async function hostRoom(page: Page, name: string): Promise<string> {
  await page.goto('/#/online')
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Host', exact: true }).click()
  const heading = page.getByRole('heading', {
    level: 1,
    name: /^Room [A-Z]{6}$/,
  })
  await expect(heading).toBeVisible()
  return (await heading.textContent())!.replace('Room ', '')
}

async function joinByLink(guest: Page, code: string, name: string) {
  await guest.goto(`/#/online/${code}`)
  await guest.getByLabel('Your name').fill(name)
  await guest.getByRole('button', { name: 'Join' }).click()
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    guest.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })
}

/** Hana hosts, Ben joins, both sit at `gameId` in `mode`, and Hana starts. */
async function startTogether(
  browser: Browser,
  gameId: string,
  mode: 'race' | 'coop',
): Promise<[Page, Page]> {
  const hana = await player(browser)
  const ben = await player(browser)
  const code = await hostRoom(hana, 'Hana')
  await joinByLink(ben, code, 'Ben')

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await hana.getByRole('combobox', { name: 'Mode' }).selectOption(mode)
  await expect(
    ben.getByText(mode === 'race' ? /^Mode: Race/ : /^Mode: Co-op/),
  ).toBeVisible()

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: /Seat 1(?!\d)/ }),
  ).toContainText('Hana')
  await ben.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')
  await hana.getByRole('button', { name: 'Start game' }).click()
  return [hana, ben]
}

const standings = (page: Page) =>
  page.getByRole('region', { name: 'Standings' })

test('two people race through the same Klondike deal', async ({ browser }) => {
  const [hana, ben] = await startTogether(browser, 'solitaire', 'race')

  // The same deal for both: the stock holds the same 24 cards.
  const stock = (page: Page) =>
    page.getByRole('button', { name: /^Stock, 24 cards/ })
  await expect(stock(hana)).toBeVisible()
  await expect(stock(ben)).toBeVisible()

  // Each table is its own: Hana's draw doesn't touch Ben's.
  await stock(hana).click()
  await expect(hana.getByText('Moves: 1')).toBeVisible()
  await expect(ben.getByText('Moves: 0')).toBeVisible()

  await expect(standings(hana).getByRole('listitem')).toHaveCount(2)
  await expect(standings(hana)).toContainText('Hana (you)')
  await expect(standings(ben)).toContainText('Ben (you)')

  // Giving up ends Ben's table, and the standings say so on both screens.
  await ben.getByRole('button', { name: 'Give up', exact: true }).click()
  await expect(
    standings(hana).getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toContainText('Out')
  await expect(ben.getByText('You gave up.')).toBeVisible()
  await expect(ben.getByRole('button', { name: /^Stock/ })).toBeDisabled()
  // Hana plays on.
  await expect(hana.getByRole('button', { name: /^Stock/ })).toBeEnabled()
})

test('two people share one Klondike table in co-op', async ({ browser }) => {
  const [hana, ben] = await startTogether(browser, 'solitaire', 'coop')

  await hana.getByRole('button', { name: /^Stock, 24 cards/ }).click()
  // One table: Ben sees Hana's draw, and can draw next himself.
  await expect(ben.getByText('Moves: 1')).toBeVisible()
  await ben.getByRole('button', { name: /^Stock, 23 cards/ }).click()
  await expect(hana.getByText('Moves: 2')).toBeVisible()
  await expect(standings(hana)).toContainText('Together: 0%')
  await expect(standings(ben)).toContainText('Together: 0%')
})

test('two people share one FreeCell table, and either can give it up', async ({
  browser,
}) => {
  const [hana, ben] = await startTogether(browser, 'freecell', 'coop')

  // Hana parks the foot of the first column in a free cell; Ben sees it.
  await hana.getByRole('button', { name: /column 1, at the foot/ }).click()
  await hana.getByRole('button', { name: 'Free cell 1, empty' }).click()
  await expect(ben.getByText(/^Moves: [1-9]/)).toBeVisible()
  await expect(standings(ben)).toContainText('Together:')

  // Giving up in co-op ends the one table for everyone.
  await ben
    .getByRole('button', { name: 'Give up, ending the board for everyone' })
    .click()
  await expect(standings(hana)).toContainText('Over')
  await expect(
    hana.getByRole('button', { name: /column 2, at the foot/ }),
  ).toBeDisabled()
})
