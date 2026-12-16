import { expect, test, type Page } from '@playwright/test'

/** A square by its coordinate, whichever way up the board is drawn. */
function square(page: Page, name: string) {
  return page
    .getByRole('group', { name: 'Checkers board' })
    .getByRole('button', { name: new RegExp(`^${name},`) })
}

test('plays an opening move of hot-seat Checkers', async ({ page }) => {
  await page.goto('/#/game/checkers')

  // The setup sequence from docs/checkers.html: mode, the coin toss (no
  // difficulty screen for hot-seat), then the side choice. Whoever wins the
  // toss, the side screen appears in hot-seat play.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()

  const board = page.getByRole('group', { name: 'Checkers board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(64)

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(Dark\) to move/)

  // Dark always opens: f6 to e5.
  await square(page, 'f6').click()
  await expect(square(page, 'e5')).toHaveAccessibleName(/legal move/)
  await square(page, 'e5').click()

  await expect(square(page, 'e5')).toHaveAccessibleName('e5, dark man')
  await expect(status).toHaveText(/\(Light\) to move/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the board stays square at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/checkers')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Light', exact: true }).click()

  const box = await page
    .getByRole('group', { name: 'Checkers board' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})

test('the squares keep their size as pieces move and marks appear', async ({
  page,
}) => {
  await page.goto('/#/game/checkers')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()

  const board = page.getByRole('group', { name: 'Checkers board' })
  const boardBox = async () => (await board.boundingBox())!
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
  const placed = await boardBox()
  expect(before.max - before.min).toBeLessThan(1)

  await square(page, 'f6').click() // dots appear
  const selecting = await sizes()
  expect(selecting.max - selecting.min).toBeLessThan(1)
  expect(Math.abs(selecting.max - before.max)).toBeLessThan(1)

  await square(page, 'e5').click() // a piece arrives, the turn passes
  const after = await sizes()
  expect(after.max - after.min).toBeLessThan(1)
  expect(Math.abs(after.max - before.max)).toBeLessThan(1)

  // Neither the move nor the new status line nudged the board.
  const moved = await boardBox()
  expect(Math.abs(moved.y - placed.y)).toBeLessThan(1)
})
