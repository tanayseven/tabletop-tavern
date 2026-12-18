import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Number puzzles online, end to end: two browsers in one room through the
 * local signalling server (started by playwright.config.ts on port 8787),
 * racing on the same puzzle or solving one board together. The helpers follow
 * online.spec.ts.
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

/** Hana hosts, Ben joins, both sit at the chosen puzzle, and Hana starts. */
async function startPuzzle(
  browser: Browser,
  gameId: string,
  title: string,
  mode: 'race' | 'coop',
): Promise<[Page, Page]> {
  const hana = await player(browser)
  const ben = await player(browser)
  const code = await hostRoom(hana, 'Hana')
  await joinByLink(ben, code, 'Ben')

  await hana.getByRole('combobox', { name: 'Game' }).selectOption(gameId)
  await expect(ben.getByText(title)).toBeVisible()
  await hana.getByRole('combobox', { name: 'Mode' }).selectOption(mode)
  await expect(
    ben.getByText(mode === 'race' ? /^Mode: Race/ : /^Mode: Co-op/),
  ).toBeVisible()

  // A puzzle seats up to ten, so seat 2 onwards stay open after Hana sits.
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

const sudokuCell = (page: Page, row: number, column: number) =>
  page
    .getByRole('group', { name: 'Sudoku board' })
    .getByRole('button', { name: new RegExp(`^row ${row}, column ${column},`) })

/** The first empty cell on this page's Sudoku board, as [row, column]. */
async function firstEmpty(page: Page): Promise<[number, number]> {
  const label = await page
    .getByRole('group', { name: 'Sudoku board' })
    .getByRole('button', { name: /, empty$/ })
    .first()
    .getAttribute('aria-label')
  const [, row, column] = /^row (\d), column (\d)/.exec(label!)!
  return [Number(row), Number(column)]
}

async function enterDigit(
  page: Page,
  [row, column]: [number, number],
  digit: number,
) {
  await sudokuCell(page, row, column).click()
  await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: String(digit), exact: true })
    .click()
  await expect(sudokuCell(page, row, column)).toHaveAttribute(
    'aria-label',
    new RegExp(`, ${digit}(, conflicts)?$`),
  )
}

test('two people race on the same Sudoku', async ({ browser }) => {
  const [hana, ben] = await startPuzzle(browser, 'sudoku', 'Sudoku', 'race')

  // Same puzzle each: the givens match.
  const givens = (page: Page) =>
    page
      .getByRole('group', { name: 'Sudoku board' })
      .getByRole('button', { name: /, given \d$/ })
      .evaluateAll((cells) => cells.map((c) => c.getAttribute('aria-label')))
  await expect(hana.getByRole('group', { name: 'Sudoku board' })).toBeVisible()
  expect(await givens(hana)).toEqual(await givens(ben))

  const hanaRow = (page: Page) =>
    standings(page).getByRole('listitem').filter({ hasText: 'Hana' })
  await expect(hanaRow(ben)).toContainText(/\b0%/)

  // Try digits in one cell until one is right; Ben's standings see Hana's
  // progress rise, while his own board stays as it was. Hana hosts, so her
  // standings arrive with her board.
  const where = await firstEmpty(hana)
  for (let digit = 1; digit <= 9; digit++) {
    await enterDigit(hana, where, digit)
    if (!/\b0%/.test((await hanaRow(hana).textContent()) ?? '')) break
  }
  await expect(hanaRow(hana)).not.toContainText(/\b0%/)
  await expect(hanaRow(ben)).not.toContainText(/\b0%/)
  await expect(sudokuCell(ben, ...where)).toHaveAttribute(
    'aria-label',
    /, empty$/,
  )
  await expect(hanaRow(hana)).toContainText('Hana (you)')
})

test('two people solve one Sudoku together', async ({ browser }) => {
  const [hana, ben] = await startPuzzle(browser, 'sudoku', 'Sudoku', 'coop')

  await expect(standings(ben)).toContainText('Together: 0%')
  const where = await firstEmpty(hana)
  await enterDigit(hana, where, 5)
  // One board: Ben sees Hana's entry, and can erase it.
  await expect(sudokuCell(ben, ...where)).toHaveAttribute(
    'aria-label',
    /, 5(, conflicts)?$/,
  )
  await sudokuCell(ben, ...where).click()
  await ben.getByRole('button', { name: 'Erase' }).click()
  await expect(sudokuCell(hana, ...where)).toHaveAttribute(
    'aria-label',
    /, empty$/,
  )
})

const mineCell = (page: Page, row: number, column: number) =>
  page
    .getByRole('group', { name: 'Minesweeper board' })
    .getByRole('button', { name: new RegExp(`^Row ${row}, column ${column}:`) })

test('two people sweep one minefield together', async ({ browser }) => {
  const [hana, ben] = await startPuzzle(
    browser,
    'minesweeper',
    'Minesweeper',
    'coop',
  )

  await expect(mineCell(ben, 5, 5)).toHaveAccessibleName(/: hidden$/)
  // The first reveal is always safe, and it opens on both screens.
  await mineCell(hana, 5, 5).click()
  await expect(mineCell(ben, 5, 5)).not.toHaveAccessibleName(/: hidden$/)
  await expect(standings(ben)).not.toContainText('Together: 0%')
})
