import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Online play end to end: real browsers and a real WebRTC connection between
 * two pages over the loopback interface. Normally the signalling server
 * (started by playwright.config.ts on port 8787) introduces them and a guest
 * just opens the room's link. Without it, people get in by passing an invite
 * link one way and a reply code the other.
 */

const SIGNAL = 'ws://localhost:8787'
/** Nothing listens here, so the page can't reach a server at all. */
const NO_SIGNAL = 'ws://localhost:9'

async function player(
  browser: Browser,
  { server = true }: { server?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext()
  // The production build points at the production server; this browser talks
  // to the local one, or to nothing. No STUN server either: the two pages
  // share a machine, and the suite shouldn't depend on anyone else's server.
  await context.addInitScript(
    (url) => {
      localStorage.setItem('tavern.signal-url', url)
      localStorage.setItem('tavern.ice', '[]')
    },
    server ? SIGNAL : NO_SIGNAL,
  )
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

/** The host makes an invite link; the guest opens it and gets a reply code. */
async function openInvite(host: Page, guest: Page, name: string) {
  const before = await host
    .getByRole('textbox', { name: /^Invite link/ })
    .count()
  await host.getByRole('button', { name: 'New invite link' }).click()
  const field = host.getByRole('textbox', { name: `Invite link ${before + 1}` })
  await expect(field).toHaveValue(/#\/online\/[A-Z]{6}\/[A-Za-z0-9_-]+$/)
  await guest.goto(await field.inputValue())
  await guest.getByLabel('Your name').fill(name)
  await guest.getByRole('button', { name: 'Join' }).click()
  const reply = guest.getByRole('textbox', { name: 'Reply code' })
  await expect(reply).toHaveValue(/^[A-Za-z0-9_-]+$/)
  return reply.inputValue()
}

/** Through the server: the guest opens the room's link. */
async function joinByLink(guest: Page, code: string, name: string) {
  await guest.goto(`/#/online/${code}`)
  await guest.getByLabel('Your name').fill(name)
  await guest.getByRole('button', { name: 'Join' }).click()
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    guest.getByRole('heading', {
      level: 1,
      name: `Room ${code.toUpperCase()}`,
    }),
  ).toBeVisible({ timeout: 15_000 })
}

/** Without the server: an invite link one way, a reply code the other. */
async function joinByInvite(
  host: Page,
  guest: Page,
  code: string,
  name: string,
) {
  const reply = await openInvite(host, guest, name)
  await host.getByRole('textbox', { name: 'Reply code' }).fill(reply)
  await host.getByRole('button', { name: 'Let them in' }).click()
  // Generous: setting up the WebRTC connection on a loaded CI runner can take a
  // few seconds.
  await expect(
    guest.getByRole('heading', { level: 1, name: `Room ${code}` }),
  ).toBeVisible({ timeout: 15_000 })
  // The used invite is gone from both the host's list and the guest's address.
  await expect(guest).toHaveURL(new RegExp(`#/online/${code}$`))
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

  await joinByLink(ben, code.toLowerCase(), 'Ben')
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

test('without the server, people get in with invites and reply codes', async ({
  browser,
}) => {
  const hana = await player(browser, { server: false })
  const ben = await player(browser, { server: false })
  const code = await hostRoom(hana, 'Hana')
  await expect(hana.getByRole('status')).toHaveText(
    /Couldn’t reach the online play server/,
  )
  await expect(hana.getByRole('textbox', { name: 'Room link' })).toHaveCount(0)

  await joinByInvite(hana, ben, code, 'Ben')
  await expect(hana.getByRole('textbox', { name: /^Invite link/ })).toHaveCount(
    0,
  )
  await expect(
    ben.getByRole('listitem').filter({ hasText: 'Hana' }),
  ).toBeVisible()

  await hana.getByRole('button', { name: 'Close room' }).click()
  await expect(ben.getByText('The host closed this room.')).toBeVisible()
})

test('a guest who cannot reach the server is let in with an invite', async ({
  browser,
}) => {
  const hana = await player(browser)
  const ben = await player(browser, { server: false })
  const code = await hostRoom(hana, 'Hana')

  await ben.goto(`/#/online/${code}`)
  await ben.getByLabel('Your name').fill('Ben')
  await ben.getByRole('button', { name: 'Join' }).click()
  await expect(ben.getByRole('alert')).toHaveText(/send you an invite link/)

  await hana.getByText('Someone can’t get in with the link?').click()
  await joinByInvite(hana, ben, code, 'Ben')
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toBeVisible()
})

test('a broken invite link says so', async ({ browser }) => {
  const ben = await player(browser, { server: false })
  await ben.goto('/#/online/ABCDEF/notaninvite')
  await ben.getByLabel('Your name').fill('Ben')
  await ben.getByRole('button', { name: 'Join' }).click()
  await expect(ben.getByRole('alert')).toHaveText(
    /This invite link doesn’t work/,
  )
})

test('a reply code only works for the invite it answers', async ({
  browser,
}) => {
  const hana = await player(browser, { server: false })
  const ben = await player(browser, { server: false })
  await hostRoom(hana, 'Hana')
  const reply = await openInvite(hana, ben, 'Ben')
  await hana.getByRole('button', { name: 'Cancel' }).click()
  // Cancelling took the reply box with it; a new invite brings it back.
  await hana.getByRole('button', { name: 'New invite link' }).click()
  await hana.getByRole('textbox', { name: 'Reply code' }).fill(reply)
  await hana.getByRole('button', { name: 'Let them in' }).click()
  await expect(hana.getByRole('alert')).toHaveText(/already used or cancelled/)

  await hana.getByRole('textbox', { name: 'Reply code' }).fill('not a code')
  await hana.getByRole('button', { name: 'Let them in' }).click()
  await expect(hana.getByRole('alert')).toHaveText(/That isn’t a reply code/)
})

test('a pasted link or code opens the join screen', async ({ browser }) => {
  const hana = await player(browser, { server: false })
  const ben = await player(browser, { server: false })
  await hostRoom(hana, 'Hana')
  await hana.getByRole('button', { name: 'New invite link' }).click()
  const link = await hana
    .getByRole('textbox', { name: 'Invite link 1' })
    .inputValue()

  await ben.goto('/#/online')
  await ben.getByLabel('Room code or link').fill(`Join me: ${link}`)
  await ben.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(ben).toHaveURL(/#\/online\/[A-Z]{6}\/[A-Za-z0-9_-]+$/)
  await expect(ben.getByRole('heading', { name: /^Join room / })).toBeVisible()

  await ben.goto('/#/online')
  await ben.getByLabel('Room code or link').fill('abcdef')
  await ben.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(
    ben.getByRole('heading', { name: 'Join room ABCDEF' }),
  ).toBeVisible()
})

test('the menu links to online play', async ({ page }) => {
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Play online' }).click()
  await expect(page.getByRole('heading', { name: 'Host a room' })).toBeVisible()
})

test('a game that plays online offers it from its own screen', async ({
  browser,
}) => {
  const ann = await player(browser)
  await ann.goto('/#/game/tic-tac-toe')
  await ann.getByRole('button', { name: 'Play online' }).click()
  await expect(
    ann.getByRole('heading', { level: 1, name: 'Tic Tac Toe online' }),
  ).toBeVisible()

  // Back returns to the game rather than the menu.
  await ann.getByRole('button', { name: '← Back' }).click()
  await expect(ann).toHaveURL(/#\/game\/tic-tac-toe$/)

  // Hosting from there starts the room with that game already chosen.
  await ann.getByRole('button', { name: 'Play online' }).click()
  await ann.getByLabel('Your name').fill('Ann')
  await ann.getByRole('button', { name: 'Host', exact: true }).click()
  await expect(
    ann.getByRole('heading', { level: 1, name: /^Room [A-Z]{6}$/ }),
  ).toBeVisible()
  await expect(ann.getByRole('combobox', { name: 'Game' })).toHaveValue(
    'tic-tac-toe',
  )
  await ann.context().close()
})
