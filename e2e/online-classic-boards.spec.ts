import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The classic board games online: chess, shogi, xiangqi, checkers and go.
 * For each, two real browsers meet through the local signalling server
 * (started by playwright.config.ts on port 8787), the guest joins by the
 * room's link, both sit down, and each makes one legal move. The rules
 * themselves are unit-tested beside each game; this checks the wiring: the
 * side choice, whose turn it is, and that a move on one screen reaches the
 * other.
 */

const SIGNAL = 'ws://localhost:8787'

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  // The production build points at the production server; this browser talks
  // to the local one. No STUN server either: the two pages share a machine.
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
 * Hosts a room, brings a guest in by its link, picks `gameId`, seats both
 * and starts. Then whoever the coin picked chooses `side` (a button name).
 * Returns the two pages as [the player who moves first, the other].
 */
async function startGame(
  browser: Browser,
  gameId: string,
  title: string,
  side: string,
  setOptions?: (host: Page) => Promise<void>,
): Promise<[Page, Page]> {
  const hana = await player(browser)
  const ben = await player(browser)

  const code = await hostRoom(hana, 'Hana')
  await joinByLink(ben, code, 'Ben')
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toBeVisible()

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await expect(ben.getByText(title, { exact: true })).toBeVisible()
  if (setOptions) await setOptions(hana)

  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(ben.getByRole('button', { name: 'Sit here' })).toHaveCount(1)
  await ben.getByRole('button', { name: 'Sit here' }).click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Seat 2' }),
  ).toContainText('Ben (you)')
  await hana.getByRole('button', { name: 'Start game' }).click()

  // The host's screen says which of them won the toss.
  const hostWon = hana.getByRole('heading', { name: /^You won the toss/ })
  const guestWon = hana.getByRole('heading', { name: 'Ben won the toss' })
  await expect(hostWon.or(guestWon)).toBeVisible()
  const [winner, loser] = (await hostWon.isVisible())
    ? [hana, ben]
    : [ben, hana]
  await winner.getByRole('button', { name: side, exact: true }).click()
  return [winner, loser]
}

/** A square or point button, by the start of its accessible name. */
const spot = (page: Page, board: string, name: string) =>
  page
    .getByRole('group', { name: board })
    .getByRole('button', { name: new RegExp(`^${name},`) })

test('two people play chess online', async ({ browser }) => {
  // The toss winner takes Light, so they move first.
  const [light, dark] = await startGame(browser, 'chess', 'Chess', 'Light')
  const board = 'Chess board'

  await expect(light.getByText('Your move (Light)')).toBeVisible()
  await expect(dark.getByText(/to move \(Light\)$/)).toBeVisible()

  // Not your turn: clicking your own piece picks nothing up.
  await spot(dark, board, 'e7').click()
  await expect(spot(dark, board, 'e5')).toHaveAccessibleName('e5, empty')

  await spot(light, board, 'e2').click()
  await spot(light, board, 'e4').click()
  await expect(spot(dark, board, 'e4')).toHaveAccessibleName('e4, light pawn')
  await expect(dark.getByText('Your move (Dark)')).toBeVisible()

  await spot(dark, board, 'e7').click()
  await spot(dark, board, 'e5').click()
  await expect(spot(light, board, 'e5')).toHaveAccessibleName('e5, dark pawn')
  await expect(light.getByText('Your move (Light)')).toBeVisible()
})

