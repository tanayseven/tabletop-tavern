import { expect, test, type Page } from '@playwright/test'

/** The two setup screens from docs/mahjong-solitaire.html. */
async function deal(page: Page, layout: RegExp, type = 'Winnable') {
  await page.goto('/#/game/mahjong-solitaire')
  await page.getByRole('button', { name: layout }).click()
  await page.getByRole('button', { name: type, exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Mahjong Solitaire table' }),
  ).toBeVisible()
}

test('takes off the hinted pair', async ({ page }) => {
  await deal(page, /^Teacup,/)

  const status = page.locator('.status')
  await expect(status).toHaveText('Pick a free tile, then its match.')
  await expect(page.getByText(/^Tiles left: 36 /)).toBeVisible()

  // The endgame row is reserved but out of reach until the deal ends.
  await expect(page.getByRole('button', { name: 'Deal Again' })).toBeHidden()

  // A Winnable deal always opens with a free pair; Hint points at one.
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(status).toHaveText(/^Hint 1 of \d+: /)
  const hinted = page.getByRole('button', { name: /, hinted$/ })
  await expect(hinted).toHaveCount(2)

  // Selecting clears the hint, so name the partner first. Any free tile of
  // the same face is a match, so a third copy would do just as well.
  const partner = (await hinted.nth(1).getAttribute('aria-label'))!.replace(
    /, hinted$/,
    '',
  )
  await hinted.first().click()
  await expect(status).toHaveText(/^Selected .+\. Pick its match\.$/)
  await page
    .getByRole('button', { name: partner, exact: true, pressed: false })
    .first()
    .click()
  await expect(status).toHaveText(/^Removed /)
  await expect(page.getByText(/^Tiles left: 34 /)).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText(/^Tiles left: 36 /)).toBeVisible()
})

for (const size of [
  { width: 600, height: 900 },
  { width: 400, height: 600 },
]) {
  for (const layout of ['Teacup', 'Lantern', 'Pagoda', 'Fortress']) {
    test(`${layout} fits at ${size.width} by ${size.height} with no sideways scroll`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await deal(page, new RegExp(`^${layout},`))

      const scrolls = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      )
      expect(scrolls).toBe(false)

      // The reserved end-of-game row is still inside the window, so nothing
      // has to scroll into view when the deal ends.
      const endgame = await page.locator('.endgame').boundingBox()
      expect(endgame!.y + endgame!.height).toBeLessThanOrEqual(size.height)

      // Every tile the same size, whatever layer it sits on.
      const sizes = await page
        .getByRole('group', { name: 'Mahjong Solitaire table' })
        .locator('.tile')
        .evaluateAll((tiles) =>
          tiles.map((t) => {
            const r = t.getBoundingClientRect()
            return `${Math.round(r.width)}x${Math.round(r.height)}`
          }),
        )
      expect(new Set(sizes).size).toBe(1)
    })
  }
}
