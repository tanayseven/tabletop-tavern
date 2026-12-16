import { expect, test, type Page } from '@playwright/test'

/** A point by its coordinate, whichever way up the board is drawn. */
function point(page: Page, name: string) {
  return page
    .getByRole('group', { name: 'Xiangqi board' })
    .getByRole('button', { name: new RegExp(`^${name},`) })
}

async function startHotSeat(page: Page) {
  await page.goto('/#/game/xiangqi')
  // The setup sequence from docs/xiangqi.html: mode, the coin toss (no
  // difficulty screen for hot-seat), then the side choice. Whoever wins the
  // toss, the side screen appears in hot-seat play.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Red', exact: true }).click()
}

test('plays an opening move of hot-seat Xiangqi', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: 'Xiangqi board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(90)

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(Red\) to move/)

  // Red always opens: the cannon to the centre file.
  await point(page, 'h3').click()
  await expect(point(page, 'e3')).toHaveAccessibleName(/legal move/)
  await point(page, 'e3').click()

  await expect(point(page, 'e3')).toHaveAccessibleName(
    'e3, Red cannon, last move',
  )
  await expect(status).toHaveText(/\(Black\) to move/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the board keeps its 9:10 shape at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const box = await page
    .getByRole('group', { name: 'Xiangqi board' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width / box!.height - 0.9)).toBeLessThan(0.01)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})

test('the points keep their place as pieces move and marks appear', async ({
  page,
}) => {
  await startHotSeat(page)
  const board = page.getByRole('group', { name: 'Xiangqi board' })
  const before = await board.boundingBox()
  const e5 = await point(page, 'e5').boundingBox()

  await point(page, 'h3').click()
  await point(page, 'e3').click()

  expect(await board.boundingBox()).toEqual(before)
  expect(await point(page, 'e5').boundingBox()).toEqual(e5)
})