test('two people play checkers online', async ({ browser }) => {
  // The toss winner takes Dark, so they move first.
  const [dark, light] = await startGame(browser, 'checkers', 'Checkers', 'Dark')
  const board = 'Checkers board'

  await expect(dark.getByText('Your move (Dark)')).toBeVisible()
  await expect(light.getByText(/to move \(Dark\)$/)).toBeVisible()

  // Not your turn: clicking your own piece picks nothing up.
  await spot(light, board, 'c3').click()
  await expect(spot(light, board, 'd4')).toHaveAccessibleName('d4, empty')

  await spot(dark, board, 'f6').click()
  await spot(dark, board, 'e5').click()
  await expect(spot(light, board, 'e5')).toHaveAccessibleName('e5, dark man')
  await expect(light.getByText('Your move (Light)')).toBeVisible()

  await spot(light, board, 'c3').click()
  await spot(light, board, 'd4').click()
  await expect(spot(dark, board, 'd4')).toHaveAccessibleName('d4, light man')
  await expect(dark.getByText(/^Your move \(Dark\)/)).toBeVisible()
})

test('two people play xiangqi online', async ({ browser }) => {
  // The toss winner takes Red, so they move first.
  const [red, black] = await startGame(browser, 'xiangqi', 'Xiangqi', 'Red')
  const board = 'Xiangqi board'

  await expect(red.getByText('Your move (Red)')).toBeVisible()
  await expect(black.getByText(/to move \(Red\)$/)).toBeVisible()

  await spot(red, board, 'h3').click()
  await spot(red, board, 'e3').click()
  await expect(spot(black, board, 'e3')).toHaveAccessibleName(/^e3, Red cannon/)
  await expect(black.getByText('Your move (Black)')).toBeVisible()

  await spot(black, board, 'h10').click()
  await spot(black, board, 'g8').click()
  await expect(spot(red, board, 'g8')).toHaveAccessibleName(/^g8, Black horse/)
  await expect(red.getByText('Your move (Red)')).toBeVisible()
})

test('two people play shogi online', async ({ browser }) => {
  // The toss winner takes Sente, so they move first.
  const [sente, gote] = await startGame(browser, 'shogi', 'Shogi', 'Sente')
  const board = 'Shogi board'

  await expect(sente.getByText('Your move (Sente)')).toBeVisible()
  await expect(gote.getByText(/to move \(Sente\)$/)).toBeVisible()

  await spot(sente, board, '7g').click()
  await spot(sente, board, '7f').click()
  await expect(spot(gote, board, '7f')).toHaveAccessibleName('7f, Sente pawn')
  await expect(gote.getByText('Your move (Gote)')).toBeVisible()
  // The last move is spelled out for both players.
  await expect(gote.getByText('Last move: Sente pawn 7g–7f.')).toBeVisible()

  await spot(gote, board, '3c').click()
  await spot(gote, board, '3d').click()
  await expect(spot(sente, board, '3d')).toHaveAccessibleName('3d, Gote pawn')
  await expect(sente.getByText('Your move (Sente)')).toBeVisible()
})

test('two people play go online on the board size the host chose', async ({
  browser,
}) => {
  // The toss winner takes Black, so they move first.
  const [black, white] = await startGame(
    browser,
    'go',
    'Go',
    'Black',
    async (host) => {
      await host.getByLabel('Board size').selectOption('13')
    },
  )
  const board = 'Go board'

  await expect(
    black.getByRole('group', { name: /^Go board, 13 by 13/ }),
  ).toBeVisible()
  await expect(black.getByText(/Your move \(Black\)\.$/)).toBeVisible()
  await expect(white.getByText(/to move\.$/)).toBeVisible()

  // Not your turn: the points are disabled for White.
  await expect(spot(white, board, 'D4')).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await expect(spot(black, board, 'D4')).toHaveAttribute(
    'aria-disabled',
    'false',
  )

  await spot(black, board, 'G7').click()
  await expect(spot(white, board, 'G7')).toHaveAccessibleName(
    /^G7, Black stone/,
  )
  await expect(white.getByText(/Your move \(White\)\.$/)).toBeVisible()

  await spot(white, board, 'K10').click()
  await expect(spot(black, board, 'K10')).toHaveAccessibleName(
    /^K10, White stone/,
  )
  await expect(black.getByText(/Your move \(Black\)\.$/)).toBeVisible()
})
