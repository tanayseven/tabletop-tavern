import { expect, test, type Page } from '@playwright/test'

/** A point by its coordinate, e.g. "E5". */
function point(page: Page, name: string) {
  return page
    .getByRole('group', { name: /^Go board/ })
    .getByRole('button', { name: new RegExp(`^${name},`) })
}

async function startHotSeat(page: Page, size = '9×9') {
  await page.goto('/#/game/go')

  // The setup sequence from docs/go.html: mode, board size (no difficulty
  // screen for hot-seat), the coin toss, then the colour choice -- which
  // appears in hot-seat play whoever wins the toss.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: size }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Black', exact: true }).click()
}

test('plays an opening move and a pass of hot-seat Go', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: /^Go board/ })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(81)

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(Black\) to move\.$/)

  await point(page, 'E5').click()
  await expect(point(page, 'E5')).toHaveAccessibleName(
    'E5, Black stone, last move',
  )
  await expect(status).toHaveText(/^Black played E5 — .*\(White\) to move\.$/)

  await page.getByRole('button', { name: 'Pass (White)' }).click()
  await expect(status).toHaveText(/^White passed — .*\(Black\) to move\.$/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the points keep their size as stones land', async ({ page }) => {
  await startHotSeat(page, '13×13')

  const board = page.getByRole('group', { name: /^Go board/ })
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

  await point(page, 'G7').click()
  await point(page, 'G6').click()
  const after = await sizes()
  expect(after.max - after.min).toBeLessThan(1)
  expect(Math.abs(after.max - before.max)).toBeLessThan(1)

  const moved = (await board.boundingBox())!
  expect(Math.abs(moved.y - placed.y)).toBeLessThan(1)
})

test('the whole screen fits the smallest window without scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page, '13×13')

  const box = (await page
    .getByRole('group', { name: /^Go board/ })
    .boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  const overflow = await page.evaluate(() => {
    const stage = document.querySelector('.stage') as HTMLElement
    return {
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      down: stage.scrollHeight > stage.clientHeight,
    }
  })
  expect(overflow).toEqual({ sideways: false, down: false })
})
