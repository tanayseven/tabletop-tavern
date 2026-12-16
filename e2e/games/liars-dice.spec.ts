import { expect, test, type Page } from '@playwright/test'

/** The setup sequence from docs/liars-dice.html: players, difficulty, roll. */
async function setUp(page: Page, players: number) {
  await page.goto('/#/game/liars-dice')
  await page.getByRole('button', { name: `${players} players` }).click()
  await page.getByRole('button', { name: 'Medium' }).click()
  await page.getByRole('button', { name: 'Roll for first bid' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
}

test("plays a bid of Liar's Dice against the computer", async ({ page }) => {
  await setUp(page, 2)

  const table = page.getByRole('group', { name: "Liar's Dice table" })
  await expect(table).toBeVisible()
  // Your five dice are shown; the computer's stay hidden.
  const yours = page.getByRole('group', { name: 'Your dice' }).getByRole('img')
  await expect(yours).toHaveCount(5)
  await expect(
    page.getByRole('group', { name: "Computer A's dice" }).getByRole('img', {
      name: 'hidden die',
    }),
  ).toHaveCount(5)

  // Whoever won the opening roll, the turn comes round to you.
  const status = page.locator('.status')
  await expect(status).toHaveText(/Your turn/, { timeout: 5_000 })
  const before = await status.textContent()

  const bid = page.getByRole('button', { name: /^Bid / })
  await expect(bid).toBeEnabled()
  const label = (await bid.textContent())!.replace(/^Bid /, '').trim()
  await bid.click()

  await expect(status).not.toHaveText(before!)
  await expect(status).toContainText(`You bid ${label}.`)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('fits four players at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await setUp(page, 4)

  // The dice groups only: each seat's own group is also named "…, 5 dice".
  await expect(
    page.getByRole('group', { name: /^(Your dice|Computer [ABC]'s dice)$/ }),
  ).toHaveCount(4)
  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)

  // Face buttons stay a fingertip tall.
  const face = await page
    .getByRole('button', { name: 'Face 4, fours' })
    .boundingBox()
  expect(face!.height).toBeGreaterThanOrEqual(44)
})
