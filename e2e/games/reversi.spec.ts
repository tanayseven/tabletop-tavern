import { expect, test, type Page } from '@playwright/test'

/**
 * Walks the setup screens into a hot-seat game. The toss is random, but
 * whoever wins it is shown the side screen in hot-seat play, so picking Dark
 * always works; only which player ends up with Dark varies.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/reversi')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/Dark always moves first/)).toBeVisible()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Reversi board' })
  await expect(board).toBeVisible()
  return board
}

function square(board: ReturnType<Page['getByRole']>, name: string) {
  return board.getByRole('button', { name: new RegExp(`^${name},`) })
}

test('plays a hot-seat move of Reversi', async ({ page }) => {
  const board = await startHotSeat(page)
  const status = page.locator('.status')
  const count = page.getByRole('group', { name: 'Game stats' })

  await expect(board.getByRole('button')).toHaveCount(64)
  await expect(status).toHaveText(/\(Dark\) to move$/)
  await expect(count.getByLabel(/\(Dark\): 2 discs/)).toBeVisible()
  await expect(count.getByLabel(/\(Light\): 2 discs/)).toBeVisible()
  await expect(count.getByLabel('Empty: 60')).toBeVisible()

  // The legal squares are marked on the board, not on hover.
  await expect(square(board, 'd3')).toHaveAccessibleName(/legal move/)
  await square(board, 'd3').click()

  await expect(status).toHaveText(/\(Light\) to move$/)
  await expect(square(board, 'd4')).toHaveAccessibleName('d4, Dark disc')
  await expect(count.getByLabel(/\(Dark\): 4 discs/)).toBeVisible()
  await expect(count.getByLabel(/\(Light\): 1 disc,/)).toBeVisible()
  await expect(count.getByLabel('Empty: 59')).toBeVisible()
})

test('the squares keep their size as discs land and marks move', async ({
  page,
}) => {
  const board = await startHotSeat(page)
  const squares = board.getByRole('button')

  const sizes = async () => {
    const boxes = await squares.evaluateAll((els) =>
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

  for (const name of ['d3', 'c3', 'c4']) {
    await square(board, name).click()
    const after = await sizes()
    expect(after.max - after.min).toBeLessThan(1)
    expect(Math.abs(after.max - before.max)).toBeLessThan(1)
  }
})

test('the board stays square without sideways scroll at the minimum window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await startHotSeat(page)

  const box = (await board.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
