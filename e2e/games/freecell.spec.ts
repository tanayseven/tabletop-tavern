import { expect, test, type Page } from '@playwright/test'

/** The options screen from docs/freecell.html: a typed deal number. */
async function dealNumber(page: Page, n: number) {
  await page.goto('/#/game/freecell')
  await page.getByLabel('Deal number').fill(String(n))
  await page.getByRole('button', { name: 'Deal', exact: true }).click()
  await expect(page.getByLabel(`Deal: ${n}`, { exact: true })).toBeVisible()
}

test('plays a card into a free cell', async ({ page }) => {
  await dealNumber(page, 1)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Deal 1\./)
  await expect(page.getByLabel('Moves: 0')).toBeVisible()

  // The endgame row is reserved but out of reach until the deal is won.
  await expect(page.getByRole('button', { name: 'Deal Again' })).toBeHidden()

  // The card at the foot of column 1, then the first free cell.
  const foot = page
    .getByRole('group', { name: /^Column 1,/ })
    .getByRole('button', { name: /at the foot/ })
  const name = await foot.getAttribute('aria-label')
  await foot.click()
  await expect(status).toHaveText(/^Selected /)
  await page.getByRole('button', { name: 'Free cell 1, empty' }).click()

  await expect(status).toHaveText(/went to free cell 1\./)
  await expect(page.getByLabel('Moves: 1')).toBeVisible()
  const card = name!.replace(/, column 1, at the foot$/, '')
  await expect(
    page.getByRole('button', { name: `${card}, free cell 1` }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()
})

for (const size of [
  { width: 600, height: 900 },
  { width: 400, height: 600 },
]) {
  test(`the table fits at ${size.width} by ${size.height} with no scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await dealNumber(page, 1)

    const scrolls = await page.evaluate(() => {
      const stage = document.querySelector('.stage')!
      return (
        document.documentElement.scrollWidth > window.innerWidth ||
        stage.scrollHeight > stage.clientHeight ||
        stage.scrollWidth > stage.clientWidth
      )
    })
    expect(scrolls).toBe(false)

    // Eight equal columns: every card the same width.
    const widths = await page
      .getByRole('group', { name: 'FreeCell table' })
      .locator('.card')
      .evaluateAll((cards) =>
        cards.map((c) => Math.round(c.getBoundingClientRect().width)),
      )
    expect(new Set(widths).size).toBe(1)
  })
}
