import { expect, test, type Page } from '@playwright/test'

/** Whether the page or the game host's stage would scroll either way. */
function scrolls(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return (
      document.documentElement.scrollWidth > window.innerWidth ||
      document.documentElement.scrollHeight > window.innerHeight ||
      stage.scrollHeight > stage.clientHeight ||
      stage.scrollWidth > stage.clientWidth
    )
  })
}

/**
 * A smoke test of Spider Solitaire through the real build: choose the suits,
 * deal a row, and see the status line follow. The rules themselves are
 * covered by the unit tests; this only proves the chunk loads and the clicks
 * are wired.
 */

test('deals a row of Spider Solitaire', async ({ page }) => {
  await page.goto('/#/game/spider-solitaire')

  // The only setup step: the suits. There is no mode, toss or mark.
  await page.getByRole('button', { name: 'One suit' }).click()

  const table = page.getByRole('group', { name: 'Spider Solitaire table' })
  await expect(table).toBeVisible()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()
  await expect(page.getByLabel('Runs: 0 of 8')).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(
    'Select a face-up card, or click the stock to deal a row.',
  )

  // Dealing always works on a fresh deal: no column starts empty.
  await table.getByRole('button', { name: 'Stock, 5 deals left' }).click()
  await expect(page.getByLabel('Moves: 1')).toBeVisible()
  await expect(status).toHaveText('Dealt a row of ten. 4 deals left.')

  // Selecting the card just dealt onto column 1 changes the status line.
  await table
    .getByRole('group', { name: 'Column 1', exact: true })
    .getByRole('button', { name: /column 1$/ })
    .last()
    .click()
  await expect(status).toHaveText(/^Selected the /)

  // Undo takes the deal back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()
  await expect(status).toHaveText('Took back the last move.')
})

test('the Spider Solitaire table fits the default window', async ({ page }) => {
  // 600x900 is the desktop default: the table fits without scrolling.
  await page.setViewportSize({ width: 600, height: 900 })
  await page.goto('/#/game/spider-solitaire')
  await page.getByRole('button', { name: 'One suit' }).click()
  await expect(
    page.getByRole('group', { name: 'Spider Solitaire table' }),
  ).toBeVisible()

  // The game host scrolls inside its stage, not the document, so check both.
  expect(await scrolls(page)).toBe(false)
})

test('the Spider Solitaire table fits the smallest supported window', async ({
  page,
}) => {
  // 400x600 is the Tauri window minimum. Ten columns must fit across it
  // without a scroll either way, with cards showing only their corner index.
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/spider-solitaire')
  await page.getByRole('button', { name: 'Four suits' }).click()
  await expect(
    page.getByRole('group', { name: 'Spider Solitaire table' }),
  ).toBeVisible()

  expect(await scrolls(page)).toBe(false)
  await expect(page.locator('.pip').first()).toBeHidden()
})
