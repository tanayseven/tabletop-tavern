import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test'

/**
 * The shot-based games online, end to end: two browsers in one room through
 * the local signalling server (see e2e/online.spec.ts). Each person takes
 * their turn until the other's comes round, which shows that the host accepted
 * the shots, replayed them on both screens, and passed the turn.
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

/** Hana hosts, Ben joins by the room's link, and both sit down. */
async function seatTwo(
  browser: Browser,
  gameId: string,
  title: string,
): Promise<[Page, Page]> {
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
  await expect(
    ben.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await expect(ben.getByText(title)).toBeVisible()

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Seat 1' }),
  ).toContainText('Hana (you)')
  await ben.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')

  await hana.getByRole('button', { name: 'Start game' }).click()
  return [hana, ben]
}

/**
 * Waits until one of two locators, on different pages, is visible, and says
 * which: `or()` only combines locators on the same page.
 */
async function firstVisible(a: Locator, b: Locator): Promise<'a' | 'b'> {
  let which = null as 'a' | 'b' | null
  await expect(async () => {
    if (await a.isVisible()) which = 'a'
    else if (await b.isVisible()) which = 'b'
    expect(which).not.toBeNull()
  }).toPass({ timeout: 15_000 })
  return which!
}

interface Turns {
  /** Visible only on the screen of the player whose turn it is. */
  yourTurn: (page: Page) => Locator
  /** The button that takes the shot. */
  shoot: (page: Page) => Locator
  /** Called before each shot, to make sure it's a legal one. */
  prepare?: (page: Page) => Promise<void>
}

/** Whoever's turn it is shoots until the turn passes to the other. */
async function playUntilTurnPasses(from: Page, to: Page, turns: Turns) {
  await expect(async () => {
    if (await turns.yourTurn(to).isVisible()) return
    const button = turns.shoot(from)
    if (await turns.yourTurn(from).isVisible()) {
      await turns.prepare?.(from)
      if (await button.isEnabled()) await button.click()
    }
    throw new Error('The turn has not passed yet')
  }).toPass({ timeout: 90_000, intervals: [1_000] })
}

async function bothTakeTurns(hana: Page, ben: Page, turns: Turns) {
  const [first, second] =
    (await firstVisible(turns.yourTurn(hana), turns.yourTurn(ben))) === 'a'
      ? [hana, ben]
      : [ben, hana]
  // Not your turn: the controls are locked.
  await expect(turns.shoot(second)).toBeDisabled()
  await playUntilTurnPasses(first, second, turns)
  await expect(turns.shoot(first)).toBeDisabled()
  await playUntilTurnPasses(second, first, turns)
}

test.describe('shot-based games online', () => {
  test.describe.configure({ timeout: 240_000 })

  test('two people bowl a frame each', async ({ browser }) => {
    const [hana, ben] = await seatTwo(browser, 'bowling', 'Bowling')
    for (const page of [hana, ben]) {
      await page.getByRole('button', { name: 'Step by step' }).click()
    }
    await bothTakeTurns(hana, ben, {
      yourTurn: (page) => page.getByText(/^Your turn: /),
      shoot: (page) => page.getByRole('button', { name: 'Roll', exact: true }),
    })
  })

  test('two people each throw a visit at darts', async ({ browser }) => {
    const [hana, ben] = await seatTwo(browser, 'darts', 'Darts')
    await bothTakeTurns(hana, ben, {
      yourTurn: (page) => page.getByText('Your turn. Aim, then throw.'),
      shoot: (page) => page.getByRole('button', { name: 'Throw', exact: true }),
    })
  })

  test('two people each strike at carrom', async ({ browser }) => {
    const [hana, ben] = await seatTwo(browser, 'carrom', 'Carrom')

    // Whoever the coin picked takes White, which breaks.
    const hostWon = hana.getByText('You won the toss: pick your colour')
    const guestWon = ben.getByText('You won the toss: pick your colour')
    const chooser = (await firstVisible(hostWon, guestWon)) === 'a' ? hana : ben
    await chooser.getByRole('button', { name: 'White (breaks)' }).click()

    let tries = 0
    await bothTakeTurns(hana, ben, {
      yourTurn: (page) => page.getByText('Your turn', { exact: true }),
      shoot: (page) =>
        page.getByRole('button', { name: 'Strike', exact: true }),
      // A coin left on the baseline can block the striker: slide it along.
      prepare: async (page) => {
        if (
          await page
            .getByRole('button', { name: 'Strike', exact: true })
            .isEnabled()
        ) {
          return
        }
        tries += 1
        await page
          .getByLabel('Position')
          .fill(String(160 + ((tries * 97) % 420)))
      },
    })
  })
})
