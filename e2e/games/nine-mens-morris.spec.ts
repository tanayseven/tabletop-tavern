import { expect, test, type Page } from '@playwright/test'

const BOARD = "Nine Men's Morris board"

/** A point by its name, whatever stands on it. */
function point(page: Page, name: string) {
  return page
    .getByRole('group', { name: BOARD })
    .getByRole('button', { name: new RegExp(`^${name},`) })
}

/** The setup sequence from docs/nine-mens-morris.html, hot-seat. */
async function startHotSeat(page: Page, side: 'Light' | 'Dark' = 'Light') {
  await page.goto('/#/game/nine-mens-morris')
  // No difficulty screen for hot-seat, and the side screen always appears.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: side, exact: true }).click()
}

test('places the opening pieces of hot-seat Nine Men’s Morris', async ({
  page,
}) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(24)

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(Light\) to place a piece/)

  await point(page, 'd7').click()
  await expect(point(page, 'd7')).toHaveAccessibleName(/^d7, Light piece/)
  await expect(status).toHaveText(/\(Dark\) to place a piece/)
  await expect(page.locator('.counts')).toContainText(
    'Light: 8 in hand, 1 on board',
  )

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the board stays square, with equal points, at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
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

  const before = await board.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs(before!.width - before!.height)).toBeLessThan(1)
  const empty = await sizes()
  expect(empty.max - empty.min).toBeLessThan(1)

  // Pieces landing must not resize a track or move the board.
  for (const name of ['a7', 'd7', 'g7', 'd6']) await point(page, name).click()
  expect(await sizes()).toEqual(empty)
  expect(await board.boundingBox()).toEqual(before)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})
