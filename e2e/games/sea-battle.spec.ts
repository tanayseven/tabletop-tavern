import { expect, test, type Page } from '@playwright/test'

/**
 * Walks the setup screens and both fleet placements into a hot-seat game. The
 * toss is random, but in hot-seat play its winner always sees the order
 * screen, so "Fire first" always works; only which player fires first varies.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/sea-battle')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Fire first' }).click()

  await page.getByRole('button', { name: 'Random fleet' }).click()
  await page.getByRole('button', { name: 'Ready' }).click()
  await page
    .getByRole('button', { name: "I'm Player 2 — place my fleet" })
    .click()
  await page.getByRole('button', { name: 'Random fleet' }).click()
  await page.getByRole('button', { name: 'Ready' }).click()
  await page.getByRole('button', { name: /— show my boards$/ }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Enemy sea' })
  await expect(board).toBeVisible()
  return board
}

test('fires a hot-seat shot in Sea Battle', async ({ page }) => {
  const board = await startHotSeat(page)
  const status = page.locator('.status')

  await expect(board.getByRole('button')).toHaveCount(100)
  await expect(status).toHaveText(/^Player [12]'s shot\.$/)

  await board.getByRole('button', { name: /^Enemy sea, E5,/ }).click()
  await expect(status).toHaveText(/fired at E5/)
  // A miss hands the device over, and the cover blanks every cell; the
  // next player's screen still reports the shot.
  const handOver = page.getByRole('button', { name: /— show my boards$/ })
  if (await handOver.isVisible()) {
    await handOver.click()
    await expect(status).toHaveText(/fired at E5: miss\. Player [12]'s shot\.$/)
  } else {
    await expect(
      board.getByRole('button', { name: /^Enemy sea, E5,/ }),
    ).not.toHaveAccessibleName(/untried$/)
  }
})

test('the cells keep their size as marks land', async ({ page }) => {
  const board = await startHotSeat(page)
  const cells = board.getByRole('button')

  const sizes = async () => {
    const boxes = await cells.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [r.width, r.height]
      }),
    )
    const all = boxes.flat()
    return { min: Math.min(...all), max: Math.max(...all) }
  }

  const before = await sizes()
  expect(before.max - before.min).toBeLessThan(1)

  await board.getByRole('button', { name: /^Enemy sea, A1,/ }).click()
  // A miss hands the device over; uncover if so, then measure again.
  const handOver = page.getByRole('button', { name: /— show my boards$/ })
  if (await handOver.isVisible()) await handOver.click()

  const after = await sizes()
  expect(after.max - after.min).toBeLessThan(1)
  expect(Math.abs(after.max - before.max)).toBeLessThan(1)
})

test('the board stays square without sideways scroll at the minimum window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await startHotSeat(page)

  const box = (await board.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)
  // Below the fold height the own-fleet grid is behind a button instead.
  await expect(
    page.getByRole('button', { name: 'Show my fleet' }),
  ).toBeVisible()

  const overflow = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return {
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      down: stage.scrollHeight - stage.clientHeight,
    }
  })
  expect(overflow).toEqual({ sideways: 0, down: 0 })
})

test('fleet placement fits the minimum window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/sea-battle')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Fire first' }).click()
  await page.getByRole('button', { name: 'Random fleet' }).click()

  const down = await page
    .locator('.stage')
    .evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(down).toBeLessThanOrEqual(0)
})

test('both grids fit the default window without folding', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await startHotSeat(page)
  await expect(page.getByRole('group', { name: /fleet$/ })).toBeVisible()
  const down = await page
    .locator('.stage')
    .evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(down).toBeLessThanOrEqual(0)
})
