import { expect, test } from '@playwright/test'

// The website as it deploys: the landing page at /, the game at /play/. Served
// from dist-site/ by the second web server in playwright.config.ts.
test.use({ baseURL: 'http://localhost:4174' })

test('the landing page links into the game under /play/', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tabletop Tavern' }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Chess', exact: true }).click()
  await expect(page).toHaveURL(/\/play\/#\/game\/chess$/)
  await expect(page.getByRole('heading', { name: 'Chess' })).toBeVisible()
})

test('Play in your browser opens the game', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Play in your browser' }).click()
  await expect(page).toHaveURL(/\/play\/$/)
  // The splash, then the menu: the game's own assets loaded from /play/.
  await expect(page.getByRole('button', { name: 'Chess' })).toBeVisible({
    timeout: 10_000,
  })
})

test('a link from when the game was at / still opens it', async ({ page }) => {
  await page.goto('/#/game/sudoku')
  await expect(page).toHaveURL(/\/play\/#\/game\/sudoku$/)
})

test('downloads fall back to GitHub when the API is unreachable', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => route.abort())
  await page.goto('/')
  await expect(
    page
      .getByRole('region', { name: 'Windows' })
      .getByRole('link', { name: /Latest release/ }),
  ).toHaveAttribute('href', /\/releases\/latest$/)
})
