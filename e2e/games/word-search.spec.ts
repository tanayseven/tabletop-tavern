import { expect, test, type Page } from '@playwright/test'

type Level = 'Easy' | 'Medium' | 'Hard'

/** Walks the two pre-game screens -- difficulty, then theme -- onto the grid. */
async function start(page: Page, level: Level, theme = 'Surprise me') {
  await page.goto('/#/game/word-search')
  await page.getByRole('button', { name: level, exact: true }).click()
  await page.getByRole('button', { name: theme, exact: true }).click()
  // Proves the lazy chunk resolved, not just that the route changed.
  const grid = page.getByRole('group', { name: 'Word Search grid' })
  await expect(grid).toBeVisible()
  return grid
}

test('picks a difficulty and theme and starts a selection in Word Search', async ({
  page,
}) => {
  const grid = await start(page, 'Easy', 'Fruit')
  const cells = grid.getByRole('button')
  await expect(cells).toHaveCount(64)
  await expect(page.locator('.words').getByRole('listitem')).toHaveCount(6)
  await expect(page.getByText('Fruit — 0 of 6 found')).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(
    "Find 6 words. Tap a word's first letter, then its last.",
  )

  // A tap starts a selection and names the letter; a second tap on the same
  // letter cancels it.
  await cells.first().click()
  await expect(status).toHaveText(/^Started at row 1, column 1 \([A-Z]\)\./)
  await expect(cells.first()).toHaveAttribute('aria-pressed', 'true')
  await cells.first().click()
  await expect(status).toHaveText('Selection cancelled.')

  // A bent selection is rejected.
  await cells.nth(0).click()
  await cells.nth(2 * 8 + 1).click() // row 3, column 2: not a straight line
  await expect(status).toHaveText(/straight lines only/)

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  // Wait for the menu itself, not just the URL: going straight back before
  // it renders can leave the old game mounted.
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/word-search')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('group', { name: 'Word Search grid' }),
  ).toHaveCount(0)
})

test('finds a word by dragging from one end to the other', async ({ page }) => {
  const grid = await start(page, 'Easy')
  const cells = grid.getByRole('button')
  const status = page.locator('.status')

  // Read the grid and the word list, then locate one word to drag across.
  const letters = await cells.allTextContents()
  const words = (await page.locator('.words li').allTextContents()).map((t) =>
    t.replace(/,.*$/, '').trim(),
  )
  const size = 8
  let ends: [number, number] | null = null
  for (const word of words) {
    for (let k = 0; k < letters.length && !ends; k++) {
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
      ]) {
        const r = Math.floor(k / size)
        const c = k % size
        const r2 = r + dr * (word.length - 1)
        const c2 = c + dc * (word.length - 1)
        if (r2 >= size || c2 >= size) continue
        const text = [...word]
          .map((_, i) => letters[(r + dr * i) * size + c + dc * i])
          .join('')
        if (text === word) ends = [k, r2 * size + c2]
      }
    }
    if (ends) break
  }
  expect(ends).not.toBeNull()
  const [from, to] = ends!

  const a = (await cells.nth(from).boundingBox())!
  const b = (await cells.nth(to).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 })
  await page.mouse.up()

  await expect(status).toHaveText(/^Found [A-Z]+! 1 of 6 words\.$/)
  await expect(page.getByText(/— 1 of 6 found$/)).toBeVisible()
})

test('keeps a Hard Word Search grid square at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const grid = await start(page, 'Hard')
  const cells = grid.getByRole('button')
  await expect(cells).toHaveCount(121)

  const box = (await grid.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  const cell = (await cells.first().boundingBox())!
  expect(cell.width).toBeGreaterThanOrEqual(27)
  expect(Math.abs(cell.width - cell.height)).toBeLessThan(1)

  // Ten words in four columns: three rows.
  const tops = await page
    .locator('.words li')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  expect(new Set(tops.map((t) => Math.round(t))).size).toBe(3)

  // The hidden end buttons, whose row is reserved, still fit on screen.
  const end = (await page.locator('.endgame').boundingBox())!
  expect(end.y + end.height).toBeLessThanOrEqual(600)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
