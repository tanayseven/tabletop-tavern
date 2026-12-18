import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * The card and hidden-information games online, end to end: a host and a
 * guest in two real browsers, connected over WebRTC through the local
 * signalling server (started by playwright.config.ts on port 8787). Each test
 * hosts a room, lets the guest in by the room link, picks a game, seats both
 * (plus computers where the game needs them), starts, and has each of them
 * take a turn. The rules themselves are covered by each game's unit tests;
 * these check that the online screens are wired to the room.
 */

const SIGNAL = 'ws://localhost:8787'

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
  // The production build points at the production server; these browsers
  // talk to the local one, with no STUN server.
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
 * Hana hosts, Ben joins by the room link, Hana picks `gameId`, and both sit
 * down in the first two seats. Any `computers` go in the seats after theirs.
 */
async function seatTwo(
  browser: Browser,
  gameId: string,
  computers: number[] = [],
): Promise<{ hana: Page; ben: Page }> {
  const hana = await player(browser)
  const ben = await player(browser)
  const code = await hostRoom(hana, 'Hana')
  await joinByLink(ben, code, 'Ben')
  await expect(
    hana.getByRole('listitem').filter({ hasText: 'Ben' }),
  ).toBeVisible()

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await hana.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    hana.getByRole('listitem').filter({ hasText: /Seat 1(?!\d)/ }),
  ).toContainText('Hana (you)')
  await ben.getByRole('button', { name: 'Sit here' }).first().click()
  await expect(
    ben.getByRole('listitem').filter({ hasText: /Seat 2(?!\d)/ }),
  ).toContainText('Ben (you)')
  for (const seat of computers) {
    await hana
      .getByLabel(`Add a computer player to seat ${seat}`)
      .selectOption('easy')
  }
  await hana.getByRole('button', { name: 'Start game' }).click()
  return { hana, ben }
}

/** Whichever of the two pages says it's their turn, and then the other. */
async function byTurn(a: Page, b: Page, mine: RegExp): Promise<[Page, Page]> {
  // The two pages are separate browsers, so their locators can't be combined
  // with `or`: poll both instead.
  const found: { first: Page | null } = { first: null }
  await expect
    .poll(async () => {
      if (await a.getByText(mine).isVisible()) found.first = a
      else if (await b.getByText(mine).isVisible()) found.first = b
      return found.first !== null
    })
    .toBe(true)
  return found.first === a ? [a, b] : [b, a]
}

test('two people play Memory Match, each turning a pair', async ({
  browser,
}) => {
  const { hana, ben } = await seatTwo(browser, 'memory-match')
  const [first, second] = await byTurn(hana, ben, /^Your turn: pick a card/)
  const card = (page: Page, row: number, n: number) =>
    page.getByRole('button', { name: new RegExp(`^Row ${row}, card ${n},`) })

  // Not your turn: the other side's cards are locked.
  await expect(card(second, 1, 1)).toBeDisabled()

  await card(first, 1, 1).click()
  await expect(card(second, 1, 1)).toHaveAccessibleName(/face up$/)
  await card(first, 1, 2).click()

  // A match goes again; a mismatch passes the turn. Either way someone moves.
  const [next] = await byTurn(
    hana,
    ben,
    /Your turn: pick a card|Pick another card/,
  )
  const free = next.getByRole('button', {
    name: /face down$/,
    disabled: false,
  })
  await free.first().click()
  await expect(next.getByText(/^Your turn: pick a second card/)).toBeVisible()
})

test('two people play Hangman: one sets the word, the other guesses', async ({
  browser,
}) => {
  const { hana, ben } = await seatTwo(browser, 'hangman')
  const [setter, guesser] = await byTurn(
    hana,
    ben,
    /^Choose a secret word for the others to guess/,
  )
  await expect(guesser.getByText(/is choosing a word/)).toBeVisible()

  await setter.getByLabel('Secret word').fill('kitten')
  await setter.getByRole('button', { name: 'Set Word' }).click()

  // The setter sees their word; the guesser only sees the slots.
  await expect(setter.getByText('Your word: KITTEN')).toBeVisible()
  await expect(guesser.getByText(/KITTEN/)).toHaveCount(0)
  await expect(guesser.getByText(/^Your turn: guess a letter/)).toBeVisible()
  await expect(
    setter.getByRole('button', { name: 'T', exact: true }),
  ).toBeDisabled()

  await guesser.getByRole('button', { name: 'T', exact: true }).click()
  await expect(
    setter.getByRole('button', { name: 'T, in the word' }),
  ).toBeVisible()
})

test('two people play Sea Battle: both place fleets and both fire', async ({
  browser,
}) => {
  const { hana, ben } = await seatTwo(browser, 'sea-battle')

  for (const page of [hana, ben]) {
    await page.getByRole('button', { name: 'Random fleet' }).click()
    await page.getByRole('button', { name: 'Ready' }).click()
  }

  const [first, second] = await byTurn(hana, ben, /Your shot\.$/)
  const sea = (page: Page) => page.getByRole('group', { name: 'Enemy sea' })

  // The first player fires until a miss hands the turn over.
  for (let cell = 0; cell < 100; cell++) {
    if (await second.getByText(/Your shot\.$/).isVisible()) break
    const target = sea(first).getByRole('button', {
      name: new RegExp(`^Enemy sea, [A-J]\\d+, untried$`),
    })
    await target.first().click()
    await expect(first.getByText(/^You fired at/)).toBeVisible()
  }
  await expect(second.getByText(/Your shot\.$/)).toBeVisible()

  await sea(second)
    .getByRole('button', { name: /^Enemy sea, [A-J]\d+, untried$/ })
    .first()
    .click()
  await expect(second.getByText(/^You fired at/)).toBeVisible()
})
