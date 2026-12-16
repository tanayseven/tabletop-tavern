import { expect, test, type Page } from '@playwright/test'

/** A point by its coordinate, e.g. H8 for the centre. */
function point(page: Page, name: string) {
  return page
    .getByRole('group', { name: 'Gomoku board' })
    .getByRole('button', { name: new RegExp(`^${name},`) })
}

/** Walks the setup from docs/gomoku.html into hot-seat play. */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/gomoku')
  // Mode, the coin toss (no difficulty screen for hot-seat), then the colour.
  // In hot-seat play the colour screen appears whoever wins the toss.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Black', exact: true }).click()
}

test('plays an opening move of hot-seat Gomoku', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: 'Gomoku board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(225)

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(Black\) to move/)

  await point(page, 'H8').click()
  await expect(point(page, 'H8')).toHaveAccessibleName(
    'H8, Black stone, last move',
  )
  await expect(status).toHaveText(/^Black played H8 — .*\(White\) to move\.$/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the board stays square at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const box = await page
    .getByRole('group', { name: 'Gomoku board' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})

test('the squares keep their size as stones land', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: 'Gomoku board' })
  const sizes = async () => {
    const boxes = await board.getByRole('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return [r.width, r.height]
      }),
    )
    const all = boxes.flat()
    return { min: Math.min(...all), max: Math.max(...all) }
  }

  const before = await sizes()
  const placed = (await board.boundingBox())!
  expect(before.max - before.min).toBeLessThan(1)

  for (const name of ['H8', 'I8', 'H9']) await point(page, name).click()
  const after = await sizes()
  expect(after.max - after.min).toBeLessThan(1)
  expect(Math.abs(after.max - before.max)).toBeLessThan(1)

  // Neither the stones nor the longer status line nudged the board.
  const moved = (await board.boundingBox())!
  expect(Math.abs(moved.y - placed.y)).toBeLessThan(1)
})
