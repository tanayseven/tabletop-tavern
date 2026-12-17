import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Online play end to end: real browsers, a real signalling server (started by
 * playwright.config.ts on port 8787) and a real WebRTC connection between two
 * pages, over the loopback interface.
 */

const SIGNAL = 'ws://localhost:8787'

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  // The production build points at the production server; this browser only
  // talks to the local one.
  await context.addInitScript((url) => {
    localStorage.setItem('tavern.signal-url', url)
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

async function joinRoom(page: Page, code: string, name: string) {
  await page.goto(`/#/online/${code}`)
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join' }).click()
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    page.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })
}

const cell = (page: Page, index: number) =>
  page.getByRole('button', {
    name: new RegExp(
      `^Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}:`,
    ),
  })

test('two people play Tic Tac Toe across two browsers', async ({ browser }) => {
  const hana = await player(browser)
  const ben = await player(browser)

  const code = await hostRoom(hana, 'Hana')
  await expect(hana.getByRole('textbox', { name: 'Room link' })).toHaveValue(
    new RegExp(`#/online/${code}$`),
  )

  await joinRoom(ben, code.toLowerCase(), 'Ben')
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toBeVisible()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Hana' }),
  ).toBeVisible()

  await hana.getByRole('combobox', { name: 'Game' }).selectOption('tic-tac-toe')
  await expect(ben.getByText('Tic Tac Toe')).toBeVisible()

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(ben.getByRole('button', { name: 'Sit here' })).toHaveCount(1)
  await ben.getByRole('button', { name: 'Sit here' }).click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')

  await expect(ben.getByRole('button', { name: 'Start game' })).toHaveCount(0)
  await hana.getByRole('button', { name: 'Start game' }).click()

  // Whoever the coin picked chooses X, which moves first. The host's screen
  // says which of them it was.
  const hostWon = hana.getByRole('heading', {
    name: 'You won the toss. Pick your mark',
  })
  const guestWon = hana.getByRole('heading', { name: 'Ben won the toss' })
  await expect(hostWon.or(guestWon)).toBeVisible()
  const [x, o] = (await hostWon.isVisible()) ? [hana, ben] : [ben, hana]
  await x.getByRole('button', { name: 'X', exact: true }).click()

  await expect(x.getByText('Your turn (X)')).toBeVisible()
  // Not your turn: the board is locked on the other side.
  await expect(cell(o, 0)).toBeDisabled()

  for (const [page, index] of [
    [x, 0],
    [o, 3],
    [x, 1],
    [o, 4],
    [x, 2],
  ] as const) {
    await expect(cell(page, index)).toBeEnabled()
    await cell(page, index).click()
  }

  await expect(x.getByText('You win!')).toBeVisible()
  await expect(o.getByText(/wins!$/)).toBeVisible()
  await expect(cell(o, 0)).toHaveAccessibleName('Row 1, column 1: X')

  // The host can take everyone back to the lobby.
  await hana.getByRole('button', { name: 'Back to lobby' }).click()
  await expect(
    ben.getByText('Waiting for the host to start the game.'),
  ).toBeVisible()

  // Closing the room tells the guest.
  await hana.getByRole('button', { name: 'Close room' }).click()
  await expect(ben.getByText('The host closed this room.')).toBeVisible()
})

test('a host can play a computer player with nobody else in the room', async ({
  browser,
}) => {
  const hana = await player(browser)
  await hostRoom(hana, 'Hana')
  await hana.getByRole('combobox', { name: 'Game' }).selectOption('tic-tac-toe')
  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await hana.getByLabel('Add a computer player to seat 2').selectOption('hard')
  await expect(hana.getByText('Computer (hard)')).toBeVisible()
  await hana.getByRole('button', { name: 'Start game' }).click()

  const pick = hana.getByRole('button', { name: 'X', exact: true })
  const waiting = hana.getByText('Computer won the toss')
  await expect(pick.or(waiting)).toBeVisible()
  const weStart = await pick.isVisible()
  if (weStart) {
    await pick.click()
    await cell(hana, 4).click()
  }

  // Either way the computer has now moved and handed the turn back.
  await expect(hana.getByText(/^Your turn/)).toBeVisible()
  const marks = hana.getByRole('button', {
    name: /^Row \d, column \d: [XO]$/,
  })
  await expect(marks).toHaveCount(weStart ? 2 : 1)
})

test('a code for a room that does not exist says so', async ({ browser }) => {
  const ben = await player(browser)
  await ben.goto('/#/online/ZZZZZZ')
  await ben.getByLabel('Your name').fill('Ben')
  await ben.getByRole('button', { name: 'Join' }).click()
  await expect(ben.getByRole('alert')).toHaveText(
    /There’s no room with that code/,
  )
})

test('the menu links to online play', async ({ page }) => {
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Play online' }).click()
  await expect(page.getByRole('heading', { name: 'Host a room' })).toBeVisible()
})
