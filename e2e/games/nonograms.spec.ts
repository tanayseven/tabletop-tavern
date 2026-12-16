import { expect, test, type Page } from '@playwright/test'

type Level = 'Easy' | 'Medium' | 'Hard'

/** Walks the one pre-game screen -- the difficulty -- onto the grid. */
async function start(page: Page, level: Level) {
  await page.goto('/#/game/nonograms')
  await page.getByRole('button', { name: level, exact: true }).click()
  // Proves the lazy chunk resolved, not just that the route changed.
  const grid = page.getByRole('group', { name: 'Nonograms grid' })
  await expect(grid).toBeVisible()
  return grid
}

test('picks a difficulty and shades a row in Nonograms', async ({ page }) => {
  const grid = await start(page, 'Easy')
  const cells = grid.getByRole('button')
  await expect(cells).toHaveCount(25)

  const status = page.locator('.status')
  await expect(status).toHaveText(
    /^\d of 5 rows and \d of 5 columns match their clues\.$/,
  )
  const before = await status.textContent()

  // Shading a whole row either matches a "5" clue or over-fills any other,
  // so the status line must change either way.
  for (let c = 0; c < 5; c++) await cells.nth(c).click()
  await expect(cells.first()).toHaveAttribute('aria-label', /, shaded$/)
  await expect(status).not.toHaveText(before ?? '')

  // The Cross tool puts an "x" on a cell; Backspace clears it.
  await page.getByRole('button', { name: 'Cross' }).click()
  await cells.nth(24).click()
  await expect(cells.nth(24)).toHaveAttribute('aria-label', /, crossed$/)
  await page.keyboard.press('Backspace')
  await expect(cells.nth(24)).toHaveAttribute('aria-label', /, blank$/)

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/nonograms')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Nonograms grid' })).toHaveCount(
    0,
  )
})

test('the Nonograms cells and clues keep their size as marks land', async ({
  page,
}) => {
  const grid = await start(page, 'Medium')
  const cells = grid.getByRole('button')
  const clues = page.locator('.clue')

  const sizes = async () => {
    const all = await cells.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()),
    )
    const widths = all.map((b) => b.width)
    const heights = all.map((b) => b.height)
    const clueBoxes = await clues.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return `${r.width.toFixed(1)}x${r.height.toFixed(1)}`
      }),
    )
    return {
      spread: Math.max(
        Math.max(...widths) - Math.min(...widths),
        Math.max(...heights) - Math.min(...heights),
      ),
      first: all[0],
      clueBoxes,
    }
  }

  const empty = await sizes()
  // The 2px guide lines sit inside the cells' border-boxes, so the tracks
  // are equal to the pixel.
  expect(empty.spread).toBeLessThan(1)
  expect(Math.abs(empty.first.width - empty.first.height)).toBeLessThan(1)

  await cells.nth(0).click()
  await page.getByRole('button', { name: 'Cross' }).click()
  await cells.nth(9).click()
  for (let c = 16; c < 24; c++) await cells.nth(c).click()

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(after.clueBoxes).toEqual(empty.clueBoxes)
})

test('keeps a Hard Nonograms grid square at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const grid = await start(page, 'Hard')
  const cells = grid.getByRole('button')
  await expect(cells).toHaveCount(100)

  const box = (await grid.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  const cell = (await cells.first().boundingBox())!
  // The doc puts Hard's cells at about 22px at the minimum window.
  expect(cell.width).toBeGreaterThanOrEqual(21)
  expect(cell.height).toBeGreaterThanOrEqual(21)

  // No clue is clipped: each one's content fits its box.
  const clipped = await page
    .locator('.clue')
    .evaluateAll((els) =>
      els.filter(
        (el) =>
          el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1,
      ),
    )
  expect(clipped).toHaveLength(0)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
