import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The line and capture board games online, end to end: two real browsers over
 * WebRTC, introduced by the local signalling server (started by
 * playwright.config.ts on port 8787), as in online.spec.ts. Each test hosts a
 * room, has the guest join by the room's link, seats both, and has each of
 * them make a legal move. A few representative games are enough: the room and
 * the connection are shared, and each game's rules are unit-tested.
 */

const SIGNAL = 'ws://localhost:8787'

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  // The production build points at the production server; this browser talks
  // to the local one, with no STUN server.
  await context.addInitScript((url) => {
    localStorage.setItem('tavern.signal-url', url)
    localStorage.setItem('tavern.ice', '[]')
  }, SIGNAL)
  return context.newPage()
}

/**
 * Hana hosts, Ben joins by the room's link, the host picks `game`, both sit,
 * and the host starts. Returns [host, guest].
 */
async function startGame(
  browser: Browser,
  game: string,
  title: string,
  beforeStart?: (host: Page, guest: Page) => Promise<void>,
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
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    ben.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(game)
  await expect(ben.getByText(title)).toBeVisible()

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(ben.getByRole('button', { name: 'Sit here' })).toHaveCount(1)
  await ben.getByRole('button', { name: 'Sit here' }).click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')

  await beforeStart?.(hana, ben)
  await hana.getByRole('button', { name: 'Start game' }).click()
  return [hana, ben]
}

/**
 * Whoever the coin picked sees `pick`; the host's screen names the winner.
 * Returns [toss winner, the other player].
 */
async function tossWinner(
  hana: Page,
  ben: Page,
  pick: string,
): Promise<[Page, Page]> {
  const hostWon = hana.getByRole('heading', { name: pick })
  const guestWon = hana.getByRole('heading', { name: 'Ben won the toss' })
  await expect(hostWon.or(guestWon)).toBeVisible()
  return (await hostWon.isVisible()) ? [hana, ben] : [ben, hana]
}

test('two people play Four in a Row online', async ({ browser }) => {
  const [hana, ben] = await startGame(browser, 'four-in-a-row', 'Four in a Row')
  const [first, second] = await tossWinner(
    hana,
    ben,
    'You won the toss. Pick your side',
  )
  await first.getByRole('button', { name: 'Solid', exact: true }).click()

  const column = (page: Page, n: number) =>
    page.getByRole('button', { name: new RegExp(`^Column ${n},`) })

  await expect(first.getByText('Your turn (Solid)')).toBeVisible()
  // Not your turn: the board is locked on the other side.
  await expect(column(second, 4)).toHaveAttribute('aria-disabled', 'true')

  await column(first, 4).click()
  await expect(second.getByText('Your turn (Ring)')).toBeVisible()
  await expect(column(first, 4)).toHaveAttribute('aria-disabled', 'true')

  await column(second, 4).click()
  await expect(first.getByText('Your turn (Solid)')).toBeVisible()
  await expect(column(first, 4)).toHaveAccessibleName(
    /^Column 4, 4 spaces free; 1 Solid, 1 Ring, top disc Ring/,
  )
})

test('two people play Reversi online', async ({ browser }) => {
  const [hana, ben] = await startGame(browser, 'reversi', 'Reversi')
  const [dark, light] = await tossWinner(
    hana,
    ben,
    'You won the toss. Choose a side',
  )
  await dark.getByRole('button', { name: 'Dark', exact: true }).click()

  const legal = (page: Page) =>
    page.getByRole('button', { name: /, legal move/ })

  await expect(dark.getByText(/^Your turn \(Dark\)/)).toBeVisible()
  // Only the player to move is offered squares.
  await expect(legal(dark)).toHaveCount(4)
  await expect(legal(light)).toHaveCount(0)

  await legal(dark).first().click()
  await expect(light.getByText(/^Your turn \(Light\)/)).toBeVisible()
  await expect(legal(dark)).toHaveCount(0)

  await legal(light).first().click()
  await expect(dark.getByText(/^Your turn \(Dark\)/)).toBeVisible()
  await expect(dark.getByRole('button', { name: /Dark disc/ })).toHaveCount(3)
  await expect(dark.getByRole('button', { name: /Light disc/ })).toHaveCount(3)
})

test('two people play Dots and Boxes online on the board the host chose', async ({
  browser,
}) => {
  const [hana, ben] = await startGame(
    browser,
    'dots-and-boxes',
    'Dots and Boxes',
    async (host, guest) => {
      await host.getByLabel('Board size').selectOption({ label: '3×3 boxes' })
      await expect(guest.getByText('Board size: 3×3 boxes')).toBeVisible()
    },
  )
  const [x, o] = await tossWinner(hana, ben, 'You won the toss. Pick your mark')
  await x.getByRole('button', { name: 'X', exact: true }).click()

  const open = (page: Page) =>
    page.getByRole('button', { name: /^Line .*, open$/ })
  // A 3×3-box board has 24 lines.
  await expect(open(x)).toHaveCount(24)

  await expect(x.getByText(/^Your turn/)).toBeVisible()
  await expect(open(o).first()).toHaveAttribute('aria-disabled', 'true')

  await open(x).first().click()
  await expect(o.getByText(/^Your turn/)).toBeVisible()
  await expect(open(o)).toHaveCount(23)

  await open(o).first().click()
  await expect(x.getByText(/^Your turn/)).toBeVisible()
  await expect(open(x)).toHaveCount(22)
})
