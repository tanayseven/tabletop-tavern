import { expect, test, type Page } from '@playwright/test'

/** The setup sequence from docs/mini-golf.html, for one player. */
async function startSolo(page: Page) {
  await page.goto('/#/game/mini-golf')
  await page.getByRole('button', { name: '1 player' }).click()
  await page.getByRole('button', { name: 'Quick round' }).click()
  await page.getByRole('button', { name: 'Tee off' }).click()
}

test('putts a hole in one on the first hole', async ({ page }) => {
  await startSolo(page)

  const course = page.getByRole('application', { name: /^Course, hole 1/ })
  await expect(course).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(/Player 1 to play, stroke 1\./)

  // The aim starts straight at the cup at 40%, which drops in from the tee.
  await page.getByRole('button', { name: 'Putt' }).click()
  await expect(status).toHaveText(/Player 1 putts \(stroke 1\)\./)
  await expect(status).toHaveText(/^Hole in one!/, { timeout: 5000 })
  await expect(status).toHaveText(/Hole 2 of 3, Dog-leg/)

  // The end-of-round row is reserved but out of reach until the round ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the course stays square and unscrolled at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startSolo(page)

  const box = await page.getByRole('application').boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  // The game host scrolls its stage, not the document, so check both.
  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return {
      sideways:
        document.documentElement.scrollWidth > window.innerWidth ||
        stage.scrollWidth > stage.clientWidth,
      down: stage.scrollHeight > stage.clientHeight,
    }
  })
  expect(scrolls).toEqual({ sideways: false, down: false })

  // The scorecard folds behind its button at this height.
  await expect(page.getByRole('table', { name: 'Scorecard' })).toBeHidden()
  await page.getByRole('button', { name: 'Scorecard' }).click()
  await expect(page.getByRole('table', { name: 'Scorecard' })).toBeVisible()
})

test('a four-player round fits the default window without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await page.goto('/#/game/mini-golf')
  await page.getByRole('button', { name: '4 players' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Hard' }).click()
  await page.getByRole('button', { name: 'Full course' }).click()
  await page.getByRole('button', { name: 'Tee off' }).click()

  // Everything at once here: the scorecard is not folded away.
  await expect(page.getByRole('table', { name: 'Scorecard' })).toBeVisible()
  const box = await page.getByRole('application').boundingBox()
  expect(box!.width).toBeCloseTo(420, 0)
  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return stage.scrollHeight > stage.clientHeight
  })
  expect(scrolls).toBe(false)
})
