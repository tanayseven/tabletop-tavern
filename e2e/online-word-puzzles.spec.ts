import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The word and sliding puzzles online, end to end: two browsers in one room
 * through the local signalling server (see online.spec.ts, which this follows),
 * racing on boards of their own or solving one board together.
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

/**
 * Hana hosts, Ben joins by the room's link, Hana picks `game` in `mode`, both
 * sit, and Hana starts.
 */
async function startPuzzle(
  browser: Browser,
  game: string,
  mode: 'race' | 'coop',
): Promise<[Page, Page]> {
  const hana = await player(browser)
  const ben = await player(browser)
  const code = await hostRoom(hana, 'Hana')
  await joinByLink(ben, code, 'Ben')
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toBeVisible()

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(game)
  await hana.getByRole('combobox', { name: 'Mode' }).selectOption(mode)
  await expect(
    ben.getByText(mode === 'race' ? /^Mode: Race/ : /^Mode: Co-op/),
  ).toBeVisible()

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(ben.getByRole('button', { name: 'Sit here' })).not.toHaveCount(0)
  await ben.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')
  await hana.getByRole('button', { name: 'Start game' }).click()

  for (const page of [hana, ben]) {
    await expect(page.getByRole('region', { name: 'Standings' })).toBeVisible()
  }
  return [hana, ben]
}

const wordTile = (page: Page, row: number, letter: number) =>
  page.getByRole('img', { name: new RegExp(`^Row ${row}, letter ${letter}:`) })

test('two people race at Five-Letter Word Guess, each on their own board', async ({
  browser,
}) => {
  const [hana, ben] = await startPuzzle(
    browser,
    'five-letter-word-guess',
    'race',
  )
  const standings = hana.getByRole('region', { name: 'Standings' })
  await expect(standings).toContainText('Hana (you)')
  await expect(standings).toContainText('Ben')

  // A word off the list is refused on Hana's own screen.
  await hana.keyboard.type('zzzzz')
  await hana.keyboard.press('Enter')
  await expect(hana.getByText(/ZZZZZ is not in the word list/)).toBeVisible()
  for (let i = 0; i < 5; i++) await hana.keyboard.press('Backspace')

  await hana.keyboard.type('crane')
  await hana.keyboard.press('Enter')
  await expect(wordTile(hana, 1, 1)).toHaveAccessibleName(
    /^Row 1, letter 1: C, (right place|elsewhere|not in the word)$/,
  )
  // Ben's board is his own: his first row is still empty.
  await expect(wordTile(ben, 1, 1)).toHaveAccessibleName(
    'Row 1, letter 1: empty',
  )
  await expect(
    ben.getByRole('region', { name: 'Standings' }).getByRole('listitem'),
  ).toHaveCount(2)
})

test('two people solve Five-Letter Word Guess together on one board', async ({
  browser,
}) => {
  const [hana, ben] = await startPuzzle(
    browser,
    'five-letter-word-guess',
    'coop',
  )
  await expect(hana.getByText(/^Together: /)).toBeVisible()

  await ben.keyboard.type('crane')
  await ben.keyboard.press('Enter')
  // Ben's guess lands on the board they share.
  for (const page of [hana, ben]) {
    await expect(wordTile(page, 1, 1)).toHaveAccessibleName(
      /^Row 1, letter 1: C, (right place|elsewhere|not in the word)$/,
    )
  }
  // Either of them may guess next.
  await hana.keyboard.type('sloth')
  await hana.keyboard.press('Enter')
  await expect(wordTile(ben, 2, 1)).toHaveAccessibleName(
    /^Row 2, letter 1: S, /,
  )
})

test('two people slide Merge Tiles together on one board', async ({
  browser,
}) => {
  const [hana, ben] = await startPuzzle(browser, 'merge-tiles', 'coop')
  for (const page of [hana, ben]) {
    await expect(page.getByText(/^Together: /)).toBeVisible()
    await expect(page.getByText(/· Moves 0$/)).toBeVisible()
  }

  // Not every slide moves a fresh board, so try each way until one does.
  const keys = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']
  let tries = 0
  await expect(async () => {
    await ben.keyboard.press(keys[tries++ % keys.length])
    await expect(ben.getByText(/· Moves [1-9]\d*$/)).toBeVisible({
      timeout: 1_000,
    })
  }).toPass({ timeout: 15_000 })

  // Ben's slide moved the board they share.
  await expect(hana.getByText(/· Moves [1-9]\d*$/)).toBeVisible()
})
