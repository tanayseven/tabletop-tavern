import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The dice games online, end to end: two real browsers in one room through the
 * local signalling server (started by playwright.config.ts on port 8787). The
 * host's device rolls every die; each test checks that both players see the
 * roll, that only the player on turn can act, and that each takes a turn.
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

/**
 * Hana hosts, Ben joins by the room's link, the host picks `gameId`, and Hana
 * then Ben sit down, so Hana is the first player.
 */
async function seatTwo(browser: Browser, gameId: string) {
  const hana = await player(browser)
  const ben = await player(browser)

  await hana.goto('/#/online')
  await hana.getByLabel('Your name').fill('Hana')
  await hana.getByRole('button', { name: 'Host', exact: true }).click()
  const heading = hana.getByRole('heading', {
    level: 1,
    name: /^Room [A-Z]{6}$/,
  })
  await expect(heading).toBeVisible()
  const code = (await heading.textContent())!.replace('Room ', '')

  await ben.goto(`/#/online/${code}`)
  await ben.getByLabel('Your name').fill('Ben')
  await ben.getByRole('button', { name: 'Join' }).click()
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    ben.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 1' }),
  ).toContainText('Hana')
  await ben.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben')
  await hana.getByRole('button', { name: 'Start game' }).click()
  return { hana, ben }
}

test('two people race in Snakes and Ladders, each rolling in turn', async ({
  browser,
}) => {
  const { hana, ben } = await seatTwo(browser, 'snakes-and-ladders')

  await expect(hana.getByText('Your turn (Player 1): roll.')).toBeVisible()
  await expect(ben.getByText('Hana to roll.')).toBeVisible()
  await expect(ben.getByRole('button', { name: 'Roll the die' })).toBeDisabled()

  await hana.getByRole('button', { name: 'Roll the die' }).click()
  // The host's roll reaches both screens.
  await expect(hana.getByText(/^Player 1 rolled \d/)).toBeVisible()
  await expect(ben.getByText(/^Player 1 rolled \d/)).toBeVisible()

  await expect(ben.getByText('Your turn (Player 2): roll.')).toBeVisible()
  await expect(
    hana.getByRole('button', { name: 'Roll the die' }),
  ).toBeDisabled()
  await ben.getByRole('button', { name: 'Roll the die' }).click()
  await expect(hana.getByText(/^Player 2 rolled \d/)).toBeVisible()
  await expect(hana.getByText('Your turn (Player 1): roll.')).toBeVisible()
})

test('two people play a turn each of Yacht', async ({ browser }) => {
  const { hana, ben } = await seatTwo(browser, 'yacht')

  await expect(hana.getByText('Your turn — roll the dice.')).toBeVisible()
  await expect(ben.getByRole('button', { name: /^Roll/ })).toBeDisabled()

  await hana.getByRole('button', { name: /^Roll/ }).click()
  await hana.getByRole('button', { name: /^Score Choice for/ }).click()

  await expect(ben.getByText('Your turn — roll the dice.')).toBeVisible()
  await ben.getByRole('button', { name: /^Roll/ }).click()
  await ben.getByRole('button', { name: /^Score Choice for/ }).click()
  await expect(hana.getByText('Your turn — roll the dice.')).toBeVisible()
})

test('Liar’s Dice keeps each cup hidden until a challenge', async ({
  browser,
}) => {
  const { hana, ben } = await seatTwo(browser, 'liars-dice')

  // Each sees their own five dice and only the backs of the other's.
  for (const [page, other] of [
    [hana, 'Ben'],
    [ben, 'Hana'],
  ] as const) {
    const mine = page.getByRole('group', { name: 'Your dice', exact: true })
    await expect(mine.getByRole('img', { name: 'hidden die' })).toHaveCount(0)
    await expect(mine.getByRole('img', { name: /^[1-6]/ })).toHaveCount(5)
    const theirs = page.getByRole('group', {
      name: `${other}'s dice`,
      exact: true,
    })
    await expect(theirs.getByRole('img', { name: 'hidden die' })).toHaveCount(5)
  }

  // Whoever the opening roll picked opens the bidding; the other calls it.
  const opens = (page: Page) => page.getByText(/Your turn — open the bidding\./)
  await expect
    .poll(
      async () =>
        (await opens(hana).isVisible()) || (await opens(ben).isVisible()),
      { timeout: 10_000 },
    )
    .toBe(true)
  const [first, second] = (await opens(hana).isVisible())
    ? [hana, ben]
    : [ben, hana]
  await expect(second.getByRole('button', { name: /^Bid / })).toBeDisabled()
  await first.getByRole('button', { name: /^Bid / }).click()

  await expect(
    second.getByText(/Your turn — raise it, or call Liar\./),
  ).toBeVisible()
  await second.getByRole('button', { name: 'Liar!' }).click()

  // The challenge shows every cup to both players.
  for (const page of [hana, ben]) {
    await expect(page.getByText('Cups at the last challenge')).toBeVisible()
  }
})
