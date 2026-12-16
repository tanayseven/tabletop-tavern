import { expect, test, type Page } from '@playwright/test'

/**
 * The setup sequence from docs/farkle.html: mode, the coin toss (no difficulty
 * screen for hot-seat), then the roll order. Whoever wins the toss, the order
 * screen appears in hot-seat play.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/farkle')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Roll first' }).click()
}

function dice(page: Page) {
  return page.getByRole('group', { name: 'Dice' }).getByRole('button')
}

/** Every die's width and height, smallest and largest. */
async function dieSizes(page: Page) {
  const boxes = await dice(page).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return [r.width, r.height]
    }),
  )
  const all = boxes.flat()
  return { min: Math.min(...all), max: Math.max(...all) }
}

test('rolls the opening dice of hot-seat Farkle', async ({ page }) => {
  await startHotSeat(page)

  await expect(dice(page)).toHaveCount(6)
  const status = page.locator('.status')
  await expect(status).toHaveText(/^Player [12] to roll\.$/)
  const before = await status.textContent()

  await page.getByRole('button', { name: 'Roll', exact: true }).click()

  // Either a scoring roll to choose from, or (one time in about 43) a
  // first-roll farkle that passes the turn. Both change the status line.
  await expect(status).not.toHaveText(before!)
  await expect(status).toHaveText(/rolled/)
  await expect(dice(page).first()).toHaveAccessibleName(/^Die 1: [1-6]/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the dice stay square and equal as they are rolled', async ({ page }) => {
  await startHotSeat(page)

  const blank = await dieSizes(page)
  expect(blank.max - blank.min).toBeLessThan(1)

  const tray = page.getByRole('group', { name: 'Dice' })
  const placed = (await tray.boundingBox())!

  await page.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(page.locator('.status')).toHaveText(/rolled/)

  const rolled = await dieSizes(page)
  expect(rolled.max - rolled.min).toBeLessThan(1)
  expect(Math.abs(rolled.max - blank.max)).toBeLessThan(1)

  // Neither the roll nor the new status line nudged the tray.
  const moved = (await tray.boundingBox())!
  expect(Math.abs(moved.y - placed.y)).toBeLessThan(1)
})

test('the play screen fits the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const sizes = await dieSizes(page)
  expect(sizes.max - sizes.min).toBeLessThan(1)
  expect(sizes.min).toBeGreaterThan(40)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})
